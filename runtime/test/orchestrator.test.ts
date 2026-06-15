import { describe, it, expect } from "vitest";
import { runRound } from "../src/orchestrator.js";
import { type Mandate } from "../src/types.js";
import {
  FakeBybitMarketClient,
  FakeBybitTradeClient,
  FakeLlmClient,
  FakeWalletClient,
  FakePublicClient,
} from "./fakes.js";

const ASSET = ("0x" + "bb".repeat(32)) as `0x${string}`;
const AGENT = 1n;
const DECISION_LOG = ("0x" + "de".repeat(20)) as `0x${string}`;
const RISK_MANDATE = ("0x" + "11".repeat(20)) as `0x${string}`;
const ORACLE = ("0x" + "0a".repeat(20)) as `0x${string}`;
const MONITOR = ("0x" + "ab".repeat(20)) as `0x${string}`;

const mandate: Mandate = {
  maxLeverageX: 3n,
  maxPositionSizePct: 1000n,
  maxDrawdownBps: 1500n,
  maxDailyLossBps: 800n,
  allowedAssets: [ASSET],
};

function buildDeps(opts: { violated: boolean; pnlExitPrice: number; scoreOf: bigint }) {
  const market = new FakeBybitMarketClient({
    "/v5/market/kline": {
      retCode: 0,
      result: { list: [["1700000060000", "64900", "65020", "64850", "65010", "10", "1"]] },
    },
    "/v5/market/tickers": { retCode: 0, result: { list: [{ lastPrice: "65000" }] } },
  });
  const llm = new FakeLlmClient([
    // reasoner round
    JSON.stringify({ side: "LONG", sizePct: 500, leverageX: 2, thesis: "breakout" }),
    // selfCorrect post-mortem round (only consumed if amendment triggers)
    JSON.stringify({
      postmortem: "reduce size",
      mandate: { maxLeverageX: 2, maxPositionSizePct: 500, maxDrawdownBps: 1000, maxDailyLossBps: 400 },
    }),
  ]);
  const trade = new FakeBybitTradeClient({ orderId: "ord-1", filledQty: 0.001, avgFillPrice: 65000 });

  const wallet = new FakeWalletClient();
  const pub = new FakePublicClient(
    {
      currentVersion: 7n,
      mandateOf: {
        maxLeverageX: mandate.maxLeverageX,
        maxPositionSizePct: mandate.maxPositionSizePct,
        maxDrawdownBps: mandate.maxDrawdownBps,
        maxDailyLossBps: mandate.maxDailyLossBps,
        allowedAssets: mandate.allowedAssets,
      },
      getReveal: [
        { assetId: ASSET, side: 0, sizePct: 500n, leverageX: 2n },
        ("0x" + "77".repeat(32)) as `0x${string}`,
      ],
      isViolation: [opts.violated, ("0x" + (opts.violated ? "aa" : "00").repeat(32)) as `0x${string}`],
      scoreOf: opts.scoreOf,
    },
    {
      status: "success",
      // canned DecisionCommitted log → commitId 99
      logs: [
        {
          address: DECISION_LOG,
          topics: [
            "0x" + "00".repeat(32),
            "0x" + (99).toString(16).padStart(64, "0"),
            "0x" + AGENT.toString(16).padStart(64, "0"),
          ],
          data: "0x",
        },
      ],
    },
  );

  return {
    market,
    llm,
    trade,
    wallet,
    pub,
    cfg: {
      agentId: AGENT,
      trade: { symbol: "BTCUSDT", assetId: ASSET, category: "linear" as const, interval: "1", limit: 1 },
      accountEquityUsd: 1000,
      // exit price drives PnL sign for the test
      exitPriceProvider: async () => opts.pnlExitPrice,
      triggerKeeper: false,
      contracts: {
        decisionLog: DECISION_LOG,
        riskMandate: RISK_MANDATE,
        reputationOracle: ORACLE,
        mandateMonitor: MONITOR,
      },
      now: () => 1700000130,
    },
  };
}

