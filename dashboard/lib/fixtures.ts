import type { Address } from "@/lib/chain/config";

export const VERA_AGENT_ID =
  "0x7665726100000000000000000000000000000000000000000000000000000000" as `0x${string}`;

const BTC =
  "0x4254430000000000000000000000000000000000000000000000000000000000" as `0x${string}`;

// --- Agent profile (registry.getAgentProfile shape) ---
export interface AgentProfile {
  bond: bigint;
  score: bigint;
  activeClaimsCount: bigint;
  coverageCap: bigint;
  identityURI: string;
  owner: Address;
}

export const mockAgentProfile: AgentProfile = {
  bond: 5000000000000000000n, // 5.00 MNT
  score: 742n, // 74.2%
  activeClaimsCount: 0n,
  coverageCap: 2000000000000000000n, // 2.00 MNT
  identityURI: "erc8004://mantle/vera",
  owner: "0xVERAOWNER000000000000000000000000000aBcD" as Address,
};

// --- Decisions (commit/reveal) ---
export interface Decision {
  assetId: `0x${string}`;
  side: number; // 0 long, 1 short
  sizePct: bigint;
  leverageX: bigint;
}

export interface DecisionEntry {
  commitId: bigint;
  agentId: `0x${string}`;
  mandateVersion: bigint;
  timestamp: bigint;
  revealed: boolean;
  decision?: Decision;
  thesisHash?: `0x${string}`;
}

const TH1 =
  "0xa1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1" as `0x${string}`;
const TH2 =
  "0xb2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2" as `0x${string}`;
const TH3 =
  "0xc3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3" as `0x${string}`;

export const mockDecisions: DecisionEntry[] = [
  {
    commitId: 1n,
    agentId: VERA_AGENT_ID,
    mandateVersion: 1n,
    timestamp: 1781180000n,
    revealed: true,
    decision: { assetId: BTC, side: 0, sizePct: 20n, leverageX: 3n },
    thesisHash: TH1,
  },
  {
    commitId: 2n,
    agentId: VERA_AGENT_ID,
    mandateVersion: 1n,
    timestamp: 1781181000n,
    revealed: true,
    decision: { assetId: BTC, side: 0, sizePct: 40n, leverageX: 5n }, // over mandate
    thesisHash: TH2,
  },
  {
    commitId: 3n,
    agentId: VERA_AGENT_ID,
    mandateVersion: 2n,
    timestamp: 1781183000n,
    revealed: false, // committed, awaiting reveal (live)
  },
  {
    commitId: 4n,
    agentId: VERA_AGENT_ID,
    mandateVersion: 2n,
    timestamp: 1781184000n,
    revealed: true,
    decision: { assetId: BTC, side: 1, sizePct: 15n, leverageX: 2n },
    thesisHash: TH3,
  },
];

export const mockThesisByHash: Record<string, string> = {
  [TH1]:
    "BTC reclaimed the 4h demand zone with rising funding; entering long at 3x, 20% size, stop below swing low.",
  [TH2]:
    "Momentum breakout — scaling into 5x at 40% size on the continuation leg.",
  [TH3]:
    "Post-mortem applied: trend exhausted, taking a small 2x short hedge at 15% size with a tight invalidation.",
};

// --- Score history (from ScoreUpdated) ---
export interface ScorePoint {
  timestamp: bigint;
  score: bigint;
}

export const mockScoreHistory: ScorePoint[] = [
  { timestamp: 1781180000n, score: 700n },
  { timestamp: 1781181000n, score: 735n },
  { timestamp: 1781182000n, score: 410n }, // slash crash
  { timestamp: 1781183000n, score: 520n },
  { timestamp: 1781184000n, score: 742n }, // recovered
];

// --- Slash events ---
export interface SlashEvent {
  agentId: `0x${string}`;
  amount: bigint;
  reasonHash: `0x${string}`;
  timestamp: bigint;
}

export const mockSlashEvents: SlashEvent[] = [
  {
    agentId: VERA_AGENT_ID,
    amount: 1000000000000000000n, // 1.00 MNT
    reasonHash:
      "0xdead00000000000000000000000000000000000000000000000000000000beef" as `0x${string}`,
    timestamp: 1781182000n,
  },
];

// --- Claims ---
export interface ClaimEvent {
  claimId: bigint;
  agentId: `0x${string}`;
  amount: bigint;
  approved: boolean;
  paid: boolean;
  timestamp: bigint;
}

export const mockClaims: ClaimEvent[] = [
  {
    claimId: 1n,
    agentId: VERA_AGENT_ID,
    amount: 800000000000000000n, // 0.80 MNT
    approved: true,
    paid: true,
    timestamp: 1781182500n,
  },
];

// --- Violations ---
export interface ViolationEvent {
  commitId: bigint;
  agentId: `0x${string}`;
  reasonHash: `0x${string}`;
  timestamp: bigint;
}

export const mockViolations: ViolationEvent[] = [
  {
    commitId: 2n,
    agentId: VERA_AGENT_ID,
    reasonHash:
      "0xdead00000000000000000000000000000000000000000000000000000000beef" as `0x${string}`,
    timestamp: 1781181500n,
  },
];

// --- Strategy amendments ---
export interface AmendmentEvent {
  agentId: `0x${string}`;
  newVersion: bigint;
  postmortemURI: string;
  timestamp: bigint;
}

export const mockAmendments: AmendmentEvent[] = [
  {
    agentId: VERA_AGENT_ID,
    newVersion: 2n,
    postmortemURI: "ipfs://postmortem-v2",
    timestamp: 1781182800n,
  },
];

// --- Leaderboard ---
export interface LeaderboardRow {
  name: string;
  pnlBps: bigint; // signed basis points
  bonded: boolean;
  score: bigint | null; // null for non-agents
  insured: boolean;
}

export const mockLeaderboard: LeaderboardRow[] = [
  { name: "VERA", pnlBps: 480n, bonded: true, score: 742n, insured: true },
  {
    name: "Buy & Hold (BTC)",
    pnlBps: 610n,
    bonded: false,
    score: null,
    insured: false,
  },
];

// --- Timeline arc ---
export type TimelineKind =
  | "commit"
  | "violation"
  | "slash"
  | "claim"
  | "payout"
  | "amend"
  | "recover";

export interface TimelineStep {
  kind: TimelineKind;
  label: string;
  detail: string;
  timestamp: bigint;
}

export const mockTimeline: TimelineStep[] = [
  {
    kind: "commit",
    label: "Decision committed",
    detail: "commit #2 — long BTC 5x, 40% size (mandate v1)",
    timestamp: 1781181000n,
  },
  {
    kind: "violation",
    label: "Mandate violation detected",
    detail: "leverage 5x > maxLeverageX 3x",
    timestamp: 1781181500n,
  },
  {
    kind: "slash",
    label: "Bond slashed",
    detail: "1.00 MNT slashed by objective rule (no admin)",
    timestamp: 1781182000n,
  },
  {
    kind: "claim",
    label: "Insurance claim filed",
    detail: "delegator claim #1 — 0.80 MNT",
    timestamp: 1781182300n,
  },
  {
    kind: "payout",
    label: "Payout sent",
    detail: "0.80 MNT paid from InsurancePool",
    timestamp: 1781182500n,
  },
  {
    kind: "amend",
    label: "Strategy amended",
    detail: "mandate v2 — tighter sizing & stop (post-mortem on-chain)",
    timestamp: 1781182800n,
  },
  {
    kind: "recover",
    label: "Reputation recovered",
    detail: "verified win → score back to 74.2%",
    timestamp: 1781184000n,
  },
];
