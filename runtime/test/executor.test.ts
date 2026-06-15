import { describe, it, expect } from "vitest";
import { keccak256, toHex } from "viem";
import { execute, computeBybitProof } from "../src/executor.js";
import { Side, type Decision } from "../src/types.js";
import { FakeBybitTradeClient } from "./fakes.js";

const decisionLong: Decision = {
  assetId: ("0x" + "bb".repeat(32)) as `0x${string}`,
  side: Side.LONG,
  sizePct: 1000n, // 10%
  leverageX: 3n,
};

describe("computeBybitProof", () => {
  it("is keccak256 over the canonical fill record (deterministic)", () => {
    const rec = { orderId: "ord-1", symbol: "BTCUSDT", side: "Buy" as const, filledQty: 0.01, avgFillPrice: 65010 };
    const expected = keccak256(toHex(JSON.stringify(rec)));
    expect(computeBybitProof(rec)).toBe(expected);
    expect(computeBybitProof(rec)).toBe(computeBybitProof(rec));
  });

  it("changes when any fill field changes", () => {
    const a = computeBybitProof({ orderId: "ord-1", symbol: "BTCUSDT", side: "Buy", filledQty: 0.01, avgFillPrice: 65010 });
    const b = computeBybitProof({ orderId: "ord-1", symbol: "BTCUSDT", side: "Buy", filledQty: 0.02, avgFillPrice: 65010 });
    expect(a).not.toBe(b);
  });
});

describe("execute", () => {
  it("maps LONG→Buy, derives qty from sizePct*equity*leverage/price, and captures fills + proof", async () => {
    const trade = new FakeBybitTradeClient({
      orderId: "ord-1",
      filledQty: 0.046,
      avgFillPrice: 65000,
    });
    const res = await execute(trade, {
      decision: decisionLong,
      symbol: "BTCUSDT",
      lastPrice: 65000,
      accountEquityUsd: 1000,
    });

    expect(trade.orders).toHaveLength(1);
    const o = trade.orders[0]!;
    expect(o.symbol).toBe("BTCUSDT");
    expect(o.side).toBe("Buy");
    // notional = equity(1000) * sizePct(10%) * leverage(3) = 300 USD; qty = 300/65000
    expect(o.qty).toBeCloseTo(300 / 65000, 6);

    expect(res.orderId).toBe("ord-1");
    expect(res.filledQty).toBe(0.046);
    expect(res.avgFillPrice).toBe(65000);
    expect(res.bybitProof).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("maps SHORT→Sell", async () => {
    const trade = new FakeBybitTradeClient({ orderId: "o2", filledQty: 0.001, avgFillPrice: 65000 });
    await execute(trade, {
      decision: { ...decisionLong, side: Side.SHORT },
      symbol: "BTCUSDT",
      lastPrice: 65000,
      accountEquityUsd: 1000,
    });
    expect(trade.orders[0]!.side).toBe("Sell");
  });

  it("skips the order when computed qty rounds to zero (sizePct=0)", async () => {
    const trade = new FakeBybitTradeClient({ orderId: "x", filledQty: 0, avgFillPrice: 0 });
    const res = await execute(trade, {
      decision: { ...decisionLong, sizePct: 0n },
      symbol: "BTCUSDT",
      lastPrice: 65000,
      accountEquityUsd: 1000,
    });
    expect(trade.orders).toHaveLength(0);
    expect(res.orderId).toBe("");
    expect(res.filledQty).toBe(0);
  });
});
