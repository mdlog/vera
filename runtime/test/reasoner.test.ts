import { describe, it, expect } from "vitest";
import { reason } from "../src/reasoner.js";
import { Side, type MarketSnapshot, type Mandate } from "../src/types.js";
import { FakeLlmClient } from "./fakes.js";

const ASSET = ("0x" + "ab".repeat(32)) as `0x${string}`;
const OTHER = ("0x" + "cd".repeat(32)) as `0x${string}`;

const snapshot: MarketSnapshot = {
  assetId: ASSET,
  symbol: "BTCUSDT",
  lastPrice: 65000,
  klines: [{ openTime: 1, open: 64000, high: 65500, low: 63900, close: 65000, volume: 100 }],
  fetchedAt: 1700000000,
};

const mandate: Mandate = {
  maxLeverageX: 3n,
  maxPositionSizePct: 1000n, // 10%
  maxDrawdownBps: 1500n,
  maxDailyLossBps: 800n,
  allowedAssets: [ASSET],
};

describe("reason", () => {
  it("parses a well-formed LLM JSON response into a Decision + thesis", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({ side: "SHORT", sizePct: 500, leverageX: 2, thesis: "momentum fading" }),
    ]);
    const r = await reason(llm, { snapshot, mandate });
    expect(r.decision.assetId).toBe(ASSET);
    expect(r.decision.side).toBe(Side.SHORT);
    expect(r.decision.sizePct).toBe(500n);
    expect(r.decision.leverageX).toBe(2n);
    expect(r.thesis).toBe("momentum fading");
  });

  it("clamps leverage and size DOWN to the mandate ceilings (never proposes a violation)", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({ side: "LONG", sizePct: 9999, leverageX: 50, thesis: "all in" }),
    ]);
    const r = await reason(llm, { snapshot, mandate });
    expect(r.decision.leverageX).toBe(3n); // clamped to maxLeverageX
    expect(r.decision.sizePct).toBe(1000n); // clamped to maxPositionSizePct
  });

  it("forces assetId to the configured asset even if the LLM names another", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({ assetId: OTHER, side: "LONG", sizePct: 100, leverageX: 1, thesis: "x" }),
    ]);
    const r = await reason(llm, { snapshot, mandate });
    expect(r.decision.assetId).toBe(ASSET);
  });

  it("throws on non-JSON LLM output", async () => {
    const llm = new FakeLlmClient(["I cannot help with that."]);
    await expect(reason(llm, { snapshot, mandate })).rejects.toThrow(/parse|JSON/i);
  });

  it("throws on a structurally invalid Decision (missing side)", async () => {
    const llm = new FakeLlmClient([JSON.stringify({ sizePct: 100, leverageX: 1, thesis: "x" })]);
    await expect(reason(llm, { snapshot, mandate })).rejects.toThrow(/side/i);
  });

  it("floors leverage at 1 and size at 0 (no negative/zero leverage)", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({ side: "LONG", sizePct: -10, leverageX: 0, thesis: "x" }),
    ]);
    const r = await reason(llm, { snapshot, mandate });
    expect(r.decision.leverageX).toBe(1n);
    expect(r.decision.sizePct).toBe(0n);
  });

  it("sends the mandate ceilings into the prompt so the model self-limits", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({ side: "LONG", sizePct: 100, leverageX: 1, thesis: "x" }),
    ]);
    await reason(llm, { snapshot, mandate });
    const prompt = llm.requests[0]!.userPrompt;
    expect(prompt).toContain("maxLeverageX");
    expect(prompt).toContain("3");
    expect(prompt).toContain("BTCUSDT");
  });
});
