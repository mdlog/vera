import { describe, it, expect } from "vitest";
import { keccak256, encodeAbiParameters } from "viem";
import { computeRealizedPnlBps, computeSettlementProof, attest } from "../src/attester.js";
import { Side } from "../src/types.js";
import { FakeWalletClient, FakePublicClient } from "./fakes.js";

const ORACLE = ("0x" + "0a".repeat(20)) as `0x${string}`;
const AGENT = ("0x" + "a1".repeat(32)) as `0x${string}`;
const COMMIT = ("0x" + "cc".repeat(32)) as `0x${string}`;

describe("computeRealizedPnlBps", () => {
  it("LONG profit: entry 100 → exit 110 at 3x = +3000 bps", () => {
    expect(
      computeRealizedPnlBps({ side: Side.LONG, entryPrice: 100, exitPrice: 110, leverageX: 3n }),
    ).toBe(3000n);
  });

  it("LONG loss: entry 100 → exit 95 at 2x = -1000 bps", () => {
    expect(
      computeRealizedPnlBps({ side: Side.LONG, entryPrice: 100, exitPrice: 95, leverageX: 2n }),
    ).toBe(-1000n);
  });

  it("SHORT profit: entry 100 → exit 90 at 1x = +1000 bps", () => {
    expect(
      computeRealizedPnlBps({ side: Side.SHORT, entryPrice: 100, exitPrice: 90, leverageX: 1n }),
    ).toBe(1000n);
  });

  it("returns 0 bps for a flat close", () => {
    expect(
      computeRealizedPnlBps({ side: Side.LONG, entryPrice: 100, exitPrice: 100, leverageX: 5n }),
    ).toBe(0n);
  });
});

describe("computeSettlementProof", () => {
  it("binds commitId + bybitProof + realizedPnlBps into one keccak hash", () => {
    const bybitProof = ("0x" + "bf".repeat(32)) as `0x${string}`;
    const expected = keccak256(
      encodeAbiParameters(
        [
          { name: "commitId", type: "uint256" },
          { name: "bybitProof", type: "bytes32" },
          { name: "pnlBps", type: "int256" },
        ],
        [42n, bybitProof, -1000n],
      ),
    );
    expect(computeSettlementProof({ commitId: 42n, bybitProof, realizedPnlBps: -1000n })).toBe(expected);
  });
});

describe("attest", () => {
  it("calls recordOutcome(agentId, realizedPnlBps, weight, evidenceHash)", async () => {
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient({}, { status: "success", logs: [] });
    const evidenceHash = computeSettlementProof({
      commitId: 1n,
      bybitProof: ("0x" + "bf".repeat(32)) as `0x${string}`,
      realizedPnlBps: 2500n,
    });
    void COMMIT;
    await attest(
      { wallet: wallet as never, publicClient: pub as never, reputationOracleAddress: ORACLE },
      { agentId: AGENT, outcome: { realizedPnlBps: 2500n, weight: 100n, evidenceHash } },
    );
    const w = wallet.writes[0]!;
    expect(w.address).toBe(ORACLE);
    expect(w.functionName).toBe("recordOutcome");
    expect(w.args[0]).toBe(AGENT);
    expect(w.args[1]).toBe(2500n);
    expect(w.args[2]).toBe(100n);
    expect(w.args[3]).toBe(evidenceHash);
  });

  it("throws when the recordOutcome tx reverts (e.g. caller not allowlisted)", async () => {
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient({}, { status: "reverted", logs: [] });
    await expect(
      attest(
        { wallet: wallet as never, publicClient: pub as never, reputationOracleAddress: ORACLE },
        {
          agentId: AGENT,
          outcome: { realizedPnlBps: 0n, weight: 1n, evidenceHash: ("0x" + "00".repeat(32)) as `0x${string}` },
        },
      ),
    ).rejects.toThrow(/revert/i);
  });
});
