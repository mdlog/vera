import { describe, it, expect } from "vitest";
import { mantleTestnet, CONTRACTS } from "@/lib/chain/config";
import {
  registryAbi,
  reputationOracleAbi,
  bondVaultAbi,
  insurancePoolAbi,
  decisionLogAbi,
  riskMandateAbi,
  mandateMonitorAbi,
  identityAbi,
} from "@/lib/chain/abi";

function fnNames(abi: readonly { type: string; name?: string }[]): string[] {
  return abi.filter((x) => x.type === "function").map((x) => x.name as string);
}
function eventNames(abi: readonly { type: string; name?: string }[]): string[] {
  return abi.filter((x) => x.type === "event").map((x) => x.name as string);
}

describe("mantle testnet config", () => {
  it("uses Mantle Sepolia testnet chain id 5003", () => {
    expect(mantleTestnet.id).toBe(5003);
    expect(mantleTestnet.nativeCurrency.symbol).toBe("MNT");
    expect(mantleTestnet.rpcUrls.default.http[0]).toMatch(/^https?:\/\//);
  });

  it("declares all eight contract address slots", () => {
    expect(Object.keys(CONTRACTS).sort()).toEqual(
      [
        "bondVault",
        "decisionLog",
        "identity",
        "insurancePool",
        "mandateMonitor",
        "registry",
        "reputationOracle",
        "riskMandate",
      ].sort(),
    );
  });
});

describe("ABIs match Plan 1 names exactly", () => {
  it("ProofStakeRegistry", () => {
    expect(fnNames(registryAbi)).toEqual(
      expect.arrayContaining(["isEligible", "getAgentProfile", "feeBps"]),
    );
  });
  it("ReputationOracle", () => {
    expect(fnNames(reputationOracleAbi)).toEqual(
      expect.arrayContaining(["recordOutcome", "scoreOf"]),
    );
    expect(eventNames(reputationOracleAbi)).toEqual(
      expect.arrayContaining(["OutcomeRecorded", "ScoreUpdated"]),
    );
  });
  it("BondVault", () => {
    expect(fnNames(bondVaultAbi)).toEqual(
      expect.arrayContaining(["bondOf", "isLocked", "depositBond"]),
    );
    expect(eventNames(bondVaultAbi)).toEqual(
      expect.arrayContaining(["BondDeposited", "Slashed", "BondLocked", "BondUnlocked"]),
    );
  });
  it("InsurancePool", () => {
    expect(fnNames(insurancePoolAbi)).toEqual(
      expect.arrayContaining(["coverageCap", "poolBalance", "activeClaims", "fileClaim"]),
    );
    expect(eventNames(insurancePoolAbi)).toEqual(
      expect.arrayContaining(["ClaimFiled", "ClaimResolved", "PayoutSent"]),
    );
  });
  it("DecisionLog", () => {
    expect(fnNames(decisionLogAbi)).toEqual(
      expect.arrayContaining(["getCommit", "getReveal", "commitDecision", "revealDecision"]),
    );
    expect(eventNames(decisionLogAbi)).toEqual(
      expect.arrayContaining(["DecisionCommitted", "DecisionRevealed"]),
    );
  });
  it("RiskMandate", () => {
    expect(fnNames(riskMandateAbi)).toEqual(
      expect.arrayContaining(["currentVersion", "mandateOf"]),
    );
    expect(eventNames(riskMandateAbi)).toEqual(
      expect.arrayContaining(["MandatePublished", "StrategyAmended"]),
    );
  });
  it("MandateMonitor", () => {
    expect(fnNames(mandateMonitorAbi)).toEqual(
      expect.arrayContaining(["isViolation", "checkAndEnforce"]),
    );
    expect(eventNames(mandateMonitorAbi)).toEqual(
      expect.arrayContaining(["MandateChecked", "ViolationDetected"]),
    );
  });
  it("ERC-8004 identity", () => {
    expect(fnNames(identityAbi)).toEqual(
      expect.arrayContaining(["ownerOf", "identityURI"]),
    );
  });
});
