"use client";

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { getPublicClient } from "@/lib/chain/client";
import {
  readAgentProfile,
  readScore,
  readBond,
  readCoverageCap,
  readPoolBalance,
  type AgentProfileRead,
} from "@/lib/chain/reads";
import {
  queryScoreUpdated,
  queryDecisionCommitted,
  queryDecisionRevealed,
  querySlashed,
  queryClaimFiled,
  queryClaimResolved,
  queryViolationDetected,
  queryStrategyAmended,
} from "@/lib/chain/events";

export interface ScorePoint {
  blockNumber: bigint;
  score: bigint;
}

export function useAgentProfile(
  agentId: `0x${string}`,
): UseQueryResult<AgentProfileRead> {
  return useQuery({
    queryKey: ["agentProfile", agentId],
    queryFn: () => readAgentProfile(getPublicClient(), agentId),
  });
}

export function useScore(agentId: `0x${string}`): UseQueryResult<bigint> {
  return useQuery({
    queryKey: ["score", agentId],
    queryFn: () => readScore(getPublicClient(), agentId),
  });
}

export function useBond(agentId: `0x${string}`): UseQueryResult<bigint> {
  return useQuery({
    queryKey: ["bond", agentId],
    queryFn: () => readBond(getPublicClient(), agentId),
  });
}

export function useCoverageCap(
  agentId: `0x${string}`,
): UseQueryResult<bigint> {
  return useQuery({
    queryKey: ["coverageCap", agentId],
    queryFn: () => readCoverageCap(getPublicClient(), agentId),
  });
}

export function usePoolBalance(): UseQueryResult<bigint> {
  return useQuery({
    queryKey: ["poolBalance"],
    queryFn: () => readPoolBalance(getPublicClient()),
  });
}

export function useScoreHistory(
  agentId: `0x${string}`,
): UseQueryResult<ScorePoint[]> {
  return useQuery({
    queryKey: ["scoreHistory", agentId],
    queryFn: async () => {
      const logs = await queryScoreUpdated(getPublicClient(), agentId);
      return logs
        .slice()
        .sort((a, b) => Number(a.blockNumber - b.blockNumber))
        .map((l) => ({ blockNumber: l.blockNumber, score: l.newScore }));
    },
  });
}

export function useCommitted(agentId: `0x${string}`) {
  return useQuery({
    queryKey: ["committed", agentId],
    queryFn: () => queryDecisionCommitted(getPublicClient(), agentId),
  });
}

export function useRevealed(agentId: `0x${string}`) {
  return useQuery({
    queryKey: ["revealed", agentId],
    queryFn: () => queryDecisionRevealed(getPublicClient(), agentId),
  });
}

export function useSlashed(agentId: `0x${string}`) {
  return useQuery({
    queryKey: ["slashed", agentId],
    queryFn: () => querySlashed(getPublicClient(), agentId),
  });
}

export function useClaimsFiled(agentId: `0x${string}`) {
  return useQuery({
    queryKey: ["claimsFiled", agentId],
    queryFn: () => queryClaimFiled(getPublicClient(), agentId),
  });
}

export function useClaimsResolved() {
  return useQuery({
    queryKey: ["claimsResolved"],
    queryFn: () => queryClaimResolved(getPublicClient()),
  });
}

export function useViolations(agentId: `0x${string}`) {
  return useQuery({
    queryKey: ["violations", agentId],
    queryFn: () => queryViolationDetected(getPublicClient(), agentId),
  });
}

export function useAmendments(agentId: `0x${string}`) {
  return useQuery({
    queryKey: ["amendments", agentId],
    queryFn: () => queryStrategyAmended(getPublicClient(), agentId),
  });
}
