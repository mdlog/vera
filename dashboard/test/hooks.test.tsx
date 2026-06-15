import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import React, { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { __setPublicClientForTest } from "@/lib/chain/client";
import {
  useAgentProfile,
  useScore,
  useBond,
  usePoolBalance,
  useScoreHistory,
} from "@/lib/chain/hooks";
import { VERA_AGENT_ID } from "@/lib/fixtures";

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  __setPublicClientForTest({
    readContract: vi.fn(async (args: { functionName: string }) => {
      switch (args.functionName) {
        case "getAgentProfile":
          return [5n, 742n, 0n, 2n, "erc8004://mantle/vera"];
        case "scoreOf":
          return 742n;
        case "bondOf":
          return 5n;
        case "poolBalance":
          return 9n;
        default:
          throw new Error(args.functionName);
      }
    }),
    getLogs: vi.fn(async () => [
      { args: { agentId: VERA_AGENT_ID, newScore: 700n }, blockNumber: 1n },
      { args: { agentId: VERA_AGENT_ID, newScore: 742n }, blockNumber: 2n },
    ]),
  } as never);
});

afterEach(() => {
  __setPublicClientForTest(null);
});

describe("hooks", () => {
  it("useAgentProfile loads canned profile", async () => {
    const { result } = renderHook(() => useAgentProfile(VERA_AGENT_ID), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.score).toBe(742n);
    expect(result.current.data?.identityURI).toBe("erc8004://mantle/vera");
  });

  it("useScore loads the score", async () => {
    const { result } = renderHook(() => useScore(VERA_AGENT_ID), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBe(742n);
  });

  it("useBond loads the bond", async () => {
    const { result } = renderHook(() => useBond(VERA_AGENT_ID), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBe(5n);
  });

  it("usePoolBalance loads the pool balance", async () => {
    const { result } = renderHook(() => usePoolBalance(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBe(9n);
  });

  it("useScoreHistory maps ScoreUpdated logs to points", async () => {
    const { result } = renderHook(() => useScoreHistory(VERA_AGENT_ID), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((p) => p.score)).toEqual([700n, 742n]);
  });
});
