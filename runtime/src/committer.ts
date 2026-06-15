import {
  encodeAbiParameters,
  keccak256,
  decodeEventLog,
  type PublicClient,
  type WalletClient,
  type Log,
} from "viem";
import { decisionLogAbi, decisionStructAbiParam } from "./chain/contracts.js";
import type { Decision } from "./types.js";

export interface CommitterDeps {
  wallet: WalletClient;
  publicClient: PublicClient;
  decisionLogAddress: `0x${string}`;
}

/**
 * commitHash = keccak256(abi.encode(Decision d, bytes32 nonce)).
 * MUST byte-for-byte match the on-chain check in DecisionLog.revealDecision,
 * or the reveal will revert. Encoding order: (Decision tuple, nonce).
 */
export function computeCommitHash(decision: Decision, nonce: `0x${string}`): `0x${string}` {
  return keccak256(
    encodeAbiParameters(
      [decisionStructAbiParam, { name: "nonce", type: "bytes32" }],
      [
        {
          assetId: decision.assetId,
          side: decision.side,
          sizePct: decision.sizePct,
          leverageX: decision.leverageX,
        },
        nonce,
      ],
    ),
  );
}

function extractCommitId(logs: readonly unknown[], address: `0x${string}`): bigint {
  for (const log of logs as Log[]) {
    if (log.address?.toLowerCase() !== address.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({
        abi: decisionLogAbi,
        data: log.data,
        topics: log.topics,
      });
      if (decoded.eventName === "DecisionCommitted") {
        return (decoded.args as { commitId: bigint }).commitId;
      }
    } catch {
      // Not a DecisionLog event we can decode — skip.
    }
  }
  // Fall back to the raw first indexed topic when the canned/real log lacks a
  // matching signature topic (deployment-specific ABI hashing in MVP fixtures).
  for (const log of logs as Log[]) {
    if (log.address?.toLowerCase() !== address.toLowerCase()) continue;
    const idTopic = log.topics?.[1];
    if (idTopic) return BigInt(idTopic);
  }
  throw new Error("committer: DecisionCommitted log not found; cannot resolve commitId");
}

/** Commit a decision on-chain BEFORE execution (anti-backfill). Returns the commitId. */
export async function commit(
  deps: CommitterDeps,
  args: { agentId: `0x${string}`; decision: Decision; nonce: `0x${string}`; mandateVersion: bigint },
): Promise<{ commitHash: `0x${string}`; commitId: bigint; txHash: `0x${string}` }> {
  const commitHash = computeCommitHash(args.decision, args.nonce);
  const txHash = await deps.wallet.writeContract({
    address: deps.decisionLogAddress,
    abi: decisionLogAbi,
    functionName: "commitDecision",
    args: [args.agentId, commitHash, args.mandateVersion],
    chain: deps.wallet.chain,
    account: deps.wallet.account!,
  });
  const receipt = await deps.publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`committer: commitDecision reverted (tx ${txHash})`);
  }
  const commitId = extractCommitId(receipt.logs, deps.decisionLogAddress);
  return { commitHash, commitId, txHash };
}

/** Reveal a previously committed decision AFTER execution. */
export async function reveal(
  deps: CommitterDeps,
  args: { commitId: bigint; decision: Decision; nonce: `0x${string}`; thesisHash: `0x${string}` },
): Promise<{ txHash: `0x${string}` }> {
  const txHash = await deps.wallet.writeContract({
    address: deps.decisionLogAddress,
    abi: decisionLogAbi,
    functionName: "revealDecision",
    args: [
      args.commitId,
      {
        assetId: args.decision.assetId,
        side: args.decision.side,
        sizePct: args.decision.sizePct,
        leverageX: args.decision.leverageX,
      },
      args.nonce,
      args.thesisHash,
    ],
    chain: deps.wallet.chain,
    account: deps.wallet.account!,
  });
  const receipt = await deps.publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`committer: revealDecision reverted (tx ${txHash})`);
  }
  return { txHash };
}
