import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { Side, type Decision, type Mandate, type MarketSnapshot, type ReasonerResult } from "./types.js";

export interface LlmRequest {
  systemPrompt: string;
  userPrompt: string;
}

/** LLM seam so tests can stub Claude with canned JSON. */
export interface LlmClient {
  complete(req: LlmRequest): Promise<string>;
}

const decisionSchema = z.object({
  side: z.enum(["LONG", "SHORT"]),
  sizePct: z.number(),
  leverageX: z.number(),
  thesis: z.string().min(1),
  // assetId is accepted but ignored — the runtime forces the configured asset.
  assetId: z.string().optional(),
});

const SYSTEM_PROMPT = [
  "You are VERA, an accountable autonomous perpetual-futures trader on Mantle.",
  "Every decision you output is committed on-chain BEFORE it is executed and BEFORE you know the result.",
  "You MUST stay inside the risk mandate provided. Never exceed maxLeverageX or maxPositionSizePct.",
  "Respond with ONLY a single JSON object and no prose, matching:",
  '{"side":"LONG"|"SHORT","sizePct":<bps of allotted capital, integer>,"leverageX":<integer>,"thesis":"<one paragraph rationale>"}',
].join("\n");

function buildUserPrompt(snapshot: MarketSnapshot, mandate: Mandate): string {
  const recent = snapshot.klines.slice(-30);
  return JSON.stringify(
    {
      symbol: snapshot.symbol,
      lastPrice: snapshot.lastPrice,
      recentKlines: recent,
      mandate: {
        maxLeverageX: Number(mandate.maxLeverageX),
        maxPositionSizePct: Number(mandate.maxPositionSizePct),
        maxDrawdownBps: Number(mandate.maxDrawdownBps),
        maxDailyLossBps: Number(mandate.maxDailyLossBps),
      },
    },
    null,
    2,
  );
}

function clamp(value: bigint, min: bigint, max: bigint): bigint {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function toBigintFloor(n: number, floor: bigint): bigint {
  if (!Number.isFinite(n)) return floor;
  const v = BigInt(Math.trunc(n));
  return v < floor ? floor : v;
}

export async function reason(
  llm: LlmClient,
  args: { snapshot: MarketSnapshot; mandate: Mandate },
): Promise<ReasonerResult> {
  const raw = await llm.complete({
    systemPrompt: SYSTEM_PROMPT,
    userPrompt: buildUserPrompt(args.snapshot, args.mandate),
  });

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error(`reasoner: could not parse LLM output as JSON: ${raw.slice(0, 120)}`);
  }
  const parsed = decisionSchema.parse(json);

  // Clamp to mandate ceilings so the runtime never commits a self-violating decision.
  const leverageX = clamp(toBigintFloor(parsed.leverageX, 1n), 1n, args.mandate.maxLeverageX);
  const sizePct = clamp(toBigintFloor(parsed.sizePct, 0n), 0n, args.mandate.maxPositionSizePct);

  const decision: Decision = {
    assetId: args.snapshot.assetId, // force configured asset; ignore any LLM-named asset
    side: parsed.side === "LONG" ? Side.LONG : Side.SHORT,
    sizePct,
    leverageX,
  };
  return { decision, thesis: parsed.thesis };
}

/**
 * REAL INTEGRATION: Claude Opus 4.8 via the Anthropic SDK, adaptive thinking,
 * structured-output JSON. Tests use FakeLlmClient instead.
 */
export class AnthropicLlmClient implements LlmClient {
  private client: Anthropic;
  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }
  async complete(req: LlmRequest): Promise<string> {
    // claude-opus-4-8 uses adaptive thinking + structured-output JSON via
    // `output_config.format`. These request fields are newer than the pinned
    // @anthropic-ai/sdk type surface, so the params object is built untyped and
    // passed through `unknown`. The shape matches the live Messages API.
    const params = {
      model: "claude-opus-4-8",
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      output_config: {
        effort: "high",
        format: {
          type: "json_schema",
          schema: {
            type: "object",
            properties: {
              side: { type: "string", enum: ["LONG", "SHORT"] },
              sizePct: { type: "integer" },
              leverageX: { type: "integer" },
              thesis: { type: "string" },
            },
            required: ["side", "sizePct", "leverageX", "thesis"],
            additionalProperties: false,
          },
        },
      },
      system: req.systemPrompt,
      messages: [{ role: "user", content: req.userPrompt }],
    };
    const response = await this.client.messages.create(
      params as unknown as Anthropic.MessageCreateParamsNonStreaming,
    );
    const text = response.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") throw new Error("reasoner: no text block in LLM response");
    return text.text;
  }
}
