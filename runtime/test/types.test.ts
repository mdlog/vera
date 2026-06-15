import { describe, it, expect, expectTypeOf } from "vitest";
import {
  Side,
  type Decision,
  type Mandate,
  type MarketSnapshot,
  type ReasonerResult,
  type ExecutionResult,
  type OutcomeRecord,
} from "../src/types.js";

describe("domain types", () => {
  it("Side enum matches the on-chain uint8 encoding (0=LONG, 1=SHORT)", () => {
    expect(Side.LONG).toBe(0);
    expect(Side.SHORT).toBe(1);
  });

  it("Decision mirrors the on-chain struct field-for-field", () => {
    const d: Decision = {
      assetId: ("0x" + "11".repeat(32)) as `0x${string}`,
      side: Side.LONG,
      sizePct: 1000n,
      leverageX: 3n,
    };
    expectTypeOf(d.assetId).toEqualTypeOf<`0x${string}`>();
    expectTypeOf(d.sizePct).toEqualTypeOf<bigint>();
    expect(d.leverageX).toBe(3n);
  });

  it("Mandate carries every risk field plus allowedAssets", () => {
    const m: Mandate = {
      maxLeverageX: 5n,
      maxPositionSizePct: 2000n,
      maxDrawdownBps: 1500n,
      maxDailyLossBps: 800n,
      allowedAssets: [("0x" + "aa".repeat(32)) as `0x${string}`],
    };
    expect(m.allowedAssets.length).toBe(1);
  });

  it("composite result types compose the primitives", () => {
    const snap: MarketSnapshot = {
      assetId: ("0x" + "11".repeat(32)) as `0x${string}`,
      symbol: "BTCUSDT",
      lastPrice: 65000,
      klines: [{ openTime: 1, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }],
      fetchedAt: 1700000000,
    };
    const rr: ReasonerResult = {
      decision: { assetId: snap.assetId, side: Side.SHORT, sizePct: 500n, leverageX: 2n },
      thesis: "momentum fading",
    };
    const ex: ExecutionResult = {
      orderId: "ord-1",
      filledQty: 0.01,
      avgFillPrice: 65010,
      bybitProof: ("0x" + "00".repeat(32)) as `0x${string}`,
    };
    const out: OutcomeRecord = {
      realizedPnlBps: -120n,
      weight: 100n,
      evidenceHash: ("0x" + "00".repeat(32)) as `0x${string}`,
    };
    expect(rr.thesis.length).toBeGreaterThan(0);
    expect(ex.orderId).toBe("ord-1");
    expect(out.realizedPnlBps).toBe(-120n);
  });
});
