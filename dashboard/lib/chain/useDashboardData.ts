"use client";

import { getAbiItem, type AbiEvent } from "viem";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { getPublicClient } from "@/lib/chain/client";
import { CONTRACTS, type Address } from "@/lib/chain/config";
import { decisionLogAbi, identityAbi, insurancePoolAbi } from "@/lib/chain/abi";
import { readAgentProfile, readPoolBalance } from "@/lib/chain/reads";
import {
  queryDecisionCommitted,
  queryDecisionRevealed,
  queryScoreUpdated,
  queryViolationDetected,
  querySlashed,
  queryClaimFiled,
  queryStrategyAmended,
} from "@/lib/chain/events";
import {
  buildDecisionEntries,
  buildTimeline,
  resolveAllTheses,
  type RevealDetail,
  type PayoutInput,
} from "@/lib/chain/dashboard";
import type { DashboardData } from "@/components/Dashboard";
import type { LeaderboardRow } from "@/lib/fixtures";

// Static buy-and-hold benchmark (spec §15 recommendation: static for MVP).
const STATIC_BENCHMARK: LeaderboardRow = {
  name: "Buy & Hold (BTC)",
  pnlBps: 610n,
  bonded: false,
  score: null,
  insured: false,
};

// VERA realized PnL (bps) for the leaderboard. MVP: derived off-chain by the
// runtime and surfaced via env; falls back to a demo value.
const VERA_PNL_BPS = ((): bigint => {
  const v = process.env.NEXT_PUBLIC_VERA_PNL_BPS;
  return v ? BigInt(v) : 480n;
})();

async function getCommitTimestamp(
  client: ReturnType<typeof getPublicClient>,
  commitId: bigint,
): Promise<bigint> {
  const res = (await client.readContract({
    address: CONTRACTS.decisionLog as Address,
    abi: decisionLogAbi,
    functionName: "getCommit",
    args: [commitId],
  })) as [bigint, `0x${string}`, bigint, boolean, bigint];
  return res[4]; // timestamp
}

async function getRevealDetail(
  client: ReturnType<typeof getPublicClient>,
  commitId: bigint,
  timestamp: bigint,
): Promise<RevealDetail> {
  const res = (await client.readContract({
    address: CONTRACTS.decisionLog as Address,
    abi: decisionLogAbi,
    functionName: "getReveal",
    args: [commitId],
  })) as [
    { assetId: `0x${string}`; side: number; sizePct: bigint; leverageX: bigint },
    `0x${string}`,
  ];
  return {
    decision: {
      assetId: res[0].assetId,
      side: Number(res[0].side),
      sizePct: res[0].sizePct,
      leverageX: res[0].leverageX,
    },
    thesisHash: res[1],
    timestamp,
  };
}

