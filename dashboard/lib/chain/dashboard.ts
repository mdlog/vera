import { resolveThesis } from "@/lib/chain/ipfs";
import type {
  DecisionEntry,
  Decision,
  TimelineStep,
} from "@/lib/fixtures";
import type {
  CommittedLog,
  RevealedLog,
  ViolationLog,
  SlashedLog,
  ClaimFiledLog,
  AmendedLog,
} from "@/lib/chain/events";
import { weiToToken } from "@/lib/format";

// Per-commit reveal payload fetched via DecisionLog.getReveal + getCommit timestamp.
export interface RevealDetail {
  decision: Decision;
  thesisHash: `0x${string}`;
  timestamp: bigint;
}

export function buildDecisionEntries(
  committed: CommittedLog[],
  revealed: RevealedLog[],
  reveals: Record<string, RevealDetail | undefined>,
): DecisionEntry[] {
  const revealedIds = new Set(revealed.map((r) => r.commitId.toString()));
  return committed.map((c) => {
    const id = c.commitId.toString();
    const detail = reveals[id];
    const isRevealed = revealedIds.has(id) && !!detail;
    return {
      commitId: c.commitId,
      agentId: c.agentId,
      mandateVersion: c.mandateVersion,
      timestamp: detail?.timestamp ?? 0n,
      revealed: isRevealed,
      decision: isRevealed ? detail!.decision : undefined,
      thesisHash: isRevealed ? detail!.thesisHash : undefined,
    };
  });
}

export interface PayoutInput {
  claimId: bigint;
  amount: bigint;
  timestamp: bigint;
}

export interface TimelineInput {
  committed: CommittedLog[];
  violations: (ViolationLog & { timestamp: bigint })[];
  slashes: (SlashedLog & { timestamp: bigint })[];
  claimsFiled: (ClaimFiledLog & { timestamp: bigint })[];
  payouts: PayoutInput[];
  amendments: (AmendedLog & { timestamp: bigint })[];
  recoveredScore: { score: bigint; timestamp: bigint } | null;
  firstCommitTimestamp: bigint;
}

export function buildTimeline(input: TimelineInput): TimelineStep[] {
  const steps: TimelineStep[] = [];

  steps.push({
    kind: "commit",
    label: "Decision committed",
    detail: "Decision committed on-chain before outcome was known.",
    timestamp: input.firstCommitTimestamp,
  });

  const v = input.violations[0];
  if (v) {
    steps.push({
      kind: "violation",
      label: "Mandate violation detected",
      detail: `commit #${v.commitId.toString()} breached its own published mandate.`,
      timestamp: v.timestamp,
    });
  }

  const s = input.slashes[0];
  if (s) {
    steps.push({
      kind: "slash",
      label: "Bond slashed",
      detail: `${weiToToken(s.amount)} MNT slashed by objective rule (no admin).`,
      timestamp: s.timestamp,
    });
  }

  const c = input.claimsFiled[0];
  if (c) {
    steps.push({
      kind: "claim",
      label: "Insurance claim filed",
      detail: `claim #${c.claimId.toString()} — ${weiToToken(c.amount)} MNT.`,
      timestamp: c.timestamp,
    });
  }

  const p = input.payouts[0];
  if (p) {
    steps.push({
      kind: "payout",
      label: "Payout sent",
      detail: `${weiToToken(p.amount)} MNT paid to delegator from InsurancePool.`,
      timestamp: p.timestamp,
    });
  }

  const a = input.amendments[0];
  if (a) {
    steps.push({
      kind: "amend",
      label: "Strategy amended",
      detail: `mandate v${a.newVersion.toString()} published with on-chain post-mortem.`,
      timestamp: a.timestamp,
    });
  }

  if (input.recoveredScore) {
    steps.push({
      kind: "recover",
      label: "Reputation recovered",
      detail: "Verified win after correction — reputation recovering on-chain.",
      timestamp: input.recoveredScore.timestamp,
    });
  }

  return steps;
}

export async function resolveAllTheses(
  hashes: string[],
): Promise<Record<string, string>> {
  const unique = Array.from(new Set(hashes));
  const entries = await Promise.all(
    unique.map(async (h) => [h, await resolveThesis(h)] as const),
  );
  return Object.fromEntries(entries);
}
