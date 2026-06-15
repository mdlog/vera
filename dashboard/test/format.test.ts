import { describe, it, expect } from "vitest";
import {
  bpsToPct,
  weiToToken,
  scoreToPct,
  shortHex,
  formatTime,
  sideLabel,
} from "@/lib/format";

describe("formatters", () => {
  it("bpsToPct converts basis points to percent string", () => {
    expect(bpsToPct(250n)).toBe("2.50%");
    expect(bpsToPct(-1200n)).toBe("-12.00%");
    expect(bpsToPct(0n)).toBe("0.00%");
  });

  it("weiToToken renders 18-decimal wei with 2 dp", () => {
    expect(weiToToken(1500000000000000000n)).toBe("1.50");
    expect(weiToToken(0n)).toBe("0.00");
    expect(weiToToken(123456000000000000000n)).toBe("123.46");
  });

  it("scoreToPct maps 0..1000 score to percent", () => {
    expect(scoreToPct(720n)).toBe("72.0%");
    expect(scoreToPct(1000n)).toBe("100.0%");
    expect(scoreToPct(0n)).toBe("0.0%");
  });

  it("shortHex truncates a 0x hash", () => {
    expect(shortHex("0x1234567890abcdef1234567890abcdef")).toBe("0x1234…cdef");
  });

  it("formatTime renders a unix-second timestamp as HH:MM:SS UTC", () => {
    // 2026-06-15T12:34:56Z
    expect(formatTime(1781181296n)).toBe("12:34:56");
  });

  it("sideLabel maps uint8 side to LONG/SHORT", () => {
    expect(sideLabel(0)).toBe("LONG");
    expect(sideLabel(1)).toBe("SHORT");
  });
});
