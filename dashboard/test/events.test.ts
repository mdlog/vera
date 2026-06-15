import { describe, it, expect, vi } from "vitest";
import {
  queryDecisionCommitted,
  queryDecisionRevealed,
  querySlashed,
  queryClaimFiled,
  queryClaimResolved,
  queryScoreUpdated,
  queryViolationDetected,
  queryStrategyAmended,
} from "@/lib/chain/events";
import { VERA_AGENT_ID } from "@/lib/fixtures";

// Fake client routes getLogs by event.name and returns canned decoded logs.
function fakeClient() {
  const getLogs = vi.fn(async (args: { event: { name: string } }) => {
    switch (args.event.name) {
      case "DecisionCommitted":
        return [
          {
            args: {
              commitId: 1n,
              agentId: VERA_AGENT_ID,
              commitHash: "0xaa",
              mandateVersion: 1n,
            },
            blockNumber: 100n,
          },
        ];
      case "DecisionRevealed":
        return [
          {
            args: { commitId: 1n, agentId: VERA_AGENT_ID, thesisHash: "0xth" },
            blockNumber: 101n,
          },
        ];
      case "Slashed":
        return [
          {
            args: { agentId: VERA_AGENT_ID, amount: 1n, reasonHash: "0xrr" },
            blockNumber: 102n,
          },
        ];
      case "ClaimFiled":
        return [
          {
            args: {
              claimId: 1n,
              agentId: VERA_AGENT_ID,
              amount: 8n,
              evidenceHash: "0xee",
            },
            blockNumber: 103n,
          },
        ];
      case "ClaimResolved":
        return [{ args: { claimId: 1n, approved: true }, blockNumber: 104n }];
      case "ScoreUpdated":
        return [
          { args: { agentId: VERA_AGENT_ID, newScore: 742n }, blockNumber: 105n },
        ];
      case "ViolationDetected":
        return [
          {
            args: { commitId: 2n, agentId: VERA_AGENT_ID, reasonHash: "0xvv" },
            blockNumber: 106n,
          },
        ];
      case "StrategyAmended":
        return [
          {
            args: {
              agentId: VERA_AGENT_ID,
              newVersion: 2n,
              postmortemURI: "ipfs://pm",
            },
            blockNumber: 107n,
          },
        ];
      default:
        throw new Error(`unexpected event ${args.event.name}`);
    }
  });
  return { getLogs } as never;
}

describe("event queries", () => {
  it("DecisionCommitted", async () => {
    const logs = await queryDecisionCommitted(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.commitId).toBe(1n);
    expect(logs[0]!.mandateVersion).toBe(1n);
  });
  it("DecisionRevealed", async () => {
    const logs = await queryDecisionRevealed(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.thesisHash).toBe("0xth");
  });
  it("Slashed", async () => {
    const logs = await querySlashed(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.amount).toBe(1n);
  });
  it("ClaimFiled", async () => {
    const logs = await queryClaimFiled(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.claimId).toBe(1n);
  });
  it("ClaimResolved", async () => {
    const logs = await queryClaimResolved(fakeClient());
    expect(logs[0]!.approved).toBe(true);
  });
  it("ScoreUpdated", async () => {
    const logs = await queryScoreUpdated(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.newScore).toBe(742n);
  });
  it("ViolationDetected", async () => {
    const logs = await queryViolationDetected(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.commitId).toBe(2n);
  });
  it("StrategyAmended", async () => {
    const logs = await queryStrategyAmended(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.newVersion).toBe(2n);
  });
});
