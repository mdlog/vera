import { describe, it, expect } from "vitest";
import { fetchSnapshot } from "../src/marketData.js";
import { FakeBybitMarketClient } from "./fakes.js";

const ASSET = ("0x" + "ab".repeat(32)) as `0x${string}`;

// Bybit v5 returns kline rows newest-first as string arrays:
// [startMs, open, high, low, close, volume, turnover]
const klineResp = {
  retCode: 0,
  result: {
    symbol: "BTCUSDT",
    list: [
      ["1700000120000", "65010", "65100", "64950", "65040", "12.5", "1"],
      ["1700000060000", "64900", "65020", "64850", "65010", "10.0", "1"],
    ],
  },
};

const tickerResp = {
  retCode: 0,
  result: { list: [{ symbol: "BTCUSDT", lastPrice: "65040.5" }] },
};

describe("fetchSnapshot", () => {
  it("normalizes klines (oldest-first) and ticker into a MarketSnapshot", async () => {
    const http = new FakeBybitMarketClient({
      "/v5/market/kline": klineResp,
      "/v5/market/tickers": tickerResp,
    });
    const snap = await fetchSnapshot(http, {
      symbol: "BTCUSDT",
      assetId: ASSET,
      category: "linear",
      interval: "1",
      limit: 2,
      now: () => 1700000130,
    });

    expect(snap.symbol).toBe("BTCUSDT");
    expect(snap.assetId).toBe(ASSET);
    expect(snap.lastPrice).toBe(65040.5);
    expect(snap.fetchedAt).toBe(1700000130);
    // re-ordered oldest-first
    expect(snap.klines.map((k) => k.openTime)).toEqual([1700000060000, 1700000120000]);
    expect(snap.klines[1]?.close).toBe(65040);
    expect(snap.klines[0]?.volume).toBe(10.0);
  });

  it("passes the right query params to Bybit", async () => {
    const http = new FakeBybitMarketClient({
      "/v5/market/kline": klineResp,
      "/v5/market/tickers": tickerResp,
    });
    await fetchSnapshot(http, {
      symbol: "BTCUSDT",
      assetId: ASSET,
      category: "linear",
      interval: "1",
      limit: 2,
      now: () => 1,
    });
    const klineCall = http.calls.find((c) => c.path === "/v5/market/kline");
    expect(klineCall?.query).toMatchObject({
      category: "linear",
      symbol: "BTCUSDT",
      interval: "1",
      limit: "2",
    });
  });

  it("throws on a Bybit error retCode", async () => {
    const http = new FakeBybitMarketClient({
      "/v5/market/kline": { retCode: 10001, retMsg: "bad", result: {} },
      "/v5/market/tickers": tickerResp,
    });
    await expect(
      fetchSnapshot(http, {
        symbol: "BTCUSDT",
        assetId: ASSET,
        category: "linear",
        interval: "1",
        limit: 2,
        now: () => 1,
      }),
    ).rejects.toThrow(/10001|bad/);
  });
});
