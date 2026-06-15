import { describe, it, expect, afterEach } from "vitest";
import {
  buildDecisionEntries,
  buildTimeline,
  resolveAllTheses,
} from "@/lib/chain/dashboard";
import { __setThesisFetcherForTest } from "@/lib/chain/ipfs";
import { VERA_AGENT_ID } from "@/lib/fixtures";

afterEach(() => __setThesisFetcherForTest(null));

const committed = [
  {
    commitId: 1n,
    agentId: VERA_AGENT_ID,
    commitHash: "0xaa" as `0x${string}`,
    mandateVersion: 1n,
    blockNumber: 10n,
  },
  {
    commitId: 2n,
    agentId: VERA_AGENT_ID,
    commitHash: "0xbb" as `0x${string}`,
    mandateVersion: 2n,
    blockNumber: 12n,
  },
];

const revealed = [
  {
    commitId: 1n,
    agentId: VERA_AGENT_ID,
    thesisHash: "0xth1" as `0x${string}`,
    blockNumber: 11n,
  },
];

const reveals = {
  // key is the stringified commitId ("1"); a bigint literal cannot be a property name.
  1: {
    decision: { assetId: "0xbtc" as `0x${string}`, side: 0, sizePct: 20n, leverageX: 3n },
    thesisHash: "0xth1" as `0x${string}`,
    timestamp: 1781180000n,
  },
};

describe("dashboard composition", () => {
  it("buildDecisionEntries merges commits + reveals into DecisionEntry[]", () => {
    const entries = buildDecisionEntries(committed, revealed, {
      1: reveals[1],
    });
    const e1 = entries.find((e) => e.commitId === 1n)!;
    expect(e1.revealed).toBe(true);
    expect(e1.decision?.leverageX).toBe(3n);
    const e2 = entries.find((e) => e.commitId === 2n)!;
    expect(e2.revealed).toBe(false);
    expect(e2.decision).toBeUndefined();
  });

  it("buildTimeline assembles arc from violation/slash/claim/amend/score inputs", () => {
    const steps = buildTimeline({
      committed,
      violations: [
        { commitId: 2n, agentId: VERA_AGENT_ID, reasonHash: "0xr", blockNumber: 13n, timestamp: 100n },
      ],
      slashes: [
        { agentId: VERA_AGENT_ID, amount: 1000000000000000000n, reasonHash: "0xr", blockNumber: 14n, timestamp: 110n },
      ],
      claimsFiled: [
        { claimId: 1n, agentId: VERA_AGENT_ID, amount: 800000000000000000n, evidenceHash: "0xe", blockNumber: 15n, timestamp: 120n },
      ],
      payouts: [{ claimId: 1n, amount: 800000000000000000n, timestamp: 130n }],
      amendments: [
        { agentId: VERA_AGENT_ID, newVersion: 2n, postmortemURI: "ipfs://pm", blockNumber: 16n, timestamp: 140n },
      ],
      recoveredScore: { score: 742n, timestamp: 150n },
      firstCommitTimestamp: 90n,
    });
    expect(steps.map((s) => s.kind)).toEqual([
      "commit",
      "violation",
      "slash",
      "claim",
      "payout",
      "amend",
      "recover",
    ]);
  });

  it("resolveAllTheses resolves each unique thesis hash via the IPFS seam", async () => {
    __setThesisFetcherForTest(async (h: string) => `text:${h}`);
    const map = await resolveAllTheses(["0xa", "0xb", "0xa"]);
    expect(map["0xa"]).toBe("text:0xa");
    expect(map["0xb"]).toBe("text:0xb");
    expect(Object.keys(map).length).toBe(2);
  });
});
