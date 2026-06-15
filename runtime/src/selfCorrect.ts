import { z } from "zod";
import { type PublicClient, type WalletClient } from "viem";
import { decisionLogAbi, mandateMonitorAbi, reputationOracleAbi, riskMandateAbi } from "./chain/contracts.js";
import type { LlmClient } from "./reasoner.js";
import { Side, type Mandate } from "./types.js";

/** Pure policy: should the runtime trigger a self-correction this round? */
export function shouldAmend(input: {
  violated: boolean;
  realizedPnlBps: bigint;
  scoreDropped: boolean;
}): boolean {
  if (input.violated) return true;
  if (input.scoreDropped) return true;
  if (input.realizedPnlBps <= -1000n) return true; // heavy loss threshold (10%)
  return false;
}

const amendmentSchema = z.object({
  postmortem: z.string().min(1),
  mandate: z.object({
    maxLeverageX: z.number(),
    maxPositionSizePct: z.number(),
    maxDrawdownBps: z.number(),
    maxDailyLossBps: z.number(),
  }),
});

const SYSTEM_PROMPT = [
  "You are VERA performing an on-chain post-mortem after a trading failure.",
  "You are given: the revealed decision that failed, whether it violated your mandate, your realized PnL (bps), and your reputation score.",
  "Write a concise post-mortem and propose an AMENDED, STRICTER risk mandate.",
  "You may only TIGHTEN limits (lower numbers). Never propose looser limits than your current mandate.",
  "Respond with ONLY a JSON object:",
  '{"postmortem":"<text>","mandate":{"maxLeverageX":<int>,"maxPositionSizePct":<int bps>,"maxDrawdownBps":<int>,"maxDailyLossBps":<int>}}',
].join("\n");

function tighten(proposed: bigint, current: bigint): bigint {
  // Self-correction must never loosen: cap proposed at current, floor at 0.
  const capped = proposed > current ? current : proposed;
  return capped < 0n ? 0n : capped;
}

export interface SelfCorrectDeps {
  llm: LlmClient;
  wallet: WalletClient;
  publicClient: PublicClient;
  riskMandateAddress: `0x${string}`;
  decisionLogAddress: `0x${string}`;
  mandateMonitorAddress: `0x${string}`;
  reputationOracleAddress: `0x${string}`;
}

export interface SelfCorrectArgs {
  agentId: `0x${string}`;
  commitId: bigint;
  currentMandate: Mandate;
  /** Score BEFORE this round's outcome, to detect a drop. */
  previousScore: bigint;
  /** Optional pre-computed realized PnL (from attester); otherwise read is skipped. */
  realizedPnlBps?: bigint;
}

export interface SelfCorrectResult {
  amended: boolean;
  newVersion?: bigint;
  postmortem?: string;
}

/**
 * Reads the agent's own on-chain failure (getReveal + isViolation + scoreOf),
 * decides whether to amend, prompts the LLM for a post-mortem + amended mandate,
 * then calls amendStrategy. Enforcement/slashing remains on-chain — this only
 * adapts the agent's own mandate going forward.
 */
export async function runSelfCorrection(
  deps: SelfCorrectDeps,
  args: SelfCorrectArgs,
): Promise<SelfCorrectResult> {
  // --- read on-chain failure context ---
  const [, /* revealedDecision unused beyond context */ thesisHash] = (await deps.publicClient.readContract({
    address: deps.decisionLogAddress,
    abi: decisionLogAbi,
    functionName: "getReveal",
    args: [args.commitId],
  })) as [unknown, `0x${string}`];

  const [violated, reasonHash] = (await deps.publicClient.readContract({
    address: deps.mandateMonitorAddress,
    abi: mandateMonitorAbi,
    functionName: "isViolation",
    args: [args.commitId],
  })) as [boolean, `0x${string}`];

  const score = (await deps.publicClient.readContract({
    address: deps.reputationOracleAddress,
    abi: reputationOracleAbi,
    functionName: "scoreOf",
    args: [args.agentId],
  })) as bigint;

  const realizedPnlBps = args.realizedPnlBps ?? 0n;
  const scoreDropped = score < args.previousScore;

  if (!shouldAmend({ violated, realizedPnlBps, scoreDropped })) {
    return { amended: false };
  }

  // --- LLM post-mortem + amended mandate ---
  const raw = await deps.llm.complete({
    systemPrompt: SYSTEM_PROMPT,
    userPrompt: JSON.stringify(
      {
        commitId: args.commitId.toString(),
        violated,
        reasonHash,
        thesisHash,
        realizedPnlBps: realizedPnlBps.toString(),
        score: score.toString(),
        currentMandate: {
          maxLeverageX: Number(args.currentMandate.maxLeverageX),
          maxPositionSizePct: Number(args.currentMandate.maxPositionSizePct),
          maxDrawdownBps: Number(args.currentMandate.maxDrawdownBps),
          maxDailyLossBps: Number(args.currentMandate.maxDailyLossBps),
        },
      },
      null,
      2,
    ),
  });

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error(`selfCorrect: could not parse LLM post-mortem JSON: ${raw.slice(0, 120)}`);
  }
  const parsed = amendmentSchema.parse(json);

  // Build a strictly-tightened mandate (keep allowedAssets unchanged in MVP).
  const amended: Mandate = {
    maxLeverageX: tighten(BigInt(Math.trunc(parsed.mandate.maxLeverageX)), args.currentMandate.maxLeverageX),
    maxPositionSizePct: tighten(
      BigInt(Math.trunc(parsed.mandate.maxPositionSizePct)),
      args.currentMandate.maxPositionSizePct,
    ),
    maxDrawdownBps: tighten(BigInt(Math.trunc(parsed.mandate.maxDrawdownBps)), args.currentMandate.maxDrawdownBps),
    maxDailyLossBps: tighten(BigInt(Math.trunc(parsed.mandate.maxDailyLossBps)), args.currentMandate.maxDailyLossBps),
    allowedAssets: args.currentMandate.allowedAssets,
  };

  // MVP: the post-mortem text is the URI payload. Production pins to IPFS and
  // passes the ipfs:// URI here (see Known Integration Points).
  const postmortemURI = `inline:${parsed.postmortem}`;

  const txHash = await deps.wallet.writeContract({
    address: deps.riskMandateAddress,
    abi: riskMandateAbi,
    functionName: "amendStrategy",
    args: [
      args.agentId,
      {
        maxLeverageX: amended.maxLeverageX,
        maxPositionSizePct: amended.maxPositionSizePct,
        maxDrawdownBps: amended.maxDrawdownBps,
        maxDailyLossBps: amended.maxDailyLossBps,
        allowedAssets: amended.allowedAssets,
      },
      postmortemURI,
    ],
    chain: deps.wallet.chain,
    account: deps.wallet.account!,
  });
  const receipt = await deps.publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`selfCorrect: amendStrategy reverted (tx ${txHash})`);
  }

  // newVersion would be decoded from the StrategyAmended event in production;
  // for MVP we re-read currentVersion.
  const newVersion = (await deps.publicClient
    .readContract({
      address: deps.riskMandateAddress,
      abi: riskMandateAbi,
      functionName: "currentVersion",
      args: [args.agentId],
    })
    .catch(() => undefined)) as bigint | undefined;

  void Side; // keep the import meaningful if future logic needs side
  return { amended: true, newVersion, postmortem: parsed.postmortem };
}
