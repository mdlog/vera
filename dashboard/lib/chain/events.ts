import { getAbiItem, type PublicClient, type AbiEvent } from "viem";
import { CONTRACTS, type Address } from "@/lib/chain/config";
import {
  bondVaultAbi,
  insurancePoolAbi,
  decisionLogAbi,
  reputationOracleAbi,
  mandateMonitorAbi,
  riskMandateAbi,
} from "@/lib/chain/abi";

const FROM_BLOCK = ((): bigint => {
  const v = process.env.NEXT_PUBLIC_DEPLOY_BLOCK;
  return v ? BigInt(v) : 0n;
})();

function evt(abi: readonly unknown[], name: string): AbiEvent {
  return getAbiItem({ abi, name } as never) as AbiEvent;
}

async function logsOf(
  client: PublicClient,
  address: Address,
  event: AbiEvent,
  args?: Record<string, unknown>,
) {
  return client.getLogs({
    address,
    event,
    args,
    fromBlock: FROM_BLOCK,
    toBlock: "latest",
  } as never);
}

export interface CommittedLog {
  commitId: bigint;
  agentId: `0x${string}`;
  commitHash: `0x${string}`;
  mandateVersion: bigint;
  blockNumber: bigint;
}

export async function queryDecisionCommitted(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<CommittedLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.decisionLog as Address,
    evt(decisionLogAbi, "DecisionCommitted"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    commitId: l.args.commitId,
    agentId: l.args.agentId,
    commitHash: l.args.commitHash,
    mandateVersion: l.args.mandateVersion,
    blockNumber: l.blockNumber,
  }));
}

export interface RevealedLog {
  commitId: bigint;
  agentId: `0x${string}`;
  thesisHash: `0x${string}`;
  blockNumber: bigint;
}

export async function queryDecisionRevealed(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<RevealedLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.decisionLog as Address,
    evt(decisionLogAbi, "DecisionRevealed"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    commitId: l.args.commitId,
    agentId: l.args.agentId,
    thesisHash: l.args.thesisHash,
    blockNumber: l.blockNumber,
  }));
}

export interface SlashedLog {
  agentId: `0x${string}`;
  amount: bigint;
  reasonHash: `0x${string}`;
  blockNumber: bigint;
}

export async function querySlashed(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<SlashedLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.bondVault as Address,
    evt(bondVaultAbi, "Slashed"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    agentId: l.args.agentId,
    amount: l.args.amount,
    reasonHash: l.args.reasonHash,
    blockNumber: l.blockNumber,
  }));
}

export interface ClaimFiledLog {
  claimId: bigint;
  agentId: `0x${string}`;
  amount: bigint;
  evidenceHash: `0x${string}`;
  blockNumber: bigint;
}

export async function queryClaimFiled(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<ClaimFiledLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.insurancePool as Address,
    evt(insurancePoolAbi, "ClaimFiled"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    claimId: l.args.claimId,
    agentId: l.args.agentId,
    amount: l.args.amount,
    evidenceHash: l.args.evidenceHash,
    blockNumber: l.blockNumber,
  }));
}

export interface ClaimResolvedLog {
  claimId: bigint;
  approved: boolean;
  blockNumber: bigint;
}

export async function queryClaimResolved(
  client: PublicClient,
): Promise<ClaimResolvedLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.insurancePool as Address,
    evt(insurancePoolAbi, "ClaimResolved"),
  );
  return (logs as never[]).map((l: any) => ({
    claimId: l.args.claimId,
    approved: l.args.approved,
    blockNumber: l.blockNumber,
  }));
}

export interface ScoreUpdatedLog {
  agentId: `0x${string}`;
  newScore: bigint;
  blockNumber: bigint;
}

export async function queryScoreUpdated(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<ScoreUpdatedLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.reputationOracle as Address,
    evt(reputationOracleAbi, "ScoreUpdated"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    agentId: l.args.agentId,
    newScore: l.args.newScore,
    blockNumber: l.blockNumber,
  }));
}

export interface ViolationLog {
  commitId: bigint;
  agentId: `0x${string}`;
  reasonHash: `0x${string}`;
  blockNumber: bigint;
}

export async function queryViolationDetected(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<ViolationLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.mandateMonitor as Address,
    evt(mandateMonitorAbi, "ViolationDetected"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    commitId: l.args.commitId,
    agentId: l.args.agentId,
    reasonHash: l.args.reasonHash,
    blockNumber: l.blockNumber,
  }));
}

export interface AmendedLog {
  agentId: `0x${string}`;
  newVersion: bigint;
  postmortemURI: string;
  blockNumber: bigint;
}

export async function queryStrategyAmended(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<AmendedLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.riskMandate as Address,
    evt(riskMandateAbi, "StrategyAmended"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    agentId: l.args.agentId,
    newVersion: l.args.newVersion,
    postmortemURI: l.args.postmortemURI,
    blockNumber: l.blockNumber,
  }));
}
