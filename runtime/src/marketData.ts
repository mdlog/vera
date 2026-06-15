import { createHmac } from "node:crypto";
import type { MarketSnapshot, Kline } from "./types.js";

/** Minimal HTTP surface so tests can inject a fake. */
export interface BybitHttp {
  get(path: string, query: Record<string, string>): Promise<unknown>;
}

interface BybitEnvelope {
  retCode: number;
  retMsg?: string;
  result?: unknown;
}

function assertOk(env: unknown, what: string): asserts env is BybitEnvelope {
  const e = env as BybitEnvelope;
  if (!e || typeof e.retCode !== "number") {
    throw new Error(`Bybit ${what}: malformed response`);
  }
  if (e.retCode !== 0) {
    throw new Error(`Bybit ${what}: retCode=${e.retCode} ${e.retMsg ?? ""}`);
  }
}

export interface FetchSnapshotOpts {
  symbol: string;
  assetId: `0x${string}`;
  category: "linear" | "spot";
  interval: string;
  limit: number;
  /** Injectable clock for deterministic tests. */
  now: () => number;
}

export async function fetchSnapshot(http: BybitHttp, opts: FetchSnapshotOpts): Promise<MarketSnapshot> {
  const klineEnv = await http.get("/v5/market/kline", {
    category: opts.category,
    symbol: opts.symbol,
    interval: opts.interval,
    limit: String(opts.limit),
  });
  assertOk(klineEnv, "kline");
  const tickerEnv = await http.get("/v5/market/tickers", {
    category: opts.category,
    symbol: opts.symbol,
  });
  assertOk(tickerEnv, "tickers");

  const rawList = ((klineEnv.result as { list?: string[][] })?.list ?? []).slice();
  // Bybit returns newest-first; we want oldest-first for the reasoner.
  rawList.reverse();
  const klines: Kline[] = rawList.map((row) => ({
    openTime: Number(row[0]),
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
  }));

  const tickerList = (tickerEnv.result as { list?: { lastPrice?: string }[] })?.list ?? [];
  const lastPrice = Number(tickerList[0]?.lastPrice ?? "0");

  return {
    assetId: opts.assetId,
    symbol: opts.symbol,
    lastPrice,
    klines,
    fetchedAt: opts.now(),
  };
}

/**
 * REAL INTEGRATION: live Bybit v5 HTTP client over global fetch.
 * Public market endpoints (kline/tickers) need no auth; the signing helper is
 * here so the executor can reuse it for private order endpoints.
 */
export class LiveBybitHttp implements BybitHttp {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly apiSecret: string,
  ) {}

  async get(path: string, query: Record<string, string>): Promise<unknown> {
    const qs = new URLSearchParams(query).toString();
    const url = `${this.baseUrl}${path}?${qs}`;
    const res = await fetch(url, { method: "GET" });
    if (!res.ok) throw new Error(`Bybit GET ${path}: HTTP ${res.status}`);
    return res.json();
  }

  /** Bybit v5 HMAC-SHA256 signature: sign(timestamp + apiKey + recvWindow + payload). */
  sign(timestamp: string, recvWindow: string, payload: string): string {
    return createHmac("sha256", this.apiSecret)
      .update(timestamp + this.apiKey + recvWindow + payload)
      .digest("hex");
  }
}
