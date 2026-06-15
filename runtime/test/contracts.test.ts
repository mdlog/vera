import { describe, it, expect } from "vitest";
import { toFunctionSelector, getAbiItem } from "viem";
import {
  decisionLogAbi,
  riskMandateAbi,
  reputationOracleAbi,
  mandateMonitorAbi,
  proofStakeRegistryAbi,
  decisionStructAbiParam,
  mandateStructAbiParam,
} from "../src/chain/contracts.js";

describe("contract ABIs match Plan-1 signatures", () => {
  it("DecisionLog exposes commitDecision / revealDecision / getCommit / getReveal", () => {
    for (const name of ["commitDecision", "revealDecision", "getCommit", "getReveal"]) {
      expect(getAbiItem({ abi: decisionLogAbi, name: name as never })).toBeTruthy();
    }
  });

  it("commitDecision selector is keccak256('commitDecision(uint256,bytes32,uint256)')[0:4]", () => {
    const sel = toFunctionSelector("commitDecision(uint256,bytes32,uint256)");
    const item = getAbiItem({ abi: decisionLogAbi, name: "commitDecision" });
    expect(toFunctionSelector(item as never)).toBe(sel);
  });

  it("RiskMandate exposes publishMandate / amendStrategy / currentVersion / mandateOf", () => {
    for (const name of ["publishMandate", "amendStrategy", "currentVersion", "mandateOf"]) {
      expect(getAbiItem({ abi: riskMandateAbi, name: name as never })).toBeTruthy();
    }
  });

  it("ReputationOracle exposes recordOutcome / scoreOf", () => {
    expect(getAbiItem({ abi: reputationOracleAbi, name: "recordOutcome" })).toBeTruthy();
    expect(getAbiItem({ abi: reputationOracleAbi, name: "scoreOf" })).toBeTruthy();
  });

  it("MandateMonitor exposes checkAndEnforce / isViolation", () => {
    expect(getAbiItem({ abi: mandateMonitorAbi, name: "checkAndEnforce" })).toBeTruthy();
    expect(getAbiItem({ abi: mandateMonitorAbi, name: "isViolation" })).toBeTruthy();
  });

  it("ProofStakeRegistry exposes isEligible / getAgentProfile / feeBps", () => {
    for (const name of ["isEligible", "getAgentProfile", "feeBps"]) {
      expect(getAbiItem({ abi: proofStakeRegistryAbi, name: name as never })).toBeTruthy();
    }
  });

  it("the Decision tuple ABI param has exactly the 4 ordered fields", () => {
    expect(decisionStructAbiParam.components.map((c) => c.name)).toEqual([
      "assetId",
      "side",
      "sizePct",
      "leverageX",
    ]);
    expect(decisionStructAbiParam.components.map((c) => c.type)).toEqual([
      "bytes32",
      "uint8",
      "uint256",
      "uint256",
    ]);
  });

  it("the Mandate tuple ABI param has exactly the 5 ordered fields", () => {
    expect(mandateStructAbiParam.components.map((c) => c.name)).toEqual([
      "maxLeverageX",
      "maxPositionSizePct",
      "maxDrawdownBps",
      "maxDailyLossBps",
      "allowedAssets",
    ]);
  });
});
