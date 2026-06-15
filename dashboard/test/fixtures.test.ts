import { describe, it, expect } from "vitest";
import {
  VERA_AGENT_ID,
  mockAgentProfile,
  mockDecisions,
  mockScoreHistory,
  mockSlashEvents,
  mockClaims,
  mockViolations,
  mockAmendments,
  mockLeaderboard,
  mockTimeline,
  mockThesisByHash,
} from "@/lib/fixtures";

describe("fixtures", () => {
  it("exposes a uint256 VERA agent id", () => {
    expect(VERA_AGENT_ID).toBeTypeOf("bigint");
    expect(VERA_AGENT_ID).toBe(1n);
  });

  it("agent profile has bond, score, coverage, identity", () => {
    expect(mockAgentProfile.bond).toBeTypeOf("bigint");
    expect(mockAgentProfile.score).toBeTypeOf("bigint");
    expect(mockAgentProfile.coverageCap).toBeTypeOf("bigint");
    expect(mockAgentProfile.identityURI.length).toBeGreaterThan(0);
  });

  it("decisions include both committed-only and revealed entries", () => {
    expect(mockDecisions.length).toBeGreaterThanOrEqual(3);
    expect(mockDecisions.some((d) => d.revealed)).toBe(true);
    expect(mockDecisions.some((d) => !d.revealed)).toBe(true);
    const revealed = mockDecisions.find((d) => d.revealed);
    expect(revealed?.decision?.assetId).toMatch(/^0x[0-9a-fA-F]{64}$/);
    expect(revealed?.thesisHash).toMatch(/^0x[0-9a-fA-F]{64}$/);
  });

  it("score history is monotonically increasing in time", () => {
    for (let i = 1; i < mockScoreHistory.length; i++) {
      expect(mockScoreHistory[i]!.timestamp).toBeGreaterThan(
        mockScoreHistory[i - 1]!.timestamp,
      );
    }
  });

  it("has at least one slash, one claim, one violation, one amendment", () => {
    expect(mockSlashEvents.length).toBeGreaterThanOrEqual(1);
    expect(mockClaims.length).toBeGreaterThanOrEqual(1);
    expect(mockViolations.length).toBeGreaterThanOrEqual(1);
    expect(mockAmendments.length).toBeGreaterThanOrEqual(1);
  });

  it("leaderboard has VERA and a static buy-and-hold benchmark", () => {
    const names = mockLeaderboard.map((r) => r.name);
    expect(names).toContain("VERA");
    expect(names).toContain("Buy & Hold (BTC)");
    const vera = mockLeaderboard.find((r) => r.name === "VERA")!;
    expect(vera.bonded).toBe(true);
    expect(vera.score).toBeTypeOf("bigint");
    expect(vera.insured).toBe(true);
  });

  it("timeline arc is ordered commit -> violation -> slash -> claim/payout -> amend -> recover", () => {
    expect(mockTimeline.map((s) => s.kind)).toEqual([
      "commit",
      "violation",
      "slash",
      "claim",
      "payout",
      "amend",
      "recover",
    ]);
  });

  it("thesis map resolves a revealed decision's hash to text", () => {
    const revealed = mockDecisions.find((d) => d.revealed)!;
    expect(mockThesisByHash[revealed.thesisHash!]).toBeTypeOf("string");
  });
});
