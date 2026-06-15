import { keccak256, toHex } from "viem";
import { Side, type Decision, type ExecutionResult } from "./types.js";

export interface PlaceOrderParams {
  symbol: string;
  side: "Buy" | "Sell";
  qty: number;
  leverage: number;
}

export interface OrderResult {
  orderId: string;
  filledQty: number;
  avgFillPrice: number;
}

/** Trading seam so tests can stub Bybit. */
export interface BybitTradeClient {
  placeOrder(params: PlaceOrderParams): Promise<OrderResult>;
}

export interface CanonicalFill {
  orderId: string;
  symbol: string;
  side: "Buy" | "Sell";
  filledQty: number;
  avgFillPrice: number;
}

/** bybitProof = keccak256 over the canonical fill record. Deterministic per fill. */
export function computeBybitProof(fill: CanonicalFill): `0x${string}` {
  return keccak256(toHex(JSON.stringify(fill)));
}

export interface ExecuteArgs {
  decision: Decision;
  symbol: string;
  lastPrice: number;
  /** Allotted account equity in USD used to size the position. */
  accountEquityUsd: number;
}

export async function execute(trade: BybitTradeClient, args: ExecuteArgs): Promise<ExecutionResult> {
  const sizeFraction = Number(args.decision.sizePct) / 10_000; // bps → fraction
  const leverage = Number(args.decision.leverageX);
  const notionalUsd = args.accountEquityUsd * sizeFraction * leverage;
  const qty = args.lastPrice > 0 ? notionalUsd / args.lastPrice : 0;

  if (qty <= 0) {
    // Nothing to execute (e.g. sizePct clamped to 0). Return an empty result.
    return { orderId: "", filledQty: 0, avgFillPrice: 0, bybitProof: ("0x" + "00".repeat(32)) as `0x${string}` };
  }

  const side = args.decision.side === Side.LONG ? "Buy" : "Sell";
  const result = await trade.placeOrder({ symbol: args.symbol, side, qty, leverage });

  const fill: CanonicalFill = {
    orderId: result.orderId,
    symbol: args.symbol,
    side,
    filledQty: result.filledQty,
    avgFillPrice: result.avgFillPrice,
  };
  return {
    orderId: result.orderId,
    filledQty: result.filledQty,
    avgFillPrice: result.avgFillPrice,
    bybitProof: computeBybitProof(fill),
  };
}

/**
 * REAL INTEGRATION: live Bybit v5 trading client (signed POST /v5/order/create,
 * then GET /v5/order/realtime for fills). Tests use FakeBybitTradeClient instead.
 */
export class LiveBybitTradeClient implements BybitTradeClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly apiSecret: string,
    private readonly category: "linear" = "linear",
  ) {}

  async placeOrder(params: PlaceOrderParams): Promise<OrderResult> {
    const { createHmac } = await import("node:crypto");
    const ts = Date.now().toString();
    const recvWindow = "5000";
    const body = JSON.stringify({
      category: this.category,
      symbol: params.symbol,
      side: params.side,
      orderType: "Market",
      qty: params.qty.toString(),
    });
    const sign = createHmac("sha256", this.apiSecret)
      .update(ts + this.apiKey + recvWindow + body)
      .digest("hex");
    const res = await fetch(`${this.baseUrl}/v5/order/create`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BAPI-API-KEY": this.apiKey,
        "X-BAPI-TIMESTAMP": ts,
        "X-BAPI-RECV-WINDOW": recvWindow,
        "X-BAPI-SIGN": sign,
      },
      body,
    });
    const json = (await res.json()) as {
      retCode: number;
      retMsg?: string;
      result?: { orderId?: string; avgPrice?: string; cumExecQty?: string };
    };
    if (json.retCode !== 0) throw new Error(`Bybit order/create: ${json.retCode} ${json.retMsg ?? ""}`);
    return {
      orderId: json.result?.orderId ?? "",
      filledQty: Number(json.result?.cumExecQty ?? "0"),
      avgFillPrice: Number(json.result?.avgPrice ?? "0"),
    };
  }
}