describe("runRound", () => {
  it("runs commit → execute → reveal → settle/attest in order, with commit BEFORE execute", async () => {
    const d = buildDeps({ violated: false, pnlExitPrice: 66300, scoreOf: 700n }); // +2% * 2x = +400 bps
    const trace = await runRound(
      {
        market: d.market as never,
        llm: d.llm,
        trade: d.trade,
        wallet: d.wallet as never,
        publicClient: d.pub as never,
      },
      d.cfg,
    );

    const order = trace.steps;
    expect(order.indexOf("commit")).toBeLessThan(order.indexOf("execute"));
    expect(order.indexOf("execute")).toBeLessThan(order.indexOf("reveal"));
    expect(order.indexOf("reveal")).toBeLessThanOrEqual(order.indexOf("attest"));

    // committer used the mandate version read from chain
    const commitWrite = d.wallet.writes.find((w) => w.functionName === "commitDecision")!;
    expect(commitWrite.args[2]).toBe(7n);

    // executed exactly one Bybit order
    expect(d.trade.orders).toHaveLength(1);

    // attested the realized outcome
    const attestWrite = d.wallet.writes.find((w) => w.functionName === "recordOutcome")!;
    expect(attestWrite.args[0]).toBe(AGENT);
    expect(attestWrite.args[1]).toBe(400n); // +400 bps

    // clean win, no violation, score up → no amendment
    expect(d.wallet.writes.find((w) => w.functionName === "amendStrategy")).toBeUndefined();
    expect(trace.amended).toBe(false);
  });

  it("never executes if the commit step fails (anti-backfill is preserved)", async () => {
    const d = buildDeps({ violated: false, pnlExitPrice: 66000, scoreOf: 700n });
    // force the commit tx to revert
    const pub = new FakePublicClient(
      {
        currentVersion: 7n,
        mandateOf: {
          maxLeverageX: mandate.maxLeverageX,
          maxPositionSizePct: mandate.maxPositionSizePct,
          maxDrawdownBps: mandate.maxDrawdownBps,
          maxDailyLossBps: mandate.maxDailyLossBps,
          allowedAssets: mandate.allowedAssets,
        },
        scoreOf: 700n,
      },
      { status: "reverted", logs: [] },
    );

    await expect(
      runRound(
        {
          market: d.market as never,
          llm: d.llm,
          trade: d.trade,
          wallet: d.wallet as never,
          publicClient: pub as never,
        },
        d.cfg,
      ),
    ).rejects.toThrow(/revert/i);

    // crucial: no Bybit order was placed
    expect(d.trade.orders).toHaveLength(0);
  });

  it("triggers self-correction on an on-chain violation (amendStrategy called)", async () => {
    const d = buildDeps({ violated: true, pnlExitPrice: 63700, scoreOf: 300n }); // loss + violation
    const trace = await runRound(
      {
        market: d.market as never,
        llm: d.llm,
        trade: d.trade,
        wallet: d.wallet as never,
        publicClient: d.pub as never,
      },
      d.cfg,
    );
    expect(trace.amended).toBe(true);
    expect(d.wallet.writes.find((w) => w.functionName === "amendStrategy")).toBeTruthy();
    expect(trace.steps).toContain("selfCorrect");
  });

  it("optionally triggers the on-chain keeper (checkAndEnforce) when configured — but never decides slashing itself", async () => {
    const d = buildDeps({ violated: true, pnlExitPrice: 63700, scoreOf: 300n });
    const cfg = { ...d.cfg, triggerKeeper: true };
    await runRound(
      {
        market: d.market as never,
        llm: d.llm,
        trade: d.trade,
        wallet: d.wallet as never,
        publicClient: d.pub as never,
      },
      cfg,
    );
    const keeperWrite = d.wallet.writes.find((w) => w.functionName === "checkAndEnforce");
    expect(keeperWrite).toBeTruthy();
    expect(keeperWrite!.args[0]).toBe(99n); // commitId
  });
});
