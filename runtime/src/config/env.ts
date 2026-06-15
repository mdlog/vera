import { z } from "zod";

const hexAddress = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/, "must be a 20-byte 0x address");
const hexPrivKey = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, "must be a 32-byte 0x private key");
const bytes32 = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, "must be a 32-byte 0x value");
const uint256Decimal = z
  .string()
  .regex(/^[0-9]+$/, "must be a uint256 decimal string (e.g. \"1\")");

const schema = z.object({
  MANTLE_RPC_URL: z.string().url(),
  MANTLE_CHAIN_ID: z.coerce.number().int().positive(),
  AGENT_ID: uint256Decimal,
  AGENT_PRIVATE_KEY: hexPrivKey,
  ANTHROPIC_API_KEY: z.string().min(1),
  BYBIT_API_KEY: z.string().min(1),
  BYBIT_API_SECRET: z.string().min(1),
  BYBIT_BASE_URL: z.string().url(),
  TRADE_SYMBOL: z.string().min(1),
  TRADE_ASSET_ID: bytes32,
  ADDR_DECISION_LOG: hexAddress,
  ADDR_RISK_MANDATE: hexAddress,
  ADDR_BOND_VAULT: hexAddress,
  ADDR_REPUTATION_ORACLE: hexAddress,
  ADDR_INSURANCE_POOL: hexAddress,
  ADDR_PROOF_STAKE_REGISTRY: hexAddress,
  ADDR_MANDATE_MONITOR: hexAddress,
  ADDR_ERC8004_IDENTITY: hexAddress,
  TICK_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),
});

export interface VeraConfig {
  chain: { rpcUrl: string; chainId: number };
  agentId: bigint;
  agentPrivateKey: `0x${string}`;
  anthropicApiKey: string;
  bybit: { apiKey: string; apiSecret: string; baseUrl: string };
  trade: { symbol: string; assetId: `0x${string}` };
  contracts: {
    decisionLog: `0x${string}`;
    riskMandate: `0x${string}`;
    bondVault: `0x${string}`;
    reputationOracle: `0x${string}`;
    insurancePool: `0x${string}`;
    proofStakeRegistry: `0x${string}`;
    mandateMonitor: `0x${string}`;
    erc8004Identity: `0x${string}`;
  };
  tickIntervalMs: number;
}

/** Validate `env` (defaults to `process.env`) and produce a strongly-typed config. */
export function loadConfig(env: Record<string, string | undefined> = process.env): VeraConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join("\n")}`);
  }
  const e = parsed.data;
  return {
    chain: { rpcUrl: e.MANTLE_RPC_URL, chainId: e.MANTLE_CHAIN_ID },
    agentId: BigInt(e.AGENT_ID),
    agentPrivateKey: e.AGENT_PRIVATE_KEY as `0x${string}`,
    anthropicApiKey: e.ANTHROPIC_API_KEY,
    bybit: { apiKey: e.BYBIT_API_KEY, apiSecret: e.BYBIT_API_SECRET, baseUrl: e.BYBIT_BASE_URL },
    trade: { symbol: e.TRADE_SYMBOL, assetId: e.TRADE_ASSET_ID as `0x${string}` },
    contracts: {
      decisionLog: e.ADDR_DECISION_LOG as `0x${string}`,
      riskMandate: e.ADDR_RISK_MANDATE as `0x${string}`,
      bondVault: e.ADDR_BOND_VAULT as `0x${string}`,
      reputationOracle: e.ADDR_REPUTATION_ORACLE as `0x${string}`,
      insurancePool: e.ADDR_INSURANCE_POOL as `0x${string}`,
      proofStakeRegistry: e.ADDR_PROOF_STAKE_REGISTRY as `0x${string}`,
      mandateMonitor: e.ADDR_MANDATE_MONITOR as `0x${string}`,
      erc8004Identity: e.ADDR_ERC8004_IDENTITY as `0x${string}`,
    },
    tickIntervalMs: e.TICK_INTERVAL_MS,
  };
}
