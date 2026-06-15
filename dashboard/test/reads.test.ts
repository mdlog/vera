import { describe, it, expect, vi } from "vitest";
import {
  readAgentProfile,
  readScore,
  readBond,
  readCoverageCap,
  readPoolBalance,
} from "@/lib/chain/reads";
import { VERA_AGENT_ID } from "@/lib/fixtures";

// Fake viem PublicClient: routes readContract by functionName.
function fakeClient() {
  const readContract = vi.fn(async (args: { functionName: string }) => {
    switch (args.functionName) {
      case "getAgentProfile":
        return [
          5000000000000000000n,
          742n,
          0n,
          2000000000000000000n,
          "erc8004://mantle/vera",
        ];
      case "scoreOf":
        return 742n;
      case "bondOf":
        return 5000000000000000000n;
      case "coverageCap":
        return 2000000000000000000n;
      case "poolBalance":
        return 9000000000000000000n;
      default:
        throw new Error(`unexpected fn ${args.functionName}`);
    }
  });
  return { readContract } as never;
}

describe("reads", () => {
  it("readAgentProfile maps the 5-tuple into a typed object", async () => {
    const p = await readAgentProfile(fakeClient(), VERA_AGENT_ID);
    expect(p.bond).toBe(5000000000000000000n);
    expect(p.score).toBe(742n);
    expect(p.activeClaimsCount).toBe(0n);
    expect(p.coverageCap).toBe(2000000000000000000n);
    expect(p.identityURI).toBe("erc8004://mantle/vera");
  });

  it("readScore returns the bigint score", async () => {
    expect(await readScore(fakeClient(), VERA_AGENT_ID)).toBe(742n);
  });

  it("readBond returns the bigint bond", async () => {
    expect(await readBond(fakeClient(), VERA_AGENT_ID)).toBe(
      5000000000000000000n,
    );
  });

  it("readCoverageCap returns the coverage cap", async () => {
    expect(await readCoverageCap(fakeClient(), VERA_AGENT_ID)).toBe(
      2000000000000000000n,
    );
  });

  it("readPoolBalance returns the pool balance", async () => {
    expect(await readPoolBalance(fakeClient())).toBe(9000000000000000000n);
  });
});
