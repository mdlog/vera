import {
  encodeAbiParameters,
  keccak256,
  type PublicClient,
  type WalletClient,
} from "viem";
import { reputationOracleAbi } from "./chain/contracts.js";
import { Side, type OutcomeRecord } from "./types.js";

/**
 * Realized PnL in basis points, leverage-adjusted, signed.
 * LONG:  pnlFraction = (exit - entry) / entry
 * SHORT: pnlFraction = (entry - exit) / entry
 * bps = round(pnlFraction * leverage * 10_000)
 */
export function computeRealizedPnlBps(args: {
  side: Side;
  entryPrice: number;
  exitPrice: number;
  leverageX: bigint;
}): bigint {
  if (args.entryPrice <= 0) return 0n;
  const directional =
    args.side === Side.LONG
      ? (args.exitPrice - args.entryPrice) / args.entryPrice
      : (args.entryPrice - args.exitPrice) / args.entryPrice;
  const bps = directional * Number(args.leverageX) * 10_000;
  return BigInt(Math.round(bps));
}

/** Settlement proof binds the commit, the off-chain fill proof, and the realized PnL. */
export function computeSettlementProof(args: {
  commitId: bigint;
  bybitProof: `0x${string}`;
  realizedPnlBps: bigint;
}): `0x${string}` {
  return keccak256(
    encodeAbiParameters(
      [
        { name: "commitId", type: "uint256" },
        { name: "bybitProof", type: "bytes32" },
        { name: "pnlBps", type: "int256" },
      ],
      [args.commitId, args.bybitProof, args.realizedPnlBps],
    ),
  );
}

export interface AttesterDeps {
  wallet: WalletClient;
  publicClient: PublicClient;
  reputationOracleAddress: `0x${string}`;
}

/**
 * Record a verified outcome. The runtime holds the allowlisted attester key in
 * the MVP — recordOutcome is `only allowlisted attester`, so a non-allowlisted
 * key reverts here.
 */
export async function attest(
  deps: AttesterDeps,
  args: { agentId: `0x${string}`; outcome: OutcomeRecord },
): Promise<{ txHash: `0x${string}` }> {
  const txHash = await deps.wallet.writeContract({
    address: deps.reputationOracleAddress,
    abi: reputationOracleAbi,
    functionName: "recordOutcome",
    args: [args.agentId, args.outcome.realizedPnlBps, args.outcome.weight, args.outcome.evidenceHash],
    chain: deps.wallet.chain,
    account: deps.wallet.account!,
  });
  const receipt = await deps.publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`attester: recordOutcome reverted (tx ${txHash}); is the key allowlisted?`);
  }
  return { txHash };
}
