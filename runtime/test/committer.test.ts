import { describe, it, expect } from "vitest";
import { encodeAbiParameters, keccak256 } from "viem";
import { computeCommitHash, commit, reveal } from "../src/committer.js";
import { decisionStructAbiParam } from "../src/chain/contracts.js";
import { Side, type Decision } from "../src/types.js";
import { FakeWalletClient, FakePublicClient } from "./fakes.js";

const DECISION_LOG = ("0x" + "de".repeat(20)) as `0x${string}`;
const AGENT = 1n;
const NONCE = ("0x" + "5e".repeat(32)) as `0x${string}`;
const THESIS_HASH = ("0x" + "77".repeat(32)) as `0x${string}`;

const decision: Decision = {
  assetId: ("0x" + "bb".repeat(32)) as `0x${string}`,
  side: Side.SHORT,
  sizePct: 500n,
  leverageX: 2n,
};

describe("computeCommitHash", () => {
  it("equals keccak256(abi.encode(Decision, nonce)) — known vector", () => {
    const expected = keccak256(
      encodeAbiParameters(
        [decisionStructAbiParam, { name: "nonce", type: "bytes32" }],
        [
          {
            assetId: decision.assetId,
            side: decision.side,
            sizePct: decision.sizePct,
            leverageX: decision.leverageX,
          },
          NONCE,
        ],
      ),
    );
    expect(computeCommitHash(decision, NONCE)).toBe(expected);
  });

  it("is deterministic and nonce-sensitive", () => {
    const h1 = computeCommitHash(decision, NONCE);
    const h2 = computeCommitHash(decision, ("0x" + "01".repeat(32)) as `0x${string}`);
    expect(h1).not.toBe(h2);
    expect(computeCommitHash(decision, NONCE)).toBe(h1);
  });
});

describe("commit", () => {
  it("calls commitDecision with (agentId, commitHash, mandateVersion) and decodes commitId from the event", async () => {
    const wallet = new FakeWalletClient();
    // canned DecisionCommitted log with commitId=42 (indexed topic[1])
    const pub = new FakePublicClient(
      {},
      {
        status: "success",
        logs: [
          {
            address: DECISION_LOG,
            topics: [
              // keccak of DecisionCommitted(uint256,bytes32,bytes32,uint256)
              "0x" + "00".repeat(32),
              "0x" + (42).toString(16).padStart(64, "0"), // commitId
              "0x" + AGENT.toString(16).padStart(64, "0"), // agentId (uint256)
            ],
            data: "0x",
          },
        ],
      },
    );

    const res = await commit(
      { wallet: wallet as never, publicClient: pub as never, decisionLogAddress: DECISION_LOG },
      { agentId: AGENT, decision, nonce: NONCE, mandateVersion: 7n },
    );

    expect(wallet.writes).toHaveLength(1);
    const w = wallet.writes[0]!;
    expect(w.functionName).toBe("commitDecision");
    expect(w.args[0]).toBe(AGENT);
    expect(w.args[1]).toBe(computeCommitHash(decision, NONCE));
    expect(w.args[2]).toBe(7n);
    expect(res.commitId).toBe(42n);
  });

  it("throws if the commit tx reverted", async () => {
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient({}, { status: "reverted", logs: [] });
    await expect(
      commit(
        { wallet: wallet as never, publicClient: pub as never, decisionLogAddress: DECISION_LOG },
        { agentId: AGENT, decision, nonce: NONCE, mandateVersion: 1n },
      ),
    ).rejects.toThrow(/revert/i);
  });
});

describe("reveal", () => {
  it("calls revealDecision with (commitId, decision, nonce, thesisHash)", async () => {
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient({}, { status: "success", logs: [] });
    await reveal(
      { wallet: wallet as never, publicClient: pub as never, decisionLogAddress: DECISION_LOG },
      { commitId: 42n, decision, nonce: NONCE, thesisHash: THESIS_HASH },
    );
    const w = wallet.writes[0]!;
    expect(w.functionName).toBe("revealDecision");
    expect(w.args[0]).toBe(42n);
    expect(w.args[1]).toMatchObject({ sizePct: 500n, leverageX: 2n });
    expect(w.args[2]).toBe(NONCE);
    expect(w.args[3]).toBe(THESIS_HASH);
  });
});
