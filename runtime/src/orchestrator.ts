import { keccak256, toHex, type PublicClient, type WalletClient } from "viem";
import { mandateMonitorAbi, riskMandateAbi } from "./chain/contracts.js";
import { fetchSnapshot, type BybitHttp } from "./marketData.js";
import { reason, type LlmClient } from "./reasoner.js";
import { commit, reveal } from "./committer.js";
import { execute, type BybitTradeClient } from "./executor.js";
import { computeRealizedPnlBps, computeSettlementProof, attest } from "./attester.js";
import { runSelfCorrection } from "./selfCorrect.js";
import { type Mandate } from "./types.js";

export interface RoundClients {
  market: BybitHttp;
  llm: LlmClient;
  trade: BybitTradeClient;
  wallet: WalletClient;
  publicClient: PublicClient;
}

export interface RoundConfig {
  agentId: `0x${string}`;
  trade: {
    symbol: string;
    assetId: `0x${string}`;
    category: "linear" | "spot";
    interval: string;
    limit: number;
  };
  accountEquityUsd: number;
  /** Returns the exit price used to settle the round's PnL (MVP: a mark/close fetch). */
  exitPriceProvider: () => Promise<number>;
  /** If true, the runtime optionally triggers MandateMonitor.checkAndEnforce (enforcement is on-chain). */
  triggerKeeper: boolean;
  contracts: {
    decisionLog: `0x${string}`;
    riskMandate: `0x${string}`;
    reputationOracle: `0x${string}`;
    mandateMonitor: `0x${string}`;
  };
  now: () => number;
  /** Injectable nonce generator; defaults to a random 32-byte value. */
  makeNonce?: () => `0x${string}`;
}

export interface RoundTrace {
  steps: string[];
  commitId: bigint;
  realizedPnlBps: bigint;
  amended: boolean;
}

function defaultNonce(): `0x${string}` {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return ("0x" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")) as `0x${string}`;
}

/**
 * One full round of the VERA loop:
 *   reason → commit (ON-CHAIN, before execute) → execute (Bybit) → reveal (ON-CHAIN)
 *   → [optional] keeper trigger → settle/attest → selfCorrect.
 *
 * Anti-backfill invariant: `commit` MUST complete (and revert-check) before
 * `execute` runs. If commit throws, the function throws and no order is placed.
 * Slashing/enforcement is NOT decided here — it is on-chain (MandateMonitor);
 * the runtime may only *trigger* checkAndEnforce when `triggerKeeper` is true.
 */
export async function runRound(clients: RoundClients, cfg: RoundConfig): Promise<RoundTrace> {
  const steps: string[] = [];
  const makeNonce = cfg.makeNonce ?? defaultNonce;

  // 1. Read current mandate (version + struct) from chain.
  const mandateVersion = (await clients.publicClient.readContract({
    address: cfg.contracts.riskMandate,
    abi: riskMandateAbi,
    functionName: "currentVersion",
    args: [cfg.agentId],
  })) as bigint;

  const currentMandate = (await clients.publicClient.readContract({
    address: cfg.contracts.riskMandate,
    abi: riskMandateAbi,
    functionName: "mandateOf",
    args: [cfg.agentId, mandateVersion],
  })) as Mandate;
  steps.push("readMandate");

  // 2. Snapshot + reason.
  const snapshot = await fetchSnapshot(clients.market, {
    symbol: cfg.trade.symbol,
    assetId: cfg.trade.assetId,
    category: cfg.trade.category,
    interval: cfg.trade.interval,
    limit: cfg.trade.limit,
    now: cfg.now,
  });
  steps.push("snapshot");

  const { decision, thesis } = await reason(clients.llm, { snapshot, mandate: currentMandate });
  steps.push("reason");

  const previousScore = (await clients.publicClient
    .readContract({
      address: cfg.contracts.reputationOracle,
      abi: [
        {
          type: "function",
          name: "scoreOf",
          stateMutability: "view",
          inputs: [{ name: "agentId", type: "bytes32" }],
          outputs: [{ name: "score", type: "uint256" }],
        },
      ] as const,
      functionName: "scoreOf",
      args: [cfg.agentId],
    })
    .catch(() => 0n)) as bigint;

  // 3. COMMIT — on-chain, BEFORE execution (anti-backfill).
  const nonce = makeNonce();
  const { commitId } = await commit(
    {
      wallet: clients.wallet,
      publicClient: clients.publicClient,
      decisionLogAddress: cfg.contracts.decisionLog,
    },
    { agentId: cfg.agentId, decision, nonce, mandateVersion },
  );
  steps.push("commit");

  // 4. EXECUTE on Bybit (only after a successful commit).
  const execResult = await execute(clients.trade, {
    decision,
    symbol: cfg.trade.symbol,
    lastPrice: snapshot.lastPrice,
    accountEquityUsd: cfg.accountEquityUsd,
  });
  steps.push("execute");

  // 5. REVEAL — on-chain, after execution.
  const thesisHash = keccak256(toHex(thesis));
  await reveal(
    {
      wallet: clients.wallet,
      publicClient: clients.publicClient,
      decisionLogAddress: cfg.contracts.decisionLog,
    },
    { commitId, decision, nonce, thesisHash },
  );
  steps.push("reveal");

  // 6. OPTIONAL keeper trigger. Enforcement/slashing is fully on-chain; the
  //    runtime only pays gas to invoke checkAndEnforce. It does NOT decide.
  if (cfg.triggerKeeper) {
    const keeperTx = await clients.wallet.writeContract({
      address: cfg.contracts.mandateMonitor,
      abi: mandateMonitorAbi,
      functionName: "checkAndEnforce",
      args: [commitId],
      chain: clients.wallet.chain,
      account: clients.wallet.account!,
    });
    await clients.publicClient.waitForTransactionReceipt({ hash: keeperTx });
    steps.push("keeper");
  }

  // 7. SETTLE + ATTEST realized outcome.
  const exitPrice = await cfg.exitPriceProvider();
  const realizedPnlBps = computeRealizedPnlBps({
    side: decision.side,
    entryPrice: execResult.avgFillPrice || snapshot.lastPrice,
    exitPrice,
    leverageX: decision.leverageX,
  });
  const evidenceHash = computeSettlementProof({
    commitId,
    bybitProof: execResult.bybitProof,
    realizedPnlBps,
  });
  await attest(
    {
      wallet: clients.wallet,
      publicClient: clients.publicClient,
      reputationOracleAddress: cfg.contracts.reputationOracle,
    },
    { agentId: cfg.agentId, outcome: { realizedPnlBps, weight: 100n, evidenceHash } },
  );
  steps.push("attest");

  // 8. SELF-CORRECT (read failure → post-mortem → amendStrategy) when warranted.
  const sc = await runSelfCorrection(
    {
      llm: clients.llm,
      wallet: clients.wallet,
      publicClient: clients.publicClient,
      riskMandateAddress: cfg.contracts.riskMandate,
      decisionLogAddress: cfg.contracts.decisionLog,
      mandateMonitorAddress: cfg.contracts.mandateMonitor,
      reputationOracleAddress: cfg.contracts.reputationOracle,
    },
    { agentId: cfg.agentId, commitId, currentMandate, previousScore, realizedPnlBps },
  );
  if (sc.amended) steps.push("selfCorrect");

  return { steps, commitId, realizedPnlBps, amended: sc.amended };
}
