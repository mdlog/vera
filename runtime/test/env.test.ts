import { describe, it, expect } from "vitest";
import { loadConfig } from "../src/config/env.js";

const ADDR = "0x" + "ab".repeat(20);
const PK = "0x" + "11".repeat(32);
const BYTES32 = "0x" + "cd".repeat(32);

function baseEnv(): Record<string, string> {
  return {
    MANTLE_RPC_URL: "https://rpc.testnet.mantle.xyz",
    MANTLE_CHAIN_ID: "5003",
    AGENT_ID: BYTES32,
    AGENT_PRIVATE_KEY: PK,
    ANTHROPIC_API_KEY: "sk-ant-test",
    BYBIT_API_KEY: "byk",
    BYBIT_API_SECRET: "bys",
    BYBIT_BASE_URL: "https://api-testnet.bybit.com",
    TRADE_SYMBOL: "BTCUSDT",
    TRADE_ASSET_ID: BYTES32,
    ADDR_DECISION_LOG: ADDR,
    ADDR_RISK_MANDATE: ADDR,
    ADDR_BOND_VAULT: ADDR,
    ADDR_REPUTATION_ORACLE: ADDR,
    ADDR_INSURANCE_POOL: ADDR,
    ADDR_PROOF_STAKE_REGISTRY: ADDR,
    ADDR_MANDATE_MONITOR: ADDR,
    ADDR_ERC8004_IDENTITY: ADDR,
  };
}

describe("loadConfig", () => {
  it("parses a complete valid env", () => {
    const cfg = loadConfig(baseEnv());
    expect(cfg.chain.rpcUrl).toBe("https://rpc.testnet.mantle.xyz");
    expect(cfg.chain.chainId).toBe(5003);
    expect(cfg.agentId).toBe(BYTES32);
    expect(cfg.trade.symbol).toBe("BTCUSDT");
    expect(cfg.contracts.decisionLog).toBe(ADDR);
    expect(cfg.tickIntervalMs).toBe(60_000); // default
  });

  it("throws a readable error when a required var is missing", () => {
    const env = baseEnv();
    delete env.ANTHROPIC_API_KEY;
    expect(() => loadConfig(env)).toThrow(/ANTHROPIC_API_KEY/);
  });

  it("rejects a malformed contract address", () => {
    const env = baseEnv();
    env.ADDR_DECISION_LOG = "not-an-address";
    expect(() => loadConfig(env)).toThrow(/ADDR_DECISION_LOG/);
  });

  it("rejects a private key of the wrong length", () => {
    const env = baseEnv();
    env.AGENT_PRIVATE_KEY = "0xdeadbeef";
    expect(() => loadConfig(env)).toThrow(/AGENT_PRIVATE_KEY/);
  });

  it("respects an explicit TICK_INTERVAL_MS override", () => {
    const env = baseEnv();
    env.TICK_INTERVAL_MS = "5000";
    expect(loadConfig(env).tickIntervalMs).toBe(5000);
  });
});
