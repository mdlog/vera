import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import React, { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { __setPublicClientForTest } from "@/lib/chain/client";
import { __setThesisFetcherForTest } from "@/lib/chain/ipfs";
import { useDashboardData } from "@/lib/chain/useDashboardData";
import { VERA_AGENT_ID } from "@/lib/fixtures";

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const BTC =
  "0x4254430000000000000000000000000000000000000000000000000000000000";

beforeEach(() => {
  __setThesisFetcherForTest(async (h: string) => `live thesis ${h}`);
  __setPublicClientForTest({
    readContract: vi.fn(async (args: { functionName: string; args?: unknown[] }) => {
      switch (args.functionName) {
        case "getAgentProfile":
          return [5000000000000000000n, 742n, 0n, 2000000000000000000n, "erc8004://mantle/vera"];
        case "scoreOf":
          return 742n;
        case "ownerOf":
          return "0x00000000000000000000000000000000000000aB";
        case "getCommit":
          // (agentId, commitHash, mandateVersion, revealed, timestamp)
          return [VERA_AGENT_ID, "0xcc", 1n, true, 1781180000n];
        case "getReveal":
          // (Decision d, thesisHash)
          return [
            { assetId: BTC, side: 0, sizePct: 20n, leverageX: 3n },
            "0xth1",
          ];
        case "poolBalance":
          return 9000000000000000000n;
        default:
          throw new Error(`unexpected fn ${args.functionName}`);
      }
    }),
    getLogs: vi.fn(async (args: { event: { name: string } }) => {
      switch (args.event.name) {
        case "DecisionCommitted":
          return [
            { args: { commitId: 1n, agentId: VERA_AGENT_ID, commitHash: "0xcc", mandateVersion: 1n }, blockNumber: 10n },
          ];
        case "DecisionRevealed":
          return [
            { args: { commitId: 1n, agentId: VERA_AGENT_ID, thesisHash: "0xth1" }, blockNumber: 11n },
          ];
        case "ScoreUpdated":
          return [
            { args: { agentId: VERA_AGENT_ID, newScore: 700n }, blockNumber: 9n },
            { args: { agentId: VERA_AGENT_ID, newScore: 742n }, blockNumber: 12n },
          ];
        case "ViolationDetected":
          return [{ args: { commitId: 2n, agentId: VERA_AGENT_ID, reasonHash: "0xr" }, blockNumber: 8n }];
        case "Slashed":
          return [{ args: { agentId: VERA_AGENT_ID, amount: 1000000000000000000n, reasonHash: "0xr" }, blockNumber: 8n }];
        case "ClaimFiled":
          return [{ args: { claimId: 1n, agentId: VERA_AGENT_ID, amount: 800000000000000000n, evidenceHash: "0xe" }, blockNumber: 8n }];
        case "ClaimResolved":
          return [{ args: { claimId: 1n, approved: true }, blockNumber: 8n }];
        case "PayoutSent":
          return [{ args: { claimId: 1n, agentId: VERA_AGENT_ID, amount: 800000000000000000n }, blockNumber: 8n }];
        case "StrategyAmended":
          return [{ args: { agentId: VERA_AGENT_ID, newVersion: 2n, postmortemURI: "ipfs://pm" }, blockNumber: 8n }];
        default:
          throw new Error(`unexpected event ${args.event.name}`);
      }
    }),
  } as never);
});

afterEach(() => {
  __setPublicClientForTest(null);
  __setThesisFetcherForTest(null);
});

describe("useDashboardData", () => {
  it("assembles the full DashboardData from chain + IPFS seams", async () => {
    const { result } = renderHook(() => useDashboardData(VERA_AGENT_ID), {
      wrapper,
    });
    await waitFor(() => expect(result.current.data).toBeTruthy());
    const d = result.current.data!;
    expect(d.profile.score).toBe(742n);
    expect(d.profile.identityURI).toBe("erc8004://mantle/vera");
    expect(d.scoreHistory.map((p) => p.score)).toEqual([700n, 742n]);
    const revealed = d.decisions.find((x) => x.commitId === 1n)!;
    expect(revealed.revealed).toBe(true);
    expect(revealed.decision?.leverageX).toBe(3n);
    expect(d.thesisByHash["0xth1"]).toBe("live thesis 0xth1");
    expect(d.timeline.map((s) => s.kind)).toEqual([
      "commit",
      "violation",
      "slash",
      "claim",
      "payout",
      "amend",
      "recover",
    ]);
    // VERA leaderboard row reflects bonded/score/insured
    const vera = d.leaderboard.find((r) => r.name === "VERA")!;
    expect(vera.bonded).toBe(true);
    expect(vera.score).toBe(742n);
    expect(vera.insured).toBe(true);
  });
});
