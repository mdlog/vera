import { describe, it, expect } from "vitest";
import { shouldAmend, runSelfCorrection } from "../src/selfCorrect.js";
import { type Mandate } from "../src/types.js";
import { FakeLlmClient, FakeWalletClient, FakePublicClient } from "./fakes.js";

const RISK_MANDATE = ("0x" + "11".repeat(20)) as `0x${string}`;
const AGENT = ("0x" + "a1".repeat(32)) as `0x${string}`;

const currentMandate: Mandate = {
  maxLeverageX: 5n,
  maxPositionSizePct: 2000n,
  maxDrawdownBps: 1500n,
  maxDailyLossBps: 800n,
  allowedAssets: [("0x" + "bb".repeat(32)) as `0x${string}`],
};

describe("shouldAmend", () => {
  it("amends on an on-chain mandate violation", () => {
    expect(shouldAmend({ violated: true, realizedPnlBps: 100n, scoreDropped: false })).toBe(true);
  });

  it("amends when reputation score dropped", () => {
    expect(shouldAmend({ violated: false, realizedPnlBps: 50n, scoreDropped: true })).toBe(true);
  });

  it("amends on a heavy realized loss even without a violation", () => {
    expect(shouldAmend({ violated: false, realizedPnlBps: -1200n, scoreDropped: false })).toBe(true);
  });

  it("does NOT amend on a small win and no violation", () => {
    expect(shouldAmend({ violated: false, realizedPnlBps: 300n, scoreDropped: false })).toBe(false);
  });
});

describe("runSelfCorrection", () => {
  it("calls amendStrategy with an LLM-derived tightened mandate when correction is warranted", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({
        postmortem: "Over-sized on a momentum signal that reversed; tighten leverage and size.",
        mandate: {
          maxLeverageX: 3,
          maxPositionSizePct: 1000,
          maxDrawdownBps: 1000,
          maxDailyLossBps: 500,
        },
      }),
    ]);
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient(
      {
        getReveal: [
          { assetId: currentMandate.allowedAssets[0], side: 0, sizePct: 1900n, leverageX: 5n },
          ("0x" + "77".repeat(32)) as `0x${string}`,
        ],
        isViolation: [true, ("0x" + "aa".repeat(32)) as `0x${string}`],
        scoreOf: 410n,
      },
      { status: "success", logs: [] },
    );

    const res = await runSelfCorrection(
      {
        llm,
        wallet: wallet as never,
        publicClient: pub as never,
        riskMandateAddress: RISK_MANDATE,
        decisionLogAddress: ("0x" + "de".repeat(20)) as `0x${string}`,
        mandateMonitorAddress: ("0x" + "ab".repeat(20)) as `0x${string}`,
        reputationOracleAddress: ("0x" + "0a".repeat(20)) as `0x${string}`,
      },
      {
        agentId: AGENT,
        commitId: 42n,
        currentMandate,
        previousScore: 600n,
      },
    );

    expect(res.amended).toBe(true);
    const w = wallet.writes.find((x) => x.functionName === "amendStrategy")!;
    expect(w.address).toBe(RISK_MANDATE);
    expect(w.args[0]).toBe(AGENT);
    expect(w.args[1]).toMatchObject({ maxLeverageX: 3n, maxPositionSizePct: 1000n });
    // post-mortem URI is a non-empty string
    expect(typeof w.args[2]).toBe("string");
    expect((w.args[2] as string).length).toBeGreaterThan(0);
  });

  it("does NOT call amendStrategy when no correction is warranted (clean win, no violation)", async () => {
    const llm = new FakeLlmClient([]); // must never be consulted
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient(
      {
        getReveal: [
          { assetId: currentMandate.allowedAssets[0], side: 0, sizePct: 500n, leverageX: 2n },
          ("0x" + "77".repeat(32)) as `0x${string}`,
        ],
        isViolation: [false, ("0x" + "00".repeat(32)) as `0x${string}`],
        scoreOf: 650n,
      },
      { status: "success", logs: [] },
    );

    const res = await runSelfCorrection(
      {
        llm,
        wallet: wallet as never,
        publicClient: pub as never,
        riskMandateAddress: RISK_MANDATE,
        decisionLogAddress: ("0x" + "de".repeat(20)) as `0x${string}`,
        mandateMonitorAddress: ("0x" + "ab".repeat(20)) as `0x${string}`,
        reputationOracleAddress: ("0x" + "0a".repeat(20)) as `0x${string}`,
      },
      {
        agentId: AGENT,
        commitId: 7n,
        currentMandate,
        previousScore: 600n, // score went UP to 650 → not dropped
        realizedPnlBps: 400n,
      },
    );

    expect(res.amended).toBe(false);
    expect(wallet.writes.find((x) => x.functionName === "amendStrategy")).toBeUndefined();
    expect(llm.requests).toHaveLength(0);
  });

  it("clamps the LLM-proposed amended mandate to be no looser than the current one", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({
        postmortem: "Tries to LOOSEN limits — must be rejected/clamped.",
        mandate: { maxLeverageX: 20, maxPositionSizePct: 9999, maxDrawdownBps: 9999, maxDailyLossBps: 9999 },
      }),
    ]);
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient(
      {
        getReveal: [
          { assetId: currentMandate.allowedAssets[0], side: 1, sizePct: 1900n, leverageX: 5n },
          ("0x" + "77".repeat(32)) as `0x${string}`,
        ],
        isViolation: [true, ("0x" + "aa".repeat(32)) as `0x${string}`],
        scoreOf: 300n,
      },
      { status: "success", logs: [] },
    );

    await runSelfCorrection(
      {
        llm,
        wallet: wallet as never,
        publicClient: pub as never,
        riskMandateAddress: RISK_MANDATE,
        decisionLogAddress: ("0x" + "de".repeat(20)) as `0x${string}`,
        mandateMonitorAddress: ("0x" + "ab".repeat(20)) as `0x${string}`,
        reputationOracleAddress: ("0x" + "0a".repeat(20)) as `0x${string}`,
      },
      { agentId: AGENT, commitId: 9n, currentMandate, previousScore: 600n },
    );

    const w = wallet.writes.find((x) => x.functionName === "amendStrategy")!;
    // self-correction must only tighten: amended ≤ current ceilings
    expect(w.args[1]).toMatchObject({ maxLeverageX: 5n, maxPositionSizePct: 2000n });
  });
});
