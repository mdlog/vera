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
  agentId: bigint,
): UseQueryResult<AgentProfileRead> {
  return useQuery({
    queryKey: ["agentProfile", agentId.toString()],
    queryFn: () => readAgentProfile(getPublicClient(), agentId),
  });
}

export function useScore(agentId: bigint): UseQueryResult<bigint> {
  return useQuery({
    queryKey: ["score", agentId.toString()],
    queryFn: () => readScore(getPublicClient(), agentId),
  });
}

export function useBond(agentId: bigint): UseQueryResult<bigint> {
  return useQuery({
    queryKey: ["bond", agentId.toString()],
    queryFn: () => readBond(getPublicClient(), agentId),
  });
}

export function useCoverageCap(
  agentId: bigint,
): UseQueryResult<bigint> {
  return useQuery({
    queryKey: ["coverageCap", agentId.toString()],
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
  agentId: bigint,
): UseQueryResult<ScorePoint[]> {
  return useQuery({
    queryKey: ["scoreHistory", agentId.toString()],
    queryFn: async () => {
      const logs = await queryScoreUpdated(getPublicClient(), agentId);
      return logs
        .slice()
        .sort((a, b) => Number(a.blockNumber - b.blockNumber))
        .map((l) => ({ blockNumber: l.blockNumber, score: l.newScore }));
    },
  });
}

export function useCommitted(agentId: bigint) {
  return useQuery({
    queryKey: ["committed", agentId.toString()],
    queryFn: () => queryDecisionCommitted(getPublicClient(), agentId),
  });
}

export function useRevealed(agentId: bigint) {
  return useQuery({
    queryKey: ["revealed", agentId.toString()],
    queryFn: () => queryDecisionRevealed(getPublicClient(), agentId),
  });
}

export function useSlashed(agentId: bigint) {
  return useQuery({
    queryKey: ["slashed", agentId.toString()],
    queryFn: () => querySlashed(getPublicClient(), agentId),
  });
}

export function useClaimsFiled(agentId: bigint) {
  return useQuery({
    queryKey: ["claimsFiled", agentId.toString()],
    queryFn: () => queryClaimFiled(getPublicClient(), agentId),
  });
}

export function useClaimsResolved() {
  return useQuery({
    queryKey: ["claimsResolved"],
    queryFn: () => queryClaimResolved(getPublicClient()),
  });
}

export function useViolations(agentId: bigint) {
  return useQuery({
    queryKey: ["violations", agentId.toString()],
    queryFn: () => queryViolationDetected(getPublicClient(), agentId),
  });
}

export function useAmendments(agentId: bigint) {
  return useQuery({
    queryKey: ["amendments", agentId.toString()],
    queryFn: () => queryStrategyAmended(getPublicClient(), agentId),
  });
}
