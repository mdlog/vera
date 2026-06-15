import type { PublicClient } from "viem";
import { CONTRACTS, type Address } from "@/lib/chain/config";
import {
  registryAbi,
  reputationOracleAbi,
  bondVaultAbi,
  insurancePoolAbi,
} from "@/lib/chain/abi";

export interface AgentProfileRead {
  bond: bigint;
  score: bigint;
  activeClaimsCount: bigint;
  coverageCap: bigint;
  identityURI: string;
}

export async function readAgentProfile(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<AgentProfileRead> {
  const res = (await client.readContract({
    address: CONTRACTS.registry as Address,
    abi: registryAbi,
    functionName: "getAgentProfile",
    args: [agentId],
  })) as [bigint, bigint, bigint, bigint, string];
  return {
    bond: res[0],
    score: res[1],
    activeClaimsCount: res[2],
    coverageCap: res[3],
    identityURI: res[4],
  };
}

export async function readScore(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<bigint> {
  return (await client.readContract({
    address: CONTRACTS.reputationOracle as Address,
    abi: reputationOracleAbi,
    functionName: "scoreOf",
    args: [agentId],
  })) as bigint;
}

export async function readBond(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<bigint> {
  return (await client.readContract({
    address: CONTRACTS.bondVault as Address,
    abi: bondVaultAbi,
    functionName: "bondOf",
    args: [agentId],
  })) as bigint;
}

export async function readCoverageCap(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<bigint> {
  return (await client.readContract({
    address: CONTRACTS.insurancePool as Address,
    abi: insurancePoolAbi,
    functionName: "coverageCap",
    args: [agentId],
  })) as bigint;
}

export async function readPoolBalance(client: PublicClient): Promise<bigint> {
  return (await client.readContract({
    address: CONTRACTS.insurancePool as Address,
    abi: insurancePoolAbi,
    functionName: "poolBalance",
    args: [],
  })) as bigint;
}
