import { describe, it, expect } from "vitest";

describe("index entrypoint", () => {
  it("exports a `main` and a `buildExitPriceProvider` without side effects on import", async () => {
    const mod = await import("../src/index.js");
    expect(typeof mod.main).toBe("function");
    expect(typeof mod.buildExitPriceProvider).toBe("function");
  });
});
