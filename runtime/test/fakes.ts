import type { Abi } from "viem";
import type { BybitHttp } from "../src/marketData.js";
import type { LlmClient, LlmRequest } from "../src/reasoner.js";
import type { BybitTradeClient, PlaceOrderParams, OrderResult } from "../src/executor.js";

/** Fake Bybit HTTP layer: returns canned JSON keyed by endpoint path. */
export class FakeBybitMarketClient implements BybitHttp {
  public calls: { path: string; query: Record<string, string> }[] = [];
  constructor(private readonly responses: Record<string, unknown>) {}

  async get(path: string, query: Record<string, string>): Promise<unknown> {
    this.calls.push({ path, query });
    const key = path;
    if (!(key in this.responses)) {
      throw new Error(`FakeBybitMarketClient: no canned response for ${key}`);
    }
    return this.responses[key];
  }
}

/** Stubbed Anthropic client: returns canned JSON text per call, records requests. */
export class FakeLlmClient implements LlmClient {
  public requests: LlmRequest[] = [];
  private queue: string[];
  constructor(responses: string[]) {
    this.queue = [...responses];
  }
  async complete(req: LlmRequest): Promise<string> {
    this.requests.push(req);
    const next = this.queue.shift();
    if (next === undefined) throw new Error("FakeLlmClient: response queue exhausted");
    return next;
  }
}

interface RecordedWrite {
  address: `0x${string}`;
  functionName: string;
  args: readonly unknown[];
}

/**
 * FakeWalletClient records writeContract calls and returns a deterministic tx hash.
 * FakePublicClient resolves canned read results and a canned receipt+logs so the
 * committer can decode the returned commitId.
 */
export class FakeWalletClient {
  public writes: RecordedWrite[] = [];
  private hashSeq = 0;
  async writeContract(req: {
    address: `0x${string}`;
    abi: Abi;
    functionName: string;
    args: readonly unknown[];
  }): Promise<`0x${string}`> {
    this.writes.push({ address: req.address, functionName: req.functionName, args: req.args });
    this.hashSeq += 1;
    return `0x${this.hashSeq.toString(16).padStart(64, "0")}` as `0x${string}`;
  }
}

export class FakePublicClient {
  public reads: { functionName: string; args: readonly unknown[] }[] = [];
  constructor(
    private readonly readResults: Record<string, unknown>,
    private readonly receipt: { status: "success" | "reverted"; logs: unknown[] } = {
      status: "success",
      logs: [],
    },
  ) {}

  async readContract(req: { functionName: string; args?: readonly unknown[] }): Promise<unknown> {
    this.reads.push({ functionName: req.functionName, args: req.args ?? [] });
    if (!(req.functionName in this.readResults)) {
      throw new Error(`FakePublicClient: no canned read for ${req.functionName}`);
    }
    return this.readResults[req.functionName];
  }

  async waitForTransactionReceipt(_: { hash: `0x${string}` }): Promise<{
    status: "success" | "reverted";
    logs: unknown[];
  }> {
    return this.receipt;
  }
}

/** Fake Bybit trading client: returns a canned fill and records placed orders. */
export class FakeBybitTradeClient implements BybitTradeClient {
  public orders: PlaceOrderParams[] = [];
  constructor(private readonly result: OrderResult) {}
  async placeOrder(params: PlaceOrderParams): Promise<OrderResult> {
    this.orders.push(params);
    return this.result;
  }
}
