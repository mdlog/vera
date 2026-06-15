import { describe, it, expect } from "vitest";

describe("tooling smoke", () => {
  it("runs vitest with ESM + TS", () => {
    const sum = (a: number, b: number) => a + b;
    expect(sum(2, 3)).toBe(5);
  });

  it("has a jsdom document", () => {
    expect(typeof document).toBe("object");
    expect(document.createElement("div")).toBeTruthy();
  });
});
