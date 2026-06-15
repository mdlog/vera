import { describe, it, expect } from "vitest";
import { getPublicClient, __setPublicClientForTest } from "@/lib/chain/client";
import { resolveThesis, __setThesisFetcherForTest } from "@/lib/chain/ipfs";

describe("public client seam", () => {
  it("returns a viem-shaped client with a chain id by default", () => {
    const client = getPublicClient();
    expect(client.chain?.id).toBe(5003);
  });

  it("can be overridden with a fake client for tests", () => {
    const fake = { chain: { id: 999 }, fake: true } as never;
    __setPublicClientForTest(fake);
    expect(getPublicClient()).toBe(fake);
    __setPublicClientForTest(null); // reset
  });
});

describe("ipfs thesis seam", () => {
  it("resolves a thesis string via the injected fetcher", async () => {
    __setThesisFetcherForTest(async (hash: string) => `thesis for ${hash}`);
    const text = await resolveThesis(
      "0x1111111111111111111111111111111111111111111111111111111111111111",
    );
    expect(text).toBe(
      "thesis for 0x1111111111111111111111111111111111111111111111111111111111111111",
    );
    __setThesisFetcherForTest(null); // reset
  });

  it("returns a graceful fallback when resolution throws", async () => {
    __setThesisFetcherForTest(async () => {
      throw new Error("gateway down");
    });
    const text = await resolveThesis("0xdeadbeef");
    expect(text).toMatch(/unavailable/i);
    __setThesisFetcherForTest(null);
  });
});