export function useDashboardData(
  agentId: bigint,
): UseQueryResult<DashboardData> {
  return useQuery({
    queryKey: ["dashboardData", agentId.toString()],
    queryFn: async (): Promise<DashboardData> => {
      const client = getPublicClient();

      const [
        profileRead,
        owner,
        poolBalance,
        committed,
        revealed,
        scoreLogs,
        violations,
        slashes,
        claimsFiled,
        amendments,
      ] = await Promise.all([
        readAgentProfile(client, agentId),
        client.readContract({
          address: CONTRACTS.identity as Address,
          abi: identityAbi,
          functionName: "ownerOf",
          args: [agentId],
        }) as Promise<Address>,
        readPoolBalance(client),
        queryDecisionCommitted(client, agentId),
        queryDecisionRevealed(client, agentId),
        queryScoreUpdated(client, agentId),
        queryViolationDetected(client, agentId),
        querySlashed(client, agentId),
        queryClaimFiled(client, agentId),
        queryStrategyAmended(client, agentId),
      ]);

      // poolBalance is surfaced for completeness; keep it referenced.
      void poolBalance;

      // Per-commit timestamp + reveal detail.
      const timestampById = new Map<string, bigint>();
      await Promise.all(
        committed.map(async (c) => {
          timestampById.set(
            c.commitId.toString(),
            await getCommitTimestamp(client, c.commitId),
          );
        }),
      );

      const revealedIds = new Set(revealed.map((r) => r.commitId.toString()));
      const reveals: Record<string, RevealDetail | undefined> = {};
      await Promise.all(
        committed
          .filter((c) => revealedIds.has(c.commitId.toString()))
          .map(async (c) => {
            const ts = timestampById.get(c.commitId.toString()) ?? 0n;
            reveals[c.commitId.toString()] = await getRevealDetail(
              client,
              c.commitId,
              ts,
            );
          }),
      );

      // Attach commit timestamps so committed-only entries still sort correctly.
      const committedWithTs = committed.map((c) => ({
        ...c,
      }));
      const decisions = buildDecisionEntries(
        committedWithTs,
        revealed,
        reveals,
      ).map((e) => ({
        ...e,
        timestamp:
          e.timestamp !== 0n
            ? e.timestamp
            : (timestampById.get(e.commitId.toString()) ?? 0n),
      }));

      // Resolve theses from IPFS for revealed entries.
      const thesisHashes = decisions
        .filter((d) => d.revealed && d.thesisHash)
        .map((d) => d.thesisHash as string);
      const thesisByHash = await resolveAllTheses(thesisHashes);

      // Score history sorted by block.
      const scoreHistory = scoreLogs
        .slice()
        .sort((a, b) => Number(a.blockNumber - b.blockNumber))
        .map((l) => ({ timestamp: l.blockNumber, score: l.newScore }));

      // Payouts via PayoutSent logs. Use the decoded event (matching events.ts
      // convention) so the log query routes by event name on the seam.
      const payoutEvent = getAbiItem({
        abi: insurancePoolAbi,
        name: "PayoutSent",
      } as never) as AbiEvent;
      // PayoutSent is indexed by recipient (to), not agentId — query all and
      // let the timeline pick the first. (One agent in the demo scope.)
      const payoutLogs = (await client.getLogs({
        address: CONTRACTS.insurancePool as Address,
        event: payoutEvent,
        fromBlock: 0n,
        toBlock: "latest",
      } as never)) as never[];
      const payouts: PayoutInput[] = (payoutLogs as any[]).map((l) => ({
        claimId: l.args.claimId,
        amount: l.args.amount,
        timestamp: l.blockNumber,
      }));

      const firstCommitTs =
        committed.length > 0
          ? (timestampById.get(committed[0]!.commitId.toString()) ?? 0n)
          : 0n;

      const timeline = buildTimeline({
        committed: committedWithTs,
        violations: violations.map((v) => ({ ...v, timestamp: v.blockNumber })),
        slashes: slashes.map((s) => ({ ...s, timestamp: s.blockNumber })),
        claimsFiled: claimsFiled.map((c) => ({ ...c, timestamp: c.blockNumber })),
        payouts,
        amendments: amendments.map((a) => ({ ...a, timestamp: a.blockNumber })),
        recoveredScore:
          scoreHistory.length > 0
            ? scoreHistory[scoreHistory.length - 1]!
            : null,
        firstCommitTimestamp: firstCommitTs,
      });

      const leaderboard: LeaderboardRow[] = [
        {
          name: "VERA",
          pnlBps: VERA_PNL_BPS,
          bonded: profileRead.bond > 0n,
          score: profileRead.score,
          insured: profileRead.coverageCap > 0n,
        },
        STATIC_BENCHMARK,
      ];

      return {
        profile: {
          bond: profileRead.bond,
          score: profileRead.score,
          activeClaimsCount: profileRead.activeClaimsCount,
          coverageCap: profileRead.coverageCap,
          identityURI: profileRead.identityURI,
          owner,
        },
        leaderboard,
        decisions,
        thesisByHash,
        scoreHistory,
        timeline,
      };
    },
  });
}
