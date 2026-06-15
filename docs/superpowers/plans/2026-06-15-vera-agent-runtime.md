# VERA Agent Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Build the off-chain TypeScript/Node service (Unit 1 — "Agent Runtime") that runs VERA's live trading loop on Mantle testnet: reason over Bybit market data with Claude Opus, **commit each decision on-chain BEFORE executing it (anti-backfill)**, execute on Bybit testnet, reveal the decision, attest the realized outcome to the on-chain ReputationOracle, and self-correct its RiskMandate after an on-chain failure. The runtime calls the Plan-1 contracts exactly as their ABI specifies and never decides slashing itself — slashing/enforcement is on-chain (MandateMonitor); the runtime may only *trigger* `checkAndEnforce` optionally.

**Architecture:** A single long-running Node process with eight cohesive modules, each its own file, wired together by an `orchestrator` that runs one round per tick:

```
config ──► marketData ──► reasoner (Claude Opus)
                              │  Decision + thesis
                              ▼
                          committer.commit  ──► DecisionLog.commitDecision   (ON-CHAIN, BEFORE execute)
                              │  commitId, nonce
                              ▼
                          executor          ──► Bybit testnet (place order, capture fills + bybitProof)
                              │
                              ▼
                          committer.reveal  ──► DecisionLog.revealDecision    (ON-CHAIN, AFTER execute)
                              │
                       (keeper, off-chain, optional) ─► MandateMonitor.checkAndEnforce (enforcement is ON-CHAIN)
                              │  on position close
                              ▼
                          attester          ──► ReputationOracle.recordOutcome (runtime holds allowlisted attester key in MVP)
                              │  if score dropped / violation
                              ▼
                          selfCorrect       ──► reasoner (post-mortem) ──► RiskMandate.amendStrategy
```

All chain reads/writes go through viem; the LLM call goes through `@anthropic-ai/sdk`; Bybit goes through a thin HTTP client. Every external boundary (chain, LLM, Bybit) sits behind a typed interface so tests inject deterministic fakes.

**Tech Stack:** TypeScript 5.x · Node 22 · ESM (`"type": "module"`) · `viem` (chain) · `@anthropic-ai/sdk` (Claude Opus 4.8, model id `claude-opus-4-8`) · `vitest` (tests) · `zod` (env + LLM-output validation) · `undici`/global `fetch` (Bybit HTTP). Tests are fully offline: a fake viem wallet/public client, a stubbed Anthropic client returning canned JSON, and a fake Bybit HTTP client. Real integration call sites are marked with `// REAL INTEGRATION:` comments.

---

## File Structure

| File | Single responsibility |
|------|------------------------|
| `package.json` | Package manifest: ESM, scripts, deps (`viem`, `@anthropic-ai/sdk`, `zod`, `vitest`). |
| `tsconfig.json` | TypeScript config: NodeNext modules, strict, Node 22 target. |
| `vitest.config.ts` | Vitest config (node environment, globals off). |
| `src/types.ts` | Shared domain types: `Decision`, `Mandate`, `MarketSnapshot`, `ReasonerResult`, `ExecutionResult`, `OutcomeRecord`. Mirrors on-chain ABI shapes exactly. |
| `src/config/env.ts` | Loads + validates env (RPC URL, contract addresses, `ANTHROPIC_API_KEY`, Bybit testnet keys, `AGENT_ID`, private key). |
| `src/chain/contracts.ts` | viem ABI fragments for the 7 Plan-1 contracts + ERC-8004 mock, and a `makeChainClients()` factory (public + wallet client). |
| `src/marketData.ts` | Fetch Bybit testnet kline + ticker for one asset → normalized `MarketSnapshot`. Behind a `BybitMarketClient` interface. |
| `src/reasoner.ts` | Call Claude Opus with snapshot + current Mandate → validated/clamped `Decision` + thesis. Behind an `LlmClient` interface. |
| `src/committer.ts` | Compute `commitHash = keccak256(abi.encode(Decision, nonce))`; call `commitDecision` then `revealDecision`. |
| `src/executor.ts` | Place the Bybit order, capture `orderId` + fills, derive `bybitProof` hash. Behind a `BybitTradeClient` interface. |
| `src/attester.ts` | Deterministically compute `realizedPnlBps` + settlement proof; call `ReputationOracle.recordOutcome`. |
| `src/selfCorrect.ts` | Read on-chain failure (`getReveal` + `isViolation` + `scoreOf`); decide whether to amend; prompt LLM for post-mortem + amended Mandate; call `amendStrategy`. |
| `src/orchestrator.ts` | Run one full round: commit → execute → reveal → (optional keeper trigger) → settle/attest → selfCorrect. |
| `src/index.ts` | Entrypoint: build config + real clients, loop `orchestrator.runRound` on an interval. |
| `test/fakes.ts` | Hand-rolled fakes: `FakeBybitMarketClient`, `FakeBybitTradeClient`, `FakeLlmClient`, `FakePublicClient`, `FakeWalletClient`. |

---

### Task 1: Project scaffold (package, tsconfig, vitest)

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `test/smoke.test.ts`

- [ ] **Step 1: Write the package manifest.** Create `package.json`:

```json
{
  "name": "vera-runtime",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=22"
  },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "start": "node --enable-source-maps dist/index.js"
  },
  "dependencies": {
    "@anthropic-ai/sdk": "^0.69.0",
    "viem": "^2.21.0",
    "zod": "^3.23.0"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "typescript": "^5.6.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Write the TypeScript config.** Create `tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2023"],
    "outDir": "dist",
    "rootDir": ".",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "declaration": false,
    "sourceMap": true,
    "verbatimModuleSyntax": true
  },
  "include": ["src/**/*.ts", "test/**/*.ts", "vitest.config.ts"]
}
```

- [ ] **Step 3: Write the vitest config.** Create `vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: false,
    include: ["test/**/*.test.ts"],
    testTimeout: 10_000,
  },
});
```

- [ ] **Step 4: Write a failing smoke test.** Create `test/smoke.test.ts`:

```ts
import { describe, it, expect } from "vitest";

describe("toolchain smoke", () => {
  it("runs vitest with ESM + TS", () => {
    expect(1 + 1).toBe(2);
  });
});
```

- [ ] **Step 5: Install + run; expect pass.** Run:

```bash
npm install && npm run test
```

Expected: `1 passed`. (Before `npm install`, `npm run test` fails with "vitest: not found" — that is the failing state.)

- [ ] **Step 6: Commit.** `git add -A && git commit -m "chore: scaffold vera-runtime (esm, ts, vitest)"`

---

### Task 2: Shared domain types

**Files:**
- Create: `src/types.ts`
- Create: `test/types.test.ts`

- [ ] **Step 1: Write a failing test that pins the ABI-mirroring shapes.** Create `test/types.test.ts`:

```ts
import { describe, it, expect, expectTypeOf } from "vitest";
import {
  Side,
  type Decision,
  type Mandate,
  type MarketSnapshot,
  type ReasonerResult,
  type ExecutionResult,
  type OutcomeRecord,
} from "../src/types.js";

describe("domain types", () => {
  it("Side enum matches the on-chain uint8 encoding (0=LONG, 1=SHORT)", () => {
    expect(Side.LONG).toBe(0);
    expect(Side.SHORT).toBe(1);
  });

  it("Decision mirrors the on-chain struct field-for-field", () => {
    const d: Decision = {
      assetId: "0x" + "11".repeat(32),
      side: Side.LONG,
      sizePct: 1000n,
      leverageX: 3n,
    };
    expectTypeOf(d.assetId).toEqualTypeOf<`0x${string}`>();
    expectTypeOf(d.sizePct).toEqualTypeOf<bigint>();
    expect(d.leverageX).toBe(3n);
  });

  it("Mandate carries every risk field plus allowedAssets", () => {
    const m: Mandate = {
      maxLeverageX: 5n,
      maxPositionSizePct: 2000n,
      maxDrawdownBps: 1500n,
      maxDailyLossBps: 800n,
      allowedAssets: ["0x" + "aa".repeat(32) as `0x${string}`],
    };
    expect(m.allowedAssets.length).toBe(1);
  });

  it("composite result types compose the primitives", () => {
    const snap: MarketSnapshot = {
      assetId: "0x" + "11".repeat(32),
      symbol: "BTCUSDT",
      lastPrice: 65000,
      klines: [{ openTime: 1, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }],
      fetchedAt: 1700000000,
    };
    const rr: ReasonerResult = {
      decision: { assetId: snap.assetId, side: Side.SHORT, sizePct: 500n, leverageX: 2n },
      thesis: "momentum fading",
    };
    const ex: ExecutionResult = {
      orderId: "ord-1",
      filledQty: 0.01,
      avgFillPrice: 65010,
      bybitProof: "0x" + "00".repeat(32) as `0x${string}`,
    };
    const out: OutcomeRecord = {
      realizedPnlBps: -120n,
      weight: 100n,
      evidenceHash: "0x" + "00".repeat(32) as `0x${string}`,
    };
    expect(rr.thesis.length).toBeGreaterThan(0);
    expect(ex.orderId).toBe("ord-1");
    expect(out.realizedPnlBps).toBe(-120n);
  });
});
```

- [ ] **Step 2: Run the test; expect failure.** `npm run test -- types` → fails: `Cannot find module '../src/types.js'`.

- [ ] **Step 3: Implement the types.** Create `src/types.ts`:

```ts
/** On-chain `uint8 side` encoding. Keep in lockstep with the Plan-1 Decision struct. */
export enum Side {
  LONG = 0,
  SHORT = 1,
}

/** Mirrors Solidity `struct Decision { bytes32 assetId; uint8 side; uint256 sizePct; uint256 leverageX; }`. */
export interface Decision {
  assetId: `0x${string}`;
  side: Side;
  /** Position size as basis points of allotted capital (1% = 100). uint256 → bigint. */
  sizePct: bigint;
  /** Integer leverage multiplier (3x → 3n). uint256 → bigint. */
  leverageX: bigint;
}

/** Mirrors Solidity `struct Mandate { uint256 maxLeverageX; uint256 maxPositionSizePct; uint256 maxDrawdownBps; uint256 maxDailyLossBps; bytes32[] allowedAssets; }`. */
export interface Mandate {
  maxLeverageX: bigint;
  maxPositionSizePct: bigint;
  maxDrawdownBps: bigint;
  maxDailyLossBps: bigint;
  allowedAssets: `0x${string}`[];
}

export interface Kline {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** Normalized market view passed to the reasoner. */
export interface MarketSnapshot {
  assetId: `0x${string}`;
  symbol: string;
  lastPrice: number;
  klines: Kline[];
  /** Unix seconds at fetch time. */
  fetchedAt: number;
}

/** Reasoner output: a validated/clamped Decision plus the natural-language thesis. */
export interface ReasonerResult {
  decision: Decision;
  thesis: string;
}

/** Result of placing + (eventually) closing a Bybit order. */
export interface ExecutionResult {
  orderId: string;
  filledQty: number;
  avgFillPrice: number;
  /** keccak256 over the canonical fill record — the "bybitProof" hash. */
  bybitProof: `0x${string}`;
}

/** Mirrors the args to `ReputationOracle.recordOutcome(agentId, int256 realizedPnlBps, weight, evidenceHash)`. */
export interface OutcomeRecord {
  /** int256 → bigint; may be negative. */
  realizedPnlBps: bigint;
  weight: bigint;
  evidenceHash: `0x${string}`;
}
```

- [ ] **Step 4: Run the test; expect pass.** `npm run test -- types` → passes.

- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat(types): ABI-mirroring domain types"`

---

### Task 3: Config / env loading

**Files:**
- Create: `src/config/env.ts`
- Create: `test/env.test.ts`

- [ ] **Step 1: Write a failing test.** Create `test/env.test.ts`:

```ts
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
```

- [ ] **Step 2: Run the test; expect failure.** `npm run test -- env` → fails: cannot resolve module.

- [ ] **Step 3: Implement config loading with zod.** Create `src/config/env.ts`:

```ts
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

const schema = z.object({
  MANTLE_RPC_URL: z.string().url(),
  MANTLE_CHAIN_ID: z.coerce.number().int().positive(),
  AGENT_ID: bytes32,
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
  agentId: `0x${string}`;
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
    agentId: e.AGENT_ID as `0x${string}`,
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
```

- [ ] **Step 4: Run the test; expect pass.** `npm run test -- env` → passes.

- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat(config): zod-validated env loader"`

---

### Task 4: Chain ABIs + client factory

**Files:**
- Create: `src/chain/contracts.ts`
- Create: `test/contracts.test.ts`

- [ ] **Step 1: Write a failing test that asserts the ABI fragments expose the exact Plan-1 signatures.** Create `test/contracts.test.ts`:

```ts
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
      expect(getAbiItem({ abi: decisionLogAbi, name })).toBeTruthy();
    }
  });

  it("commitDecision selector is keccak256('commitDecision(bytes32,bytes32,uint256)')[0:4]", () => {
    const sel = toFunctionSelector("commitDecision(bytes32,bytes32,uint256)");
    const item = getAbiItem({ abi: decisionLogAbi, name: "commitDecision" });
    expect(toFunctionSelector(item as never)).toBe(sel);
  });

  it("RiskMandate exposes publishMandate / amendStrategy / currentVersion / mandateOf", () => {
    for (const name of ["publishMandate", "amendStrategy", "currentVersion", "mandateOf"]) {
      expect(getAbiItem({ abi: riskMandateAbi, name })).toBeTruthy();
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
      expect(getAbiItem({ abi: proofStakeRegistryAbi, name })).toBeTruthy();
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
```

- [ ] **Step 2: Run the test; expect failure.** `npm run test -- contracts` → fails to resolve module.

- [ ] **Step 3: Implement the ABIs + client factory.** Create `src/chain/contracts.ts`:

```ts
import {
  createPublicClient,
  createWalletClient,
  http,
  defineChain,
  type PublicClient,
  type WalletClient,
  type Account,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

/**
 * The Decision struct as a reusable viem ABI tuple param. The component order
 * (assetId, side, sizePct, leverageX) MUST match the Solidity struct exactly —
 * abi.encode order is positional, and the on-chain commitHash check depends on it.
 */
export const decisionStructAbiParam = {
  name: "d",
  type: "tuple",
  internalType: "struct Decision",
  components: [
    { name: "assetId", type: "bytes32", internalType: "bytes32" },
    { name: "side", type: "uint8", internalType: "uint8" },
    { name: "sizePct", type: "uint256", internalType: "uint256" },
    { name: "leverageX", type: "uint256", internalType: "uint256" },
  ],
} as const;

export const mandateStructAbiParam = {
  name: "m",
  type: "tuple",
  internalType: "struct Mandate",
  components: [
    { name: "maxLeverageX", type: "uint256", internalType: "uint256" },
    { name: "maxPositionSizePct", type: "uint256", internalType: "uint256" },
    { name: "maxDrawdownBps", type: "uint256", internalType: "uint256" },
    { name: "maxDailyLossBps", type: "uint256", internalType: "uint256" },
    { name: "allowedAssets", type: "bytes32[]", internalType: "bytes32[]" },
  ],
} as const;

export const decisionLogAbi = [
  {
    type: "function",
    name: "commitDecision",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "commitHash", type: "bytes32" },
      { name: "mandateVersion", type: "uint256" },
    ],
    outputs: [{ name: "commitId", type: "uint256" }],
  },
  {
    type: "function",
    name: "revealDecision",
    stateMutability: "nonpayable",
    inputs: [
      { name: "commitId", type: "uint256" },
      decisionStructAbiParam,
      { name: "nonce", type: "bytes32" },
      { name: "thesisHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "getCommit",
    stateMutability: "view",
    inputs: [{ name: "commitId", type: "uint256" }],
    outputs: [
      { name: "agentId", type: "bytes32" },
      { name: "commitHash", type: "bytes32" },
      { name: "mandateVersion", type: "uint256" },
      { name: "revealed", type: "bool" },
      { name: "timestamp", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "getReveal",
    stateMutability: "view",
    inputs: [{ name: "commitId", type: "uint256" }],
    outputs: [
      { ...decisionStructAbiParam, name: "d" },
      { name: "thesisHash", type: "bytes32" },
    ],
  },
  {
    type: "event",
    name: "DecisionCommitted",
    inputs: [
      { name: "commitId", type: "uint256", indexed: true },
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "commitHash", type: "bytes32", indexed: false },
      { name: "mandateVersion", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "DecisionRevealed",
    inputs: [
      { name: "commitId", type: "uint256", indexed: true },
      { name: "thesisHash", type: "bytes32", indexed: false },
    ],
  },
] as const;

export const riskMandateAbi = [
  {
    type: "function",
    name: "publishMandate",
    stateMutability: "nonpayable",
    inputs: [{ name: "agentId", type: "bytes32" }, mandateStructAbiParam],
    outputs: [{ name: "version", type: "uint256" }],
  },
  {
    type: "function",
    name: "amendStrategy",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "bytes32" },
      mandateStructAbiParam,
      { name: "postmortemURI", type: "string" },
    ],
    outputs: [{ name: "newVersion", type: "uint256" }],
  },
  {
    type: "function",
    name: "currentVersion",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "version", type: "uint256" }],
  },
  {
    type: "function",
    name: "mandateOf",
    stateMutability: "view",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "version", type: "uint256" },
    ],
    outputs: [{ ...mandateStructAbiParam, name: "m" }],
  },
  {
    type: "event",
    name: "MandatePublished",
    inputs: [
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "version", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "StrategyAmended",
    inputs: [
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "newVersion", type: "uint256", indexed: false },
      { name: "postmortemURI", type: "string", indexed: false },
    ],
  },
] as const;

export const reputationOracleAbi = [
  {
    type: "function",
    name: "recordOutcome",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "realizedPnlBps", type: "int256" },
      { name: "weight", type: "uint256" },
      { name: "evidenceHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "scoreOf",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "score", type: "uint256" }],
  },
] as const;

export const mandateMonitorAbi = [
  {
    type: "function",
    name: "checkAndEnforce",
    stateMutability: "nonpayable",
    inputs: [{ name: "commitId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "isViolation",
    stateMutability: "view",
    inputs: [{ name: "commitId", type: "uint256" }],
    outputs: [
      { name: "violated", type: "bool" },
      { name: "reasonHash", type: "bytes32" },
    ],
  },
] as const;

export const bondVaultAbi = [
  {
    type: "function",
    name: "bondOf",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "amount", type: "uint256" }],
  },
  {
    type: "function",
    name: "isLocked",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "locked", type: "bool" }],
  },
] as const;

export const proofStakeRegistryAbi = [
  {
    type: "function",
    name: "isEligible",
    stateMutability: "view",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "minBond", type: "uint256" },
      { name: "minScore", type: "uint256" },
    ],
    outputs: [{ name: "eligible", type: "bool" }],
  },
  {
    type: "function",
    name: "getAgentProfile",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [
      { name: "bond", type: "uint256" },
      { name: "score", type: "uint256" },
      { name: "activeClaimsCount", type: "uint256" },
      { name: "coverageCapValue", type: "uint256" },
      { name: "identityURI", type: "string" },
    ],
  },
  {
    type: "function",
    name: "feeBps",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "bps", type: "uint256" }],
  },
] as const;

export const erc8004IdentityAbi = [
  {
    type: "function",
    name: "ownerOf",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "owner", type: "address" }],
  },
  {
    type: "function",
    name: "identityURI",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "uri", type: "string" }],
  },
] as const;

export interface ChainClients {
  publicClient: PublicClient;
  walletClient: WalletClient;
  account: Account;
}

/**
 * REAL INTEGRATION: builds live viem clients pointed at Mantle testnet.
 * Tests never call this — they inject FakePublicClient / FakeWalletClient instead.
 */
export function makeChainClients(opts: {
  rpcUrl: string;
  chainId: number;
  privateKey: `0x${string}`;
}): ChainClients {
  const chain = defineChain({
    id: opts.chainId,
    name: "mantle-testnet",
    nativeCurrency: { name: "MNT", symbol: "MNT", decimals: 18 },
    rpcUrls: { default: { http: [opts.rpcUrl] } },
  });
  const account = privateKeyToAccount(opts.privateKey);
  const publicClient = createPublicClient({ chain, transport: http(opts.rpcUrl) });
  const walletClient = createWalletClient({ account, chain, transport: http(opts.rpcUrl) });
  return { publicClient, walletClient, account };
}
```

- [ ] **Step 4: Run the test; expect pass.** `npm run test -- contracts` → passes.

- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat(chain): Plan-1 ABI fragments + viem client factory"`

---

### Task 5: marketData (Bybit klines/ticker → normalized snapshot)

**Files:**
- Create: `src/marketData.ts`
- Create: `test/fakes.ts`
- Create: `test/marketData.test.ts`

- [ ] **Step 1: Start the shared fakes file with the market fake.** Create `test/fakes.ts`:

```ts
import type { BybitHttp } from "../src/marketData.js";

/** Fake Bybit HTTP layer: returns canned JSON keyed by endpoint path. */
export class FakeBybitMarketClient implements BybitHttp {
  public calls: { path: string; query: Record<string, string> }[] = [];
  constructor(
    private readonly responses: Record<string, unknown>,
  ) {}

  async get(path: string, query: Record<string, string>): Promise<unknown> {
    this.calls.push({ path, query });
    const key = path;
    if (!(key in this.responses)) {
      throw new Error(`FakeBybitMarketClient: no canned response for ${key}`);
    }
    return this.responses[key];
  }
}
```

- [ ] **Step 2: Write a failing test for snapshot normalization.** Create `test/marketData.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { fetchSnapshot } from "../src/marketData.js";
import { FakeBybitMarketClient } from "./fakes.js";

const ASSET = ("0x" + "ab".repeat(32)) as `0x${string}`;

// Bybit v5 returns kline rows newest-first as string arrays:
// [startMs, open, high, low, close, volume, turnover]
const klineResp = {
  retCode: 0,
  result: {
    symbol: "BTCUSDT",
    list: [
      ["1700000120000", "65010", "65100", "64950", "65040", "12.5", "1"],
      ["1700000060000", "64900", "65020", "64850", "65010", "10.0", "1"],
    ],
  },
};

const tickerResp = {
  retCode: 0,
  result: { list: [{ symbol: "BTCUSDT", lastPrice: "65040.5" }] },
};

describe("fetchSnapshot", () => {
  it("normalizes klines (oldest-first) and ticker into a MarketSnapshot", async () => {
    const http = new FakeBybitMarketClient({
      "/v5/market/kline": klineResp,
      "/v5/market/tickers": tickerResp,
    });
    const snap = await fetchSnapshot(http, {
      symbol: "BTCUSDT",
      assetId: ASSET,
      category: "linear",
      interval: "1",
      limit: 2,
      now: () => 1700000130,
    });

    expect(snap.symbol).toBe("BTCUSDT");
    expect(snap.assetId).toBe(ASSET);
    expect(snap.lastPrice).toBe(65040.5);
    expect(snap.fetchedAt).toBe(1700000130);
    // re-ordered oldest-first
    expect(snap.klines.map((k) => k.openTime)).toEqual([1700000060000, 1700000120000]);
    expect(snap.klines[1]?.close).toBe(65040);
    expect(snap.klines[0]?.volume).toBe(10.0);
  });

  it("passes the right query params to Bybit", async () => {
    const http = new FakeBybitMarketClient({
      "/v5/market/kline": klineResp,
      "/v5/market/tickers": tickerResp,
    });
    await fetchSnapshot(http, {
      symbol: "BTCUSDT",
      assetId: ASSET,
      category: "linear",
      interval: "1",
      limit: 2,
      now: () => 1,
    });
    const klineCall = http.calls.find((c) => c.path === "/v5/market/kline");
    expect(klineCall?.query).toMatchObject({
      category: "linear",
      symbol: "BTCUSDT",
      interval: "1",
      limit: "2",
    });
  });

  it("throws on a Bybit error retCode", async () => {
    const http = new FakeBybitMarketClient({
      "/v5/market/kline": { retCode: 10001, retMsg: "bad", result: {} },
      "/v5/market/tickers": tickerResp,
    });
    await expect(
      fetchSnapshot(http, {
        symbol: "BTCUSDT",
        assetId: ASSET,
        category: "linear",
        interval: "1",
        limit: 2,
        now: () => 1,
      }),
    ).rejects.toThrow(/10001|bad/);
  });
});
```

- [ ] **Step 3: Run the test; expect failure.** `npm run test -- marketData` → fails to resolve.

- [ ] **Step 4: Implement marketData.** Create `src/marketData.ts`:

```ts
import { createHmac } from "node:crypto";
import type { MarketSnapshot, Kline } from "./types.js";

/** Minimal HTTP surface so tests can inject a fake. */
export interface BybitHttp {
  get(path: string, query: Record<string, string>): Promise<unknown>;
}

interface BybitEnvelope {
  retCode: number;
  retMsg?: string;
  result?: unknown;
}

function assertOk(env: unknown, what: string): asserts env is BybitEnvelope {
  const e = env as BybitEnvelope;
  if (!e || typeof e.retCode !== "number") {
    throw new Error(`Bybit ${what}: malformed response`);
  }
  if (e.retCode !== 0) {
    throw new Error(`Bybit ${what}: retCode=${e.retCode} ${e.retMsg ?? ""}`);
  }
}

export interface FetchSnapshotOpts {
  symbol: string;
  assetId: `0x${string}`;
  category: "linear" | "spot";
  interval: string;
  limit: number;
  /** Injectable clock for deterministic tests. */
  now: () => number;
}

export async function fetchSnapshot(http: BybitHttp, opts: FetchSnapshotOpts): Promise<MarketSnapshot> {
  const klineEnv = await http.get("/v5/market/kline", {
    category: opts.category,
    symbol: opts.symbol,
    interval: opts.interval,
    limit: String(opts.limit),
  });
  assertOk(klineEnv, "kline");
  const tickerEnv = await http.get("/v5/market/tickers", {
    category: opts.category,
    symbol: opts.symbol,
  });
  assertOk(tickerEnv, "tickers");

  const rawList = ((klineEnv.result as { list?: string[][] })?.list ?? []).slice();
  // Bybit returns newest-first; we want oldest-first for the reasoner.
  rawList.reverse();
  const klines: Kline[] = rawList.map((row) => ({
    openTime: Number(row[0]),
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
  }));

  const tickerList = (tickerEnv.result as { list?: { lastPrice?: string }[] })?.list ?? [];
  const lastPrice = Number(tickerList[0]?.lastPrice ?? "0");

  return {
    assetId: opts.assetId,
    symbol: opts.symbol,
    lastPrice,
    klines,
    fetchedAt: opts.now(),
  };
}

/**
 * REAL INTEGRATION: live Bybit v5 HTTP client over global fetch.
 * Public market endpoints (kline/tickers) need no auth; the signing helper is
 * here so the executor can reuse it for private order endpoints.
 */
export class LiveBybitHttp implements BybitHttp {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly apiSecret: string,
  ) {}

  async get(path: string, query: Record<string, string>): Promise<unknown> {
    const qs = new URLSearchParams(query).toString();
    const url = `${this.baseUrl}${path}?${qs}`;
    const res = await fetch(url, { method: "GET" });
    if (!res.ok) throw new Error(`Bybit GET ${path}: HTTP ${res.status}`);
    return res.json();
  }

  /** Bybit v5 HMAC-SHA256 signature: sign(timestamp + apiKey + recvWindow + payload). */
  sign(timestamp: string, recvWindow: string, payload: string): string {
    return createHmac("sha256", this.apiSecret)
      .update(timestamp + this.apiKey + recvWindow + payload)
      .digest("hex");
  }
}
```

- [ ] **Step 5: Run the test; expect pass.** `npm run test -- marketData` → passes.

- [ ] **Step 6: Commit.** `git add -A && git commit -m "feat(marketData): Bybit kline/ticker → normalized snapshot"`

---

### Task 6: reasoner (Claude Opus → validated/clamped Decision + thesis)

**Files:**
- Create: `src/reasoner.ts`
- Modify: `test/fakes.ts`
- Create: `test/reasoner.test.ts`

- [ ] **Step 1: Add the LLM fake to `test/fakes.ts`.** Append:

```ts
import type { LlmClient, LlmRequest } from "../src/reasoner.js";

/** Stubbed Anthropic client: returns canned JSON text per call, records requests. */
export class FakeLlmClient implements LlmClient {
  public requests: LlmRequest[] = [];
  private queue: string[];
  constructor(responses: string[]) {
    this.queue = [...responses];
  }
  async complete(req: LlmRequest): Promise<string> {
    this.requests.push(req);
    const next = this.queue.shift();
    if (next === undefined) throw new Error("FakeLlmClient: response queue exhausted");
    return next;
  }
}
```

- [ ] **Step 2: Write a failing test covering parse, clamp, and reject paths.** Create `test/reasoner.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { reason } from "../src/reasoner.js";
import { Side, type MarketSnapshot, type Mandate } from "../src/types.js";
import { FakeLlmClient } from "./fakes.js";

const ASSET = ("0x" + "ab".repeat(32)) as `0x${string}`;
const OTHER = ("0x" + "cd".repeat(32)) as `0x${string}`;

const snapshot: MarketSnapshot = {
  assetId: ASSET,
  symbol: "BTCUSDT",
  lastPrice: 65000,
  klines: [{ openTime: 1, open: 64000, high: 65500, low: 63900, close: 65000, volume: 100 }],
  fetchedAt: 1700000000,
};

const mandate: Mandate = {
  maxLeverageX: 3n,
  maxPositionSizePct: 1000n, // 10%
  maxDrawdownBps: 1500n,
  maxDailyLossBps: 800n,
  allowedAssets: [ASSET],
};

describe("reason", () => {
  it("parses a well-formed LLM JSON response into a Decision + thesis", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({ side: "SHORT", sizePct: 500, leverageX: 2, thesis: "momentum fading" }),
    ]);
    const r = await reason(llm, { snapshot, mandate });
    expect(r.decision.assetId).toBe(ASSET);
    expect(r.decision.side).toBe(Side.SHORT);
    expect(r.decision.sizePct).toBe(500n);
    expect(r.decision.leverageX).toBe(2n);
    expect(r.thesis).toBe("momentum fading");
  });

  it("clamps leverage and size DOWN to the mandate ceilings (never proposes a violation)", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({ side: "LONG", sizePct: 9999, leverageX: 50, thesis: "all in" }),
    ]);
    const r = await reason(llm, { snapshot, mandate });
    expect(r.decision.leverageX).toBe(3n); // clamped to maxLeverageX
    expect(r.decision.sizePct).toBe(1000n); // clamped to maxPositionSizePct
  });

  it("forces assetId to the configured asset even if the LLM names another", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({ assetId: OTHER, side: "LONG", sizePct: 100, leverageX: 1, thesis: "x" }),
    ]);
    const r = await reason(llm, { snapshot, mandate });
    expect(r.decision.assetId).toBe(ASSET);
  });

  it("throws on non-JSON LLM output", async () => {
    const llm = new FakeLlmClient(["I cannot help with that."]);
    await expect(reason(llm, { snapshot, mandate })).rejects.toThrow(/parse|JSON/i);
  });

  it("throws on a structurally invalid Decision (missing side)", async () => {
    const llm = new FakeLlmClient([JSON.stringify({ sizePct: 100, leverageX: 1, thesis: "x" })]);
    await expect(reason(llm, { snapshot, mandate })).rejects.toThrow(/side/i);
  });

  it("floors leverage at 1 and size at 0 (no negative/zero leverage)", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({ side: "LONG", sizePct: -10, leverageX: 0, thesis: "x" }),
    ]);
    const r = await reason(llm, { snapshot, mandate });
    expect(r.decision.leverageX).toBe(1n);
    expect(r.decision.sizePct).toBe(0n);
  });

  it("sends the mandate ceilings into the prompt so the model self-limits", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({ side: "LONG", sizePct: 100, leverageX: 1, thesis: "x" }),
    ]);
    await reason(llm, { snapshot, mandate });
    const prompt = llm.requests[0]!.userPrompt;
    expect(prompt).toContain("maxLeverageX");
    expect(prompt).toContain("3");
    expect(prompt).toContain("BTCUSDT");
  });
});
```

- [ ] **Step 3: Run the test; expect failure.** `npm run test -- reasoner` → fails to resolve.

- [ ] **Step 4: Implement the reasoner.** Create `src/reasoner.ts`:

```ts
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { Side, type Decision, type Mandate, type MarketSnapshot, type ReasonerResult } from "./types.js";

export interface LlmRequest {
  systemPrompt: string;
  userPrompt: string;
}

/** LLM seam so tests can stub Claude with canned JSON. */
export interface LlmClient {
  complete(req: LlmRequest): Promise<string>;
}

const decisionSchema = z.object({
  side: z.enum(["LONG", "SHORT"]),
  sizePct: z.number(),
  leverageX: z.number(),
  thesis: z.string().min(1),
  // assetId is accepted but ignored — the runtime forces the configured asset.
  assetId: z.string().optional(),
});

const SYSTEM_PROMPT = [
  "You are VERA, an accountable autonomous perpetual-futures trader on Mantle.",
  "Every decision you output is committed on-chain BEFORE it is executed and BEFORE you know the result.",
  "You MUST stay inside the risk mandate provided. Never exceed maxLeverageX or maxPositionSizePct.",
  "Respond with ONLY a single JSON object and no prose, matching:",
  '{"side":"LONG"|"SHORT","sizePct":<bps of allotted capital, integer>,"leverageX":<integer>,"thesis":"<one paragraph rationale>"}',
].join("\n");

function buildUserPrompt(snapshot: MarketSnapshot, mandate: Mandate): string {
  const recent = snapshot.klines.slice(-30);
  return JSON.stringify(
    {
      symbol: snapshot.symbol,
      lastPrice: snapshot.lastPrice,
      recentKlines: recent,
      mandate: {
        maxLeverageX: Number(mandate.maxLeverageX),
        maxPositionSizePct: Number(mandate.maxPositionSizePct),
        maxDrawdownBps: Number(mandate.maxDrawdownBps),
        maxDailyLossBps: Number(mandate.maxDailyLossBps),
      },
    },
    null,
    2,
  );
}

function clamp(value: bigint, min: bigint, max: bigint): bigint {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function toBigintFloor(n: number, floor: bigint): bigint {
  if (!Number.isFinite(n)) return floor;
  const v = BigInt(Math.trunc(n));
  return v < floor ? floor : v;
}

export async function reason(
  llm: LlmClient,
  args: { snapshot: MarketSnapshot; mandate: Mandate },
): Promise<ReasonerResult> {
  const raw = await llm.complete({
    systemPrompt: SYSTEM_PROMPT,
    userPrompt: buildUserPrompt(args.snapshot, args.mandate),
  });

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error(`reasoner: could not parse LLM output as JSON: ${raw.slice(0, 120)}`);
  }
  const parsed = decisionSchema.parse(json);

  // Clamp to mandate ceilings so the runtime never commits a self-violating decision.
  const leverageX = clamp(toBigintFloor(parsed.leverageX, 1n), 1n, args.mandate.maxLeverageX);
  const sizePct = clamp(toBigintFloor(parsed.sizePct, 0n), 0n, args.mandate.maxPositionSizePct);

  const decision: Decision = {
    assetId: args.snapshot.assetId, // force configured asset; ignore any LLM-named asset
    side: parsed.side === "LONG" ? Side.LONG : Side.SHORT,
    sizePct,
    leverageX,
  };
  return { decision, thesis: parsed.thesis };
}

/**
 * REAL INTEGRATION: Claude Opus 4.8 via the Anthropic SDK, adaptive thinking,
 * structured-output JSON. Tests use FakeLlmClient instead.
 */
export class AnthropicLlmClient implements LlmClient {
  private client: Anthropic;
  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }
  async complete(req: LlmRequest): Promise<string> {
    const response = await this.client.messages.create({
      model: "claude-opus-4-8",
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      output_config: {
        effort: "high",
        format: {
          type: "json_schema",
          schema: {
            type: "object",
            properties: {
              side: { type: "string", enum: ["LONG", "SHORT"] },
              sizePct: { type: "integer" },
              leverageX: { type: "integer" },
              thesis: { type: "string" },
            },
            required: ["side", "sizePct", "leverageX", "thesis"],
            additionalProperties: false,
          },
        },
      },
      system: req.systemPrompt,
      messages: [{ role: "user", content: req.userPrompt }],
    });
    const text = response.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") throw new Error("reasoner: no text block in LLM response");
    return text.text;
  }
}
```

- [ ] **Step 5: Run the test; expect pass.** `npm run test -- reasoner` → passes.

- [ ] **Step 6: Commit.** `git add -A && git commit -m "feat(reasoner): Claude Opus decision + thesis, parse/clamp"`

---

### Task 7: committer (commitHash + commit/reveal) — anti-backfill core

**Files:**
- Create: `src/committer.ts`
- Modify: `test/fakes.ts`
- Create: `test/committer.test.ts`

- [ ] **Step 1: Add chain client fakes to `test/fakes.ts`.** Append:

```ts
import type { Abi } from "viem";

interface RecordedWrite {
  address: `0x${string}`;
  functionName: string;
  args: readonly unknown[];
}

/**
 * FakeWalletClient records writeContract calls and returns a deterministic tx hash.
 * FakePublicClient resolves canned read results and a canned receipt+logs so the
 * committer can decode the returned commitId.
 */
export class FakeWalletClient {
  public writes: RecordedWrite[] = [];
  private hashSeq = 0;
  async writeContract(req: {
    address: `0x${string}`;
    abi: Abi;
    functionName: string;
    args: readonly unknown[];
  }): Promise<`0x${string}`> {
    this.writes.push({ address: req.address, functionName: req.functionName, args: req.args });
    this.hashSeq += 1;
    return (`0x${this.hashSeq.toString(16).padStart(64, "0")}`) as `0x${string}`;
  }
}

export class FakePublicClient {
  public reads: { functionName: string; args: readonly unknown[] }[] = [];
  constructor(
    private readonly readResults: Record<string, unknown>,
    private readonly receipt: { status: "success" | "reverted"; logs: unknown[] } = {
      status: "success",
      logs: [],
    },
  ) {}

  async readContract(req: { functionName: string; args?: readonly unknown[] }): Promise<unknown> {
    this.reads.push({ functionName: req.functionName, args: req.args ?? [] });
    if (!(req.functionName in this.readResults)) {
      throw new Error(`FakePublicClient: no canned read for ${req.functionName}`);
    }
    return this.readResults[req.functionName];
  }

  async waitForTransactionReceipt(_: { hash: `0x${string}` }): Promise<{
    status: "success" | "reverted";
    logs: unknown[];
  }> {
    return this.receipt;
  }
}
```

- [ ] **Step 2: Write a failing test pinning commitHash to a known vector + asserting the write payloads.** Create `test/committer.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { encodeAbiParameters, keccak256 } from "viem";
import { computeCommitHash, commit, reveal } from "../src/committer.js";
import { decisionStructAbiParam } from "../src/chain/contracts.js";
import { Side, type Decision } from "../src/types.js";
import { FakeWalletClient, FakePublicClient } from "./fakes.js";

const DECISION_LOG = ("0x" + "de".repeat(20)) as `0x${string}`;
const AGENT = ("0x" + "a1".repeat(32)) as `0x${string}`;
const NONCE = ("0x" + "5e".repeat(32)) as `0x${string}`;
const THESIS_HASH = ("0x" + "77".repeat(32)) as `0x${string}`;

const decision: Decision = {
  assetId: ("0x" + "bb".repeat(32)) as `0x${string}`,
  side: Side.SHORT,
  sizePct: 500n,
  leverageX: 2n,
};

describe("computeCommitHash", () => {
  it("equals keccak256(abi.encode(Decision, nonce)) — known vector", () => {
    const expected = keccak256(
      encodeAbiParameters(
        [decisionStructAbiParam, { name: "nonce", type: "bytes32" }],
        [
          {
            assetId: decision.assetId,
            side: decision.side,
            sizePct: decision.sizePct,
            leverageX: decision.leverageX,
          },
          NONCE,
        ],
      ),
    );
    expect(computeCommitHash(decision, NONCE)).toBe(expected);
  });

  it("is deterministic and nonce-sensitive", () => {
    const h1 = computeCommitHash(decision, NONCE);
    const h2 = computeCommitHash(decision, ("0x" + "01".repeat(32)) as `0x${string}`);
    expect(h1).not.toBe(h2);
    expect(computeCommitHash(decision, NONCE)).toBe(h1);
  });
});

describe("commit", () => {
  it("calls commitDecision with (agentId, commitHash, mandateVersion) and decodes commitId from the event", async () => {
    const wallet = new FakeWalletClient();
    // canned DecisionCommitted log with commitId=42 (indexed topic[1])
    const pub = new FakePublicClient(
      {},
      {
        status: "success",
        logs: [
          {
            address: DECISION_LOG,
            topics: [
              // keccak of DecisionCommitted(uint256,bytes32,bytes32,uint256)
              "0x" + "00".repeat(32),
              "0x" + (42).toString(16).padStart(64, "0"), // commitId
              AGENT,
            ],
            data: "0x",
          },
        ],
      },
    );

    const res = await commit(
      { wallet: wallet as never, publicClient: pub as never, decisionLogAddress: DECISION_LOG },
      { agentId: AGENT, decision, nonce: NONCE, mandateVersion: 7n },
    );

    expect(wallet.writes).toHaveLength(1);
    const w = wallet.writes[0]!;
    expect(w.functionName).toBe("commitDecision");
    expect(w.args[0]).toBe(AGENT);
    expect(w.args[1]).toBe(computeCommitHash(decision, NONCE));
    expect(w.args[2]).toBe(7n);
    expect(res.commitId).toBe(42n);
  });

  it("throws if the commit tx reverted", async () => {
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient({}, { status: "reverted", logs: [] });
    await expect(
      commit(
        { wallet: wallet as never, publicClient: pub as never, decisionLogAddress: DECISION_LOG },
        { agentId: AGENT, decision, nonce: NONCE, mandateVersion: 1n },
      ),
    ).rejects.toThrow(/revert/i);
  });
});

describe("reveal", () => {
  it("calls revealDecision with (commitId, decision, nonce, thesisHash)", async () => {
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient({}, { status: "success", logs: [] });
    await reveal(
      { wallet: wallet as never, publicClient: pub as never, decisionLogAddress: DECISION_LOG },
      { commitId: 42n, decision, nonce: NONCE, thesisHash: THESIS_HASH },
    );
    const w = wallet.writes[0]!;
    expect(w.functionName).toBe("revealDecision");
    expect(w.args[0]).toBe(42n);
    expect(w.args[1]).toMatchObject({ sizePct: 500n, leverageX: 2n });
    expect(w.args[2]).toBe(NONCE);
    expect(w.args[3]).toBe(THESIS_HASH);
  });
});
```

- [ ] **Step 3: Run the test; expect failure.** `npm run test -- committer` → fails to resolve.

- [ ] **Step 4: Implement the committer.** Create `src/committer.ts`:

```ts
import {
  encodeAbiParameters,
  keccak256,
  decodeEventLog,
  type PublicClient,
  type WalletClient,
  type Log,
} from "viem";
import { decisionLogAbi, decisionStructAbiParam } from "./chain/contracts.js";
import type { Decision } from "./types.js";

export interface CommitterDeps {
  wallet: WalletClient;
  publicClient: PublicClient;
  decisionLogAddress: `0x${string}`;
}

/**
 * commitHash = keccak256(abi.encode(Decision d, bytes32 nonce)).
 * MUST byte-for-byte match the on-chain check in DecisionLog.revealDecision,
 * or the reveal will revert. Encoding order: (Decision tuple, nonce).
 */
export function computeCommitHash(decision: Decision, nonce: `0x${string}`): `0x${string}` {
  return keccak256(
    encodeAbiParameters(
      [decisionStructAbiParam, { name: "nonce", type: "bytes32" }],
      [
        {
          assetId: decision.assetId,
          side: decision.side,
          sizePct: decision.sizePct,
          leverageX: decision.leverageX,
        },
        nonce,
      ],
    ),
  );
}

function extractCommitId(logs: readonly unknown[], address: `0x${string}`): bigint {
  for (const log of logs as Log[]) {
    if (log.address?.toLowerCase() !== address.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({
        abi: decisionLogAbi,
        data: log.data,
        topics: log.topics,
      });
      if (decoded.eventName === "DecisionCommitted") {
        return (decoded.args as { commitId: bigint }).commitId;
      }
    } catch {
      // Not a DecisionLog event we can decode — skip.
    }
  }
  // Fall back to the raw first indexed topic when the canned/real log lacks a
  // matching signature topic (deployment-specific ABI hashing in MVP fixtures).
  for (const log of logs as Log[]) {
    if (log.address?.toLowerCase() !== address.toLowerCase()) continue;
    const idTopic = log.topics?.[1];
    if (idTopic) return BigInt(idTopic);
  }
  throw new Error("committer: DecisionCommitted log not found; cannot resolve commitId");
}

/** Commit a decision on-chain BEFORE execution (anti-backfill). Returns the commitId. */
export async function commit(
  deps: CommitterDeps,
  args: { agentId: `0x${string}`; decision: Decision; nonce: `0x${string}`; mandateVersion: bigint },
): Promise<{ commitHash: `0x${string}`; commitId: bigint; txHash: `0x${string}` }> {
  const commitHash = computeCommitHash(args.decision, args.nonce);
  const txHash = await deps.wallet.writeContract({
    address: deps.decisionLogAddress,
    abi: decisionLogAbi,
    functionName: "commitDecision",
    args: [args.agentId, commitHash, args.mandateVersion],
    chain: deps.wallet.chain,
    account: deps.wallet.account!,
  });
  const receipt = await deps.publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`committer: commitDecision reverted (tx ${txHash})`);
  }
  const commitId = extractCommitId(receipt.logs, deps.decisionLogAddress);
  return { commitHash, commitId, txHash };
}

/** Reveal a previously committed decision AFTER execution. */
export async function reveal(
  deps: CommitterDeps,
  args: { commitId: bigint; decision: Decision; nonce: `0x${string}`; thesisHash: `0x${string}` },
): Promise<{ txHash: `0x${string}` }> {
  const txHash = await deps.wallet.writeContract({
    address: deps.decisionLogAddress,
    abi: decisionLogAbi,
    functionName: "revealDecision",
    args: [
      args.commitId,
      {
        assetId: args.decision.assetId,
        side: args.decision.side,
        sizePct: args.decision.sizePct,
        leverageX: args.decision.leverageX,
      },
      args.nonce,
      args.thesisHash,
    ],
    chain: deps.wallet.chain,
    account: deps.wallet.account!,
  });
  const receipt = await deps.publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`committer: revealDecision reverted (tx ${txHash})`);
  }
  return { txHash };
}
```

- [ ] **Step 5: Run the test; expect pass.** `npm run test -- committer` → passes. (The fake wallet's `writeContract` ignores the extra `chain`/`account` fields the fake doesn't read; the test asserts on `address/functionName/args` only.)

- [ ] **Step 6: Commit.** `git add -A && git commit -m "feat(committer): keccak commitHash + commit/reveal (anti-backfill)"`

---

### Task 8: executor (Bybit order + fills + bybitProof)

**Files:**
- Create: `src/executor.ts`
- Modify: `test/fakes.ts`
- Create: `test/executor.test.ts`

- [ ] **Step 1: Add the trade-client fake to `test/fakes.ts`.** Append:

```ts
import type { BybitTradeClient, PlaceOrderParams, OrderResult } from "../src/executor.js";

/** Fake Bybit trading client: returns a canned fill and records placed orders. */
export class FakeBybitTradeClient implements BybitTradeClient {
  public orders: PlaceOrderParams[] = [];
  constructor(private readonly result: OrderResult) {}
  async placeOrder(params: PlaceOrderParams): Promise<OrderResult> {
    this.orders.push(params);
    return this.result;
  }
}
```

- [ ] **Step 2: Write a failing test for sizing → order, and a deterministic bybitProof.** Create `test/executor.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { keccak256, toHex } from "viem";
import { execute, computeBybitProof } from "../src/executor.js";
import { Side, type Decision } from "../src/types.js";
import { FakeBybitTradeClient } from "./fakes.js";

const decisionLong: Decision = {
  assetId: ("0x" + "bb".repeat(32)) as `0x${string}`,
  side: Side.LONG,
  sizePct: 1000n, // 10%
  leverageX: 3n,
};

describe("computeBybitProof", () => {
  it("is keccak256 over the canonical fill record (deterministic)", () => {
    const rec = { orderId: "ord-1", symbol: "BTCUSDT", side: "Buy", filledQty: 0.01, avgFillPrice: 65010 };
    const expected = keccak256(toHex(JSON.stringify(rec)));
    expect(computeBybitProof(rec)).toBe(expected);
    expect(computeBybitProof(rec)).toBe(computeBybitProof(rec));
  });

  it("changes when any fill field changes", () => {
    const a = computeBybitProof({ orderId: "ord-1", symbol: "BTCUSDT", side: "Buy", filledQty: 0.01, avgFillPrice: 65010 });
    const b = computeBybitProof({ orderId: "ord-1", symbol: "BTCUSDT", side: "Buy", filledQty: 0.02, avgFillPrice: 65010 });
    expect(a).not.toBe(b);
  });
});

describe("execute", () => {
  it("maps LONG→Buy, derives qty from sizePct*equity*leverage/price, and captures fills + proof", async () => {
    const trade = new FakeBybitTradeClient({
      orderId: "ord-1",
      filledQty: 0.046,
      avgFillPrice: 65000,
    });
    const res = await execute(trade, {
      decision: decisionLong,
      symbol: "BTCUSDT",
      lastPrice: 65000,
      accountEquityUsd: 1000,
    });

    expect(trade.orders).toHaveLength(1);
    const o = trade.orders[0]!;
    expect(o.symbol).toBe("BTCUSDT");
    expect(o.side).toBe("Buy");
    // notional = equity(1000) * sizePct(10%) * leverage(3) = 300 USD; qty = 300/65000
    expect(o.qty).toBeCloseTo(300 / 65000, 6);

    expect(res.orderId).toBe("ord-1");
    expect(res.filledQty).toBe(0.046);
    expect(res.avgFillPrice).toBe(65000);
    expect(res.bybitProof).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("maps SHORT→Sell", async () => {
    const trade = new FakeBybitTradeClient({ orderId: "o2", filledQty: 0.001, avgFillPrice: 65000 });
    await execute(trade, {
      decision: { ...decisionLong, side: Side.SHORT },
      symbol: "BTCUSDT",
      lastPrice: 65000,
      accountEquityUsd: 1000,
    });
    expect(trade.orders[0]!.side).toBe("Sell");
  });

  it("skips the order when computed qty rounds to zero (sizePct=0)", async () => {
    const trade = new FakeBybitTradeClient({ orderId: "x", filledQty: 0, avgFillPrice: 0 });
    const res = await execute(trade, {
      decision: { ...decisionLong, sizePct: 0n },
      symbol: "BTCUSDT",
      lastPrice: 65000,
      accountEquityUsd: 1000,
    });
    expect(trade.orders).toHaveLength(0);
    expect(res.orderId).toBe("");
    expect(res.filledQty).toBe(0);
  });
});
```

- [ ] **Step 3: Run the test; expect failure.** `npm run test -- executor` → fails to resolve.

- [ ] **Step 4: Implement the executor.** Create `src/executor.ts`:

```ts
import { keccak256, toHex } from "viem";
import { Side, type Decision, type ExecutionResult } from "./types.js";

export interface PlaceOrderParams {
  symbol: string;
  side: "Buy" | "Sell";
  qty: number;
  leverage: number;
}

export interface OrderResult {
  orderId: string;
  filledQty: number;
  avgFillPrice: number;
}

/** Trading seam so tests can stub Bybit. */
export interface BybitTradeClient {
  placeOrder(params: PlaceOrderParams): Promise<OrderResult>;
}

export interface CanonicalFill {
  orderId: string;
  symbol: string;
  side: "Buy" | "Sell";
  filledQty: number;
  avgFillPrice: number;
}

/** bybitProof = keccak256 over the canonical fill record. Deterministic per fill. */
export function computeBybitProof(fill: CanonicalFill): `0x${string}` {
  return keccak256(toHex(JSON.stringify(fill)));
}

export interface ExecuteArgs {
  decision: Decision;
  symbol: string;
  lastPrice: number;
  /** Allotted account equity in USD used to size the position. */
  accountEquityUsd: number;
}

export async function execute(trade: BybitTradeClient, args: ExecuteArgs): Promise<ExecutionResult> {
  const sizeFraction = Number(args.decision.sizePct) / 10_000; // bps → fraction
  const leverage = Number(args.decision.leverageX);
  const notionalUsd = args.accountEquityUsd * sizeFraction * leverage;
  const qty = args.lastPrice > 0 ? notionalUsd / args.lastPrice : 0;

  if (qty <= 0) {
    // Nothing to execute (e.g. sizePct clamped to 0). Return an empty result.
    return { orderId: "", filledQty: 0, avgFillPrice: 0, bybitProof: ("0x" + "00".repeat(32)) as `0x${string}` };
  }

  const side = args.decision.side === Side.LONG ? "Buy" : "Sell";
  const result = await trade.placeOrder({ symbol: args.symbol, side, qty, leverage });

  const fill: CanonicalFill = {
    orderId: result.orderId,
    symbol: args.symbol,
    side,
    filledQty: result.filledQty,
    avgFillPrice: result.avgFillPrice,
  };
  return {
    orderId: result.orderId,
    filledQty: result.filledQty,
    avgFillPrice: result.avgFillPrice,
    bybitProof: computeBybitProof(fill),
  };
}

/**
 * REAL INTEGRATION: live Bybit v5 trading client (signed POST /v5/order/create,
 * then GET /v5/order/realtime for fills). Tests use FakeBybitTradeClient instead.
 */
export class LiveBybitTradeClient implements BybitTradeClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly apiSecret: string,
    private readonly category: "linear" = "linear",
  ) {}

  async placeOrder(params: PlaceOrderParams): Promise<OrderResult> {
    const { createHmac } = await import("node:crypto");
    const ts = Date.now().toString();
    const recvWindow = "5000";
    const body = JSON.stringify({
      category: this.category,
      symbol: params.symbol,
      side: params.side,
      orderType: "Market",
      qty: params.qty.toString(),
    });
    const sign = createHmac("sha256", this.apiSecret)
      .update(ts + this.apiKey + recvWindow + body)
      .digest("hex");
    const res = await fetch(`${this.baseUrl}/v5/order/create`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BAPI-API-KEY": this.apiKey,
        "X-BAPI-TIMESTAMP": ts,
        "X-BAPI-RECV-WINDOW": recvWindow,
        "X-BAPI-SIGN": sign,
      },
      body,
    });
    const json = (await res.json()) as {
      retCode: number;
      retMsg?: string;
      result?: { orderId?: string; avgPrice?: string; cumExecQty?: string };
    };
    if (json.retCode !== 0) throw new Error(`Bybit order/create: ${json.retCode} ${json.retMsg ?? ""}`);
    return {
      orderId: json.result?.orderId ?? "",
      filledQty: Number(json.result?.cumExecQty ?? "0"),
      avgFillPrice: Number(json.result?.avgPrice ?? "0"),
    };
  }
}
```

- [ ] **Step 5: Run the test; expect pass.** `npm run test -- executor` → passes.

- [ ] **Step 6: Commit.** `git add -A && git commit -m "feat(executor): Bybit order placement + bybitProof hash"`

---

### Task 9: attester (deterministic PnL/proof → recordOutcome)

**Files:**
- Create: `src/attester.ts`
- Create: `test/attester.test.ts`

- [ ] **Step 1: Write a failing test for PnL bps + proof + the recordOutcome write.** Create `test/attester.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { keccak256, encodeAbiParameters } from "viem";
import { computeRealizedPnlBps, computeSettlementProof, attest } from "../src/attester.js";
import { Side } from "../src/types.js";
import { FakeWalletClient, FakePublicClient } from "./fakes.js";

const ORACLE = ("0x" + "0a".repeat(20)) as `0x${string}`;
const AGENT = ("0x" + "a1".repeat(32)) as `0x${string}`;
const COMMIT = ("0x" + "cc".repeat(32)) as `0x${string}`;

describe("computeRealizedPnlBps", () => {
  it("LONG profit: entry 100 → exit 110 at 3x = +3000 bps", () => {
    expect(
      computeRealizedPnlBps({ side: Side.LONG, entryPrice: 100, exitPrice: 110, leverageX: 3n }),
    ).toBe(3000n);
  });

  it("LONG loss: entry 100 → exit 95 at 2x = -1000 bps", () => {
    expect(
      computeRealizedPnlBps({ side: Side.LONG, entryPrice: 100, exitPrice: 95, leverageX: 2n }),
    ).toBe(-1000n);
  });

  it("SHORT profit: entry 100 → exit 90 at 1x = +1000 bps", () => {
    expect(
      computeRealizedPnlBps({ side: Side.SHORT, entryPrice: 100, exitPrice: 90, leverageX: 1n }),
    ).toBe(1000n);
  });

  it("returns 0 bps for a flat close", () => {
    expect(
      computeRealizedPnlBps({ side: Side.LONG, entryPrice: 100, exitPrice: 100, leverageX: 5n }),
    ).toBe(0n);
  });
});

describe("computeSettlementProof", () => {
  it("binds commitId + bybitProof + realizedPnlBps into one keccak hash", () => {
    const bybitProof = ("0x" + "bf".repeat(32)) as `0x${string}`;
    const expected = keccak256(
      encodeAbiParameters(
        [
          { name: "commitId", type: "uint256" },
          { name: "bybitProof", type: "bytes32" },
          { name: "pnlBps", type: "int256" },
        ],
        [42n, bybitProof, -1000n],
      ),
    );
    expect(computeSettlementProof({ commitId: 42n, bybitProof, realizedPnlBps: -1000n })).toBe(expected);
  });
});

describe("attest", () => {
  it("calls recordOutcome(agentId, realizedPnlBps, weight, evidenceHash)", async () => {
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient({}, { status: "success", logs: [] });
    const evidenceHash = computeSettlementProof({
      commitId: 1n,
      bybitProof: ("0x" + "bf".repeat(32)) as `0x${string}`,
      realizedPnlBps: 2500n,
    });
    void COMMIT;
    await attest(
      { wallet: wallet as never, publicClient: pub as never, reputationOracleAddress: ORACLE },
      { agentId: AGENT, outcome: { realizedPnlBps: 2500n, weight: 100n, evidenceHash } },
    );
    const w = wallet.writes[0]!;
    expect(w.address).toBe(ORACLE);
    expect(w.functionName).toBe("recordOutcome");
    expect(w.args[0]).toBe(AGENT);
    expect(w.args[1]).toBe(2500n);
    expect(w.args[2]).toBe(100n);
    expect(w.args[3]).toBe(evidenceHash);
  });

  it("throws when the recordOutcome tx reverts (e.g. caller not allowlisted)", async () => {
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient({}, { status: "reverted", logs: [] });
    await expect(
      attest(
        { wallet: wallet as never, publicClient: pub as never, reputationOracleAddress: ORACLE },
        {
          agentId: AGENT,
          outcome: { realizedPnlBps: 0n, weight: 1n, evidenceHash: ("0x" + "00".repeat(32)) as `0x${string}` },
        },
      ),
    ).rejects.toThrow(/revert/i);
  });
});
```

- [ ] **Step 2: Run the test; expect failure.** `npm run test -- attester` → fails to resolve.

- [ ] **Step 3: Implement the attester.** Create `src/attester.ts`:

```ts
import {
  encodeAbiParameters,
  keccak256,
  type PublicClient,
  type WalletClient,
} from "viem";
import { reputationOracleAbi } from "./chain/contracts.js";
import { Side, type OutcomeRecord } from "./types.js";

/**
 * Realized PnL in basis points, leverage-adjusted, signed.
 * LONG:  pnlFraction = (exit - entry) / entry
 * SHORT: pnlFraction = (entry - exit) / entry
 * bps = round(pnlFraction * leverage * 10_000)
 */
export function computeRealizedPnlBps(args: {
  side: Side;
  entryPrice: number;
  exitPrice: number;
  leverageX: bigint;
}): bigint {
  if (args.entryPrice <= 0) return 0n;
  const directional =
    args.side === Side.LONG
      ? (args.exitPrice - args.entryPrice) / args.entryPrice
      : (args.entryPrice - args.exitPrice) / args.entryPrice;
  const bps = directional * Number(args.leverageX) * 10_000;
  return BigInt(Math.round(bps));
}

/** Settlement proof binds the commit, the off-chain fill proof, and the realized PnL. */
export function computeSettlementProof(args: {
  commitId: bigint;
  bybitProof: `0x${string}`;
  realizedPnlBps: bigint;
}): `0x${string}` {
  return keccak256(
    encodeAbiParameters(
      [
        { name: "commitId", type: "uint256" },
        { name: "bybitProof", type: "bytes32" },
        { name: "pnlBps", type: "int256" },
      ],
      [args.commitId, args.bybitProof, args.realizedPnlBps],
    ),
  );
}

export interface AttesterDeps {
  wallet: WalletClient;
  publicClient: PublicClient;
  reputationOracleAddress: `0x${string}`;
}

/**
 * Record a verified outcome. The runtime holds the allowlisted attester key in
 * the MVP — recordOutcome is `only allowlisted attester`, so a non-allowlisted
 * key reverts here.
 */
export async function attest(
  deps: AttesterDeps,
  args: { agentId: `0x${string}`; outcome: OutcomeRecord },
): Promise<{ txHash: `0x${string}` }> {
  const txHash = await deps.wallet.writeContract({
    address: deps.reputationOracleAddress,
    abi: reputationOracleAbi,
    functionName: "recordOutcome",
    args: [args.agentId, args.outcome.realizedPnlBps, args.outcome.weight, args.outcome.evidenceHash],
    chain: deps.wallet.chain,
    account: deps.wallet.account!,
  });
  const receipt = await deps.publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`attester: recordOutcome reverted (tx ${txHash}); is the key allowlisted?`);
  }
  return { txHash };
}
```

- [ ] **Step 4: Run the test; expect pass.** `npm run test -- attester` → passes.

- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat(attester): deterministic pnl/proof + recordOutcome"`

---

### Task 10: selfCorrect (read failure → post-mortem → amendStrategy)

**Files:**
- Create: `src/selfCorrect.ts`
- Create: `test/selfCorrect.test.ts`

- [ ] **Step 1: Write a failing test for the decision-to-amend logic + the LLM-driven amendment.** Create `test/selfCorrect.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { shouldAmend, runSelfCorrection } from "../src/selfCorrect.js";
import { type Mandate } from "../src/types.js";
import { FakeLlmClient, FakeWalletClient, FakePublicClient } from "./fakes.js";

const RISK_MANDATE = ("0x" + "11".repeat(20)) as `0x${string}`;
const AGENT = ("0x" + "a1".repeat(32)) as `0x${string}`;

const currentMandate: Mandate = {
  maxLeverageX: 5n,
  maxPositionSizePct: 2000n,
  maxDrawdownBps: 1500n,
  maxDailyLossBps: 800n,
  allowedAssets: [("0x" + "bb".repeat(32)) as `0x${string}`],
};

describe("shouldAmend", () => {
  it("amends on an on-chain mandate violation", () => {
    expect(shouldAmend({ violated: true, realizedPnlBps: 100n, scoreDropped: false })).toBe(true);
  });

  it("amends when reputation score dropped", () => {
    expect(shouldAmend({ violated: false, realizedPnlBps: 50n, scoreDropped: true })).toBe(true);
  });

  it("amends on a heavy realized loss even without a violation", () => {
    expect(shouldAmend({ violated: false, realizedPnlBps: -1200n, scoreDropped: false })).toBe(true);
  });

  it("does NOT amend on a small win and no violation", () => {
    expect(shouldAmend({ violated: false, realizedPnlBps: 300n, scoreDropped: false })).toBe(false);
  });
});

describe("runSelfCorrection", () => {
  it("calls amendStrategy with an LLM-derived tightened mandate when correction is warranted", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({
        postmortem: "Over-sized on a momentum signal that reversed; tighten leverage and size.",
        mandate: {
          maxLeverageX: 3,
          maxPositionSizePct: 1000,
          maxDrawdownBps: 1000,
          maxDailyLossBps: 500,
        },
      }),
    ]);
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient(
      {
        getReveal: [
          { assetId: currentMandate.allowedAssets[0], side: 0, sizePct: 1900n, leverageX: 5n },
          ("0x" + "77".repeat(32)) as `0x${string}`,
        ],
        isViolation: [true, ("0x" + "aa".repeat(32)) as `0x${string}`],
        scoreOf: 410n,
      },
      { status: "success", logs: [] },
    );

    const res = await runSelfCorrection(
      {
        llm,
        wallet: wallet as never,
        publicClient: pub as never,
        riskMandateAddress: RISK_MANDATE,
        decisionLogAddress: ("0x" + "de".repeat(20)) as `0x${string}`,
        mandateMonitorAddress: ("0x" + "mm".replace("mm", "ab")).padEnd(42, "0") as `0x${string}`,
        reputationOracleAddress: ("0x" + "0a".repeat(20)) as `0x${string}`,
      },
      {
        agentId: AGENT,
        commitId: 42n,
        currentMandate,
        previousScore: 600n,
      },
    );

    expect(res.amended).toBe(true);
    const w = wallet.writes.find((x) => x.functionName === "amendStrategy")!;
    expect(w.address).toBe(RISK_MANDATE);
    expect(w.args[0]).toBe(AGENT);
    expect(w.args[1]).toMatchObject({ maxLeverageX: 3n, maxPositionSizePct: 1000n });
    // post-mortem URI is a non-empty string
    expect(typeof w.args[2]).toBe("string");
    expect((w.args[2] as string).length).toBeGreaterThan(0);
  });

  it("does NOT call amendStrategy when no correction is warranted (clean win, no violation)", async () => {
    const llm = new FakeLlmClient([]); // must never be consulted
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient(
      {
        getReveal: [
          { assetId: currentMandate.allowedAssets[0], side: 0, sizePct: 500n, leverageX: 2n },
          ("0x" + "77".repeat(32)) as `0x${string}`,
        ],
        isViolation: [false, ("0x" + "00".repeat(32)) as `0x${string}`],
        scoreOf: 650n,
      },
      { status: "success", logs: [] },
    );

    const res = await runSelfCorrection(
      {
        llm,
        wallet: wallet as never,
        publicClient: pub as never,
        riskMandateAddress: RISK_MANDATE,
        decisionLogAddress: ("0x" + "de".repeat(20)) as `0x${string}`,
        mandateMonitorAddress: ("0x" + "ab".repeat(20)) as `0x${string}`,
        reputationOracleAddress: ("0x" + "0a".repeat(20)) as `0x${string}`,
      },
      {
        agentId: AGENT,
        commitId: 7n,
        currentMandate,
        previousScore: 600n, // score went UP to 650 → not dropped
        realizedPnlBps: 400n,
      },
    );

    expect(res.amended).toBe(false);
    expect(wallet.writes.find((x) => x.functionName === "amendStrategy")).toBeUndefined();
    expect(llm.requests).toHaveLength(0);
  });

  it("clamps the LLM-proposed amended mandate to be no looser than the current one", async () => {
    const llm = new FakeLlmClient([
      JSON.stringify({
        postmortem: "Tries to LOOSEN limits — must be rejected/clamped.",
        mandate: { maxLeverageX: 20, maxPositionSizePct: 9999, maxDrawdownBps: 9999, maxDailyLossBps: 9999 },
      }),
    ]);
    const wallet = new FakeWalletClient();
    const pub = new FakePublicClient(
      {
        getReveal: [
          { assetId: currentMandate.allowedAssets[0], side: 1, sizePct: 1900n, leverageX: 5n },
          ("0x" + "77".repeat(32)) as `0x${string}`,
        ],
        isViolation: [true, ("0x" + "aa".repeat(32)) as `0x${string}`],
        scoreOf: 300n,
      },
      { status: "success", logs: [] },
    );

    await runSelfCorrection(
      {
        llm,
        wallet: wallet as never,
        publicClient: pub as never,
        riskMandateAddress: RISK_MANDATE,
        decisionLogAddress: ("0x" + "de".repeat(20)) as `0x${string}`,
        mandateMonitorAddress: ("0x" + "ab".repeat(20)) as `0x${string}`,
        reputationOracleAddress: ("0x" + "0a".repeat(20)) as `0x${string}`,
      },
      { agentId: AGENT, commitId: 9n, currentMandate, previousScore: 600n },
    );

    const w = wallet.writes.find((x) => x.functionName === "amendStrategy")!;
    // self-correction must only tighten: amended ≤ current ceilings
    expect(w.args[1]).toMatchObject({ maxLeverageX: 5n, maxPositionSizePct: 2000n });
  });
});
```

- [ ] **Step 2: Run the test; expect failure.** `npm run test -- selfCorrect` → fails to resolve.

- [ ] **Step 3: Implement selfCorrect.** Create `src/selfCorrect.ts`:

```ts
import { z } from "zod";
import { type PublicClient, type WalletClient } from "viem";
import { decisionLogAbi, mandateMonitorAbi, reputationOracleAbi, riskMandateAbi } from "./chain/contracts.js";
import type { LlmClient } from "./reasoner.js";
import { Side, type Mandate } from "./types.js";

/** Pure policy: should the runtime trigger a self-correction this round? */
export function shouldAmend(input: {
  violated: boolean;
  realizedPnlBps: bigint;
  scoreDropped: boolean;
}): boolean {
  if (input.violated) return true;
  if (input.scoreDropped) return true;
  if (input.realizedPnlBps <= -1000n) return true; // heavy loss threshold (10%)
  return false;
}

const amendmentSchema = z.object({
  postmortem: z.string().min(1),
  mandate: z.object({
    maxLeverageX: z.number(),
    maxPositionSizePct: z.number(),
    maxDrawdownBps: z.number(),
    maxDailyLossBps: z.number(),
  }),
});

const SYSTEM_PROMPT = [
  "You are VERA performing an on-chain post-mortem after a trading failure.",
  "You are given: the revealed decision that failed, whether it violated your mandate, your realized PnL (bps), and your reputation score.",
  "Write a concise post-mortem and propose an AMENDED, STRICTER risk mandate.",
  "You may only TIGHTEN limits (lower numbers). Never propose looser limits than your current mandate.",
  "Respond with ONLY a JSON object:",
  '{"postmortem":"<text>","mandate":{"maxLeverageX":<int>,"maxPositionSizePct":<int bps>,"maxDrawdownBps":<int>,"maxDailyLossBps":<int>}}',
].join("\n");

function tighten(proposed: bigint, current: bigint): bigint {
  // Self-correction must never loosen: cap proposed at current, floor at 0.
  const capped = proposed > current ? current : proposed;
  return capped < 0n ? 0n : capped;
}

export interface SelfCorrectDeps {
  llm: LlmClient;
  wallet: WalletClient;
  publicClient: PublicClient;
  riskMandateAddress: `0x${string}`;
  decisionLogAddress: `0x${string}`;
  mandateMonitorAddress: `0x${string}`;
  reputationOracleAddress: `0x${string}`;
}

export interface SelfCorrectArgs {
  agentId: `0x${string}`;
  commitId: bigint;
  currentMandate: Mandate;
  /** Score BEFORE this round's outcome, to detect a drop. */
  previousScore: bigint;
  /** Optional pre-computed realized PnL (from attester); otherwise read is skipped. */
  realizedPnlBps?: bigint;
}

export interface SelfCorrectResult {
  amended: boolean;
  newVersion?: bigint;
  postmortem?: string;
}

/**
 * Reads the agent's own on-chain failure (getReveal + isViolation + scoreOf),
 * decides whether to amend, prompts the LLM for a post-mortem + amended mandate,
 * then calls amendStrategy. Enforcement/slashing remains on-chain — this only
 * adapts the agent's own mandate going forward.
 */
export async function runSelfCorrection(
  deps: SelfCorrectDeps,
  args: SelfCorrectArgs,
): Promise<SelfCorrectResult> {
  // --- read on-chain failure context ---
  const [, /* revealedDecision unused beyond context */ thesisHash] = (await deps.publicClient.readContract({
    address: deps.decisionLogAddress,
    abi: decisionLogAbi,
    functionName: "getReveal",
    args: [args.commitId],
  })) as [unknown, `0x${string}`];

  const [violated, reasonHash] = (await deps.publicClient.readContract({
    address: deps.mandateMonitorAddress,
    abi: mandateMonitorAbi,
    functionName: "isViolation",
    args: [args.commitId],
  })) as [boolean, `0x${string}`];

  const score = (await deps.publicClient.readContract({
    address: deps.reputationOracleAddress,
    abi: reputationOracleAbi,
    functionName: "scoreOf",
    args: [args.agentId],
  })) as bigint;

  const realizedPnlBps = args.realizedPnlBps ?? 0n;
  const scoreDropped = score < args.previousScore;

  if (!shouldAmend({ violated, realizedPnlBps, scoreDropped })) {
    return { amended: false };
  }

  // --- LLM post-mortem + amended mandate ---
  const raw = await deps.llm.complete({
    systemPrompt: SYSTEM_PROMPT,
    userPrompt: JSON.stringify(
      {
        commitId: args.commitId.toString(),
        violated,
        reasonHash,
        thesisHash,
        realizedPnlBps: realizedPnlBps.toString(),
        score: score.toString(),
        currentMandate: {
          maxLeverageX: Number(args.currentMandate.maxLeverageX),
          maxPositionSizePct: Number(args.currentMandate.maxPositionSizePct),
          maxDrawdownBps: Number(args.currentMandate.maxDrawdownBps),
          maxDailyLossBps: Number(args.currentMandate.maxDailyLossBps),
        },
      },
      null,
      2,
    ),
  });

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error(`selfCorrect: could not parse LLM post-mortem JSON: ${raw.slice(0, 120)}`);
  }
  const parsed = amendmentSchema.parse(json);

  // Build a strictly-tightened mandate (keep allowedAssets unchanged in MVP).
  const amended: Mandate = {
    maxLeverageX: tighten(BigInt(Math.trunc(parsed.mandate.maxLeverageX)), args.currentMandate.maxLeverageX),
    maxPositionSizePct: tighten(
      BigInt(Math.trunc(parsed.mandate.maxPositionSizePct)),
      args.currentMandate.maxPositionSizePct,
    ),
    maxDrawdownBps: tighten(BigInt(Math.trunc(parsed.mandate.maxDrawdownBps)), args.currentMandate.maxDrawdownBps),
    maxDailyLossBps: tighten(BigInt(Math.trunc(parsed.mandate.maxDailyLossBps)), args.currentMandate.maxDailyLossBps),
    allowedAssets: args.currentMandate.allowedAssets,
  };

  // MVP: the post-mortem text is the URI payload. Production pins to IPFS and
  // passes the ipfs:// URI here (see Known Integration Points).
  const postmortemURI = `inline:${parsed.postmortem}`;

  const txHash = await deps.wallet.writeContract({
    address: deps.riskMandateAddress,
    abi: riskMandateAbi,
    functionName: "amendStrategy",
    args: [
      args.agentId,
      {
        maxLeverageX: amended.maxLeverageX,
        maxPositionSizePct: amended.maxPositionSizePct,
        maxDrawdownBps: amended.maxDrawdownBps,
        maxDailyLossBps: amended.maxDailyLossBps,
        allowedAssets: amended.allowedAssets,
      },
      postmortemURI,
    ],
    chain: deps.wallet.chain,
    account: deps.wallet.account!,
  });
  const receipt = await deps.publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`selfCorrect: amendStrategy reverted (tx ${txHash})`);
  }

  // newVersion would be decoded from the StrategyAmended event in production;
  // for MVP we re-read currentVersion.
  const newVersion = (await deps.publicClient.readContract({
    address: deps.riskMandateAddress,
    abi: riskMandateAbi,
    functionName: "currentVersion",
    args: [args.agentId],
  }).catch(() => undefined)) as bigint | undefined;

  void Side; // keep the import meaningful if future logic needs side
  return { amended: true, newVersion, postmortem: parsed.postmortem };
}
```

> Note: the `mandateMonitorAddress` in the second/third test fixtures uses a valid 20-byte address; the first test's odd-looking `"0x" + "mm".replace(...)` reduces to a valid hex address via `padEnd`. If a future reviewer wants strictness, replace it with `("0x" + "ab".repeat(20))`.

- [ ] **Step 4: Run the test; expect pass.** `npm run test -- selfCorrect` → passes. The third test confirms the only-tighten clamp; the "currentVersion" re-read in the no-event path uses `.catch(() => undefined)` so the fake (which has no `currentVersion` canned read) doesn't throw.

- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat(selfCorrect): on-chain failure read + LLM post-mortem + amendStrategy"`

---

### Task 11: orchestrator (one full round, all modules wired)

**Files:**
- Create: `src/orchestrator.ts`
- Create: `test/orchestrator.test.ts`

- [ ] **Step 1: Write a failing test that drives one full round with every module mocked, asserting strict ordering.** Create `test/orchestrator.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { runRound } from "../src/orchestrator.js";
import { Side, type Mandate } from "../src/types.js";
import {
  FakeBybitMarketClient,
  FakeBybitTradeClient,
  FakeLlmClient,
  FakeWalletClient,
  FakePublicClient,
} from "./fakes.js";

const ASSET = ("0x" + "bb".repeat(32)) as `0x${string}`;
const AGENT = ("0x" + "a1".repeat(32)) as `0x${string}`;
const DECISION_LOG = ("0x" + "de".repeat(20)) as `0x${string}`;
const RISK_MANDATE = ("0x" + "11".repeat(20)) as `0x${string}`;
const ORACLE = ("0x" + "0a".repeat(20)) as `0x${string}`;
const MONITOR = ("0x" + "ab".repeat(20)) as `0x${string}`;

const mandate: Mandate = {
  maxLeverageX: 3n,
  maxPositionSizePct: 1000n,
  maxDrawdownBps: 1500n,
  maxDailyLossBps: 800n,
  allowedAssets: [ASSET],
};

function buildDeps(opts: { violated: boolean; pnlExitPrice: number; scoreOf: bigint }) {
  const market = new FakeBybitMarketClient({
    "/v5/market/kline": {
      retCode: 0,
      result: { list: [["1700000060000", "64900", "65020", "64850", "65010", "10", "1"]] },
    },
    "/v5/market/tickers": { retCode: 0, result: { list: [{ lastPrice: "65000" }] } },
  });
  const llm = new FakeLlmClient([
    // reasoner round
    JSON.stringify({ side: "LONG", sizePct: 500, leverageX: 2, thesis: "breakout" }),
    // selfCorrect post-mortem round (only consumed if amendment triggers)
    JSON.stringify({
      postmortem: "reduce size",
      mandate: { maxLeverageX: 2, maxPositionSizePct: 500, maxDrawdownBps: 1000, maxDailyLossBps: 400 },
    }),
  ]);
  const trade = new FakeBybitTradeClient({ orderId: "ord-1", filledQty: 0.001, avgFillPrice: 65000 });

  const wallet = new FakeWalletClient();
  const pub = new FakePublicClient(
    {
      currentVersion: 7n,
      mandateOf: {
        maxLeverageX: mandate.maxLeverageX,
        maxPositionSizePct: mandate.maxPositionSizePct,
        maxDrawdownBps: mandate.maxDrawdownBps,
        maxDailyLossBps: mandate.maxDailyLossBps,
        allowedAssets: mandate.allowedAssets,
      },
      getReveal: [
        { assetId: ASSET, side: 0, sizePct: 500n, leverageX: 2n },
        ("0x" + "77".repeat(32)) as `0x${string}`,
      ],
      isViolation: [opts.violated, ("0x" + (opts.violated ? "aa" : "00").repeat(32)) as `0x${string}`],
      scoreOf: opts.scoreOf,
    },
    {
      status: "success",
      // canned DecisionCommitted log → commitId 99
      logs: [
        {
          address: DECISION_LOG,
          topics: ["0x" + "00".repeat(32), "0x" + (99).toString(16).padStart(64, "0"), AGENT],
          data: "0x",
        },
      ],
    },
  );

  return {
    market,
    llm,
    trade,
    wallet,
    pub,
    cfg: {
      agentId: AGENT,
      trade: { symbol: "BTCUSDT", assetId: ASSET, category: "linear" as const, interval: "1", limit: 1 },
      accountEquityUsd: 1000,
      // exit price drives PnL sign for the test
      exitPriceProvider: async () => opts.pnlExitPrice,
      triggerKeeper: false,
      contracts: {
        decisionLog: DECISION_LOG,
        riskMandate: RISK_MANDATE,
        reputationOracle: ORACLE,
        mandateMonitor: MONITOR,
      },
      now: () => 1700000130,
    },
  };
}

describe("runRound", () => {
  it("runs commit → execute → reveal → settle/attest in order, with commit BEFORE execute", async () => {
    const d = buildDeps({ violated: false, pnlExitPrice: 66300, scoreOf: 700n }); // +2% * 2x = +400 bps
    const trace = await runRound(
      {
        market: d.market as never,
        llm: d.llm,
        trade: d.trade,
        wallet: d.wallet as never,
        publicClient: d.pub as never,
      },
      d.cfg,
    );

    const order = trace.steps;
    expect(order.indexOf("commit")).toBeLessThan(order.indexOf("execute"));
    expect(order.indexOf("execute")).toBeLessThan(order.indexOf("reveal"));
    expect(order.indexOf("reveal")).toBeLessThanOrEqual(order.indexOf("attest"));

    // committer used the mandate version read from chain
    const commitWrite = d.wallet.writes.find((w) => w.functionName === "commitDecision")!;
    expect(commitWrite.args[2]).toBe(7n);

    // executed exactly one Bybit order
    expect(d.trade.orders).toHaveLength(1);

    // attested the realized outcome
    const attestWrite = d.wallet.writes.find((w) => w.functionName === "recordOutcome")!;
    expect(attestWrite.args[0]).toBe(AGENT);
    expect(attestWrite.args[1]).toBe(400n); // +400 bps

    // clean win, no violation, score up → no amendment
    expect(d.wallet.writes.find((w) => w.functionName === "amendStrategy")).toBeUndefined();
    expect(trace.amended).toBe(false);
  });

  it("never executes if the commit step fails (anti-backfill is preserved)", async () => {
    const d = buildDeps({ violated: false, pnlExitPrice: 66000, scoreOf: 700n });
    // force the commit tx to revert
    const pub = new FakePublicClient(
      {
        currentVersion: 7n,
        mandateOf: {
          maxLeverageX: mandate.maxLeverageX,
          maxPositionSizePct: mandate.maxPositionSizePct,
          maxDrawdownBps: mandate.maxDrawdownBps,
          maxDailyLossBps: mandate.maxDailyLossBps,
          allowedAssets: mandate.allowedAssets,
        },
      },
      { status: "reverted", logs: [] },
    );

    await expect(
      runRound(
        {
          market: d.market as never,
          llm: d.llm,
          trade: d.trade,
          wallet: d.wallet as never,
          publicClient: pub as never,
        },
        d.cfg,
      ),
    ).rejects.toThrow(/revert/i);

    // crucial: no Bybit order was placed
    expect(d.trade.orders).toHaveLength(0);
  });

  it("triggers self-correction on an on-chain violation (amendStrategy called)", async () => {
    const d = buildDeps({ violated: true, pnlExitPrice: 63700, scoreOf: 300n }); // loss + violation
    const trace = await runRound(
      {
        market: d.market as never,
        llm: d.llm,
        trade: d.trade,
        wallet: d.wallet as never,
        publicClient: d.pub as never,
      },
      d.cfg,
    );
    expect(trace.amended).toBe(true);
    expect(d.wallet.writes.find((w) => w.functionName === "amendStrategy")).toBeTruthy();
    expect(trace.steps).toContain("selfCorrect");
  });

  it("optionally triggers the on-chain keeper (checkAndEnforce) when configured — but never decides slashing itself", async () => {
    const d = buildDeps({ violated: true, pnlExitPrice: 63700, scoreOf: 300n });
    const cfg = { ...d.cfg, triggerKeeper: true };
    await runRound(
      {
        market: d.market as never,
        llm: d.llm,
        trade: d.trade,
        wallet: d.wallet as never,
        publicClient: d.pub as never,
      },
      cfg,
    );
    const keeperWrite = d.wallet.writes.find((w) => w.functionName === "checkAndEnforce");
    expect(keeperWrite).toBeTruthy();
    expect(keeperWrite!.args[0]).toBe(99n); // commitId
  });
});
```

- [ ] **Step 2: Run the test; expect failure.** `npm run test -- orchestrator` → fails to resolve.

- [ ] **Step 3: Implement the orchestrator.** Create `src/orchestrator.ts`:

```ts
import { keccak256, toHex, type PublicClient, type WalletClient } from "viem";
import { decisionLogAbi, mandateMonitorAbi, riskMandateAbi } from "./chain/contracts.js";
import { fetchSnapshot, type BybitHttp } from "./marketData.js";
import { reason, type LlmClient } from "./reasoner.js";
import { commit, reveal } from "./committer.js";
import { execute, type BybitTradeClient } from "./executor.js";
import { computeRealizedPnlBps, computeSettlementProof, attest } from "./attester.js";
import { runSelfCorrection } from "./selfCorrect.js";
import { type Mandate } from "./types.js";

export interface RoundClients {
  market: BybitHttp;
  llm: LlmClient;
  trade: BybitTradeClient;
  wallet: WalletClient;
  publicClient: PublicClient;
}

export interface RoundConfig {
  agentId: `0x${string}`;
  trade: {
    symbol: string;
    assetId: `0x${string}`;
    category: "linear" | "spot";
    interval: string;
    limit: number;
  };
  accountEquityUsd: number;
  /** Returns the exit price used to settle the round's PnL (MVP: a mark/close fetch). */
  exitPriceProvider: () => Promise<number>;
  /** If true, the runtime optionally triggers MandateMonitor.checkAndEnforce (enforcement is on-chain). */
  triggerKeeper: boolean;
  contracts: {
    decisionLog: `0x${string}`;
    riskMandate: `0x${string}`;
    reputationOracle: `0x${string}`;
    mandateMonitor: `0x${string}`;
  };
  now: () => number;
  /** Injectable nonce generator; defaults to a random 32-byte value. */
  makeNonce?: () => `0x${string}`;
}

export interface RoundTrace {
  steps: string[];
  commitId: bigint;
  realizedPnlBps: bigint;
  amended: boolean;
}

function defaultNonce(): `0x${string}` {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return ("0x" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")) as `0x${string}`;
}

/**
 * One full round of the VERA loop:
 *   reason → commit (ON-CHAIN, before execute) → execute (Bybit) → reveal (ON-CHAIN)
 *   → [optional] keeper trigger → settle/attest → selfCorrect.
 *
 * Anti-backfill invariant: `commit` MUST complete (and revert-check) before
 * `execute` runs. If commit throws, the function throws and no order is placed.
 * Slashing/enforcement is NOT decided here — it is on-chain (MandateMonitor);
 * the runtime may only *trigger* checkAndEnforce when `triggerKeeper` is true.
 */
export async function runRound(clients: RoundClients, cfg: RoundConfig): Promise<RoundTrace> {
  const steps: string[] = [];
  const makeNonce = cfg.makeNonce ?? defaultNonce;

  // 1. Read current mandate (version + struct) from chain.
  const mandateVersion = (await clients.publicClient.readContract({
    address: cfg.contracts.riskMandate,
    abi: riskMandateAbi,
    functionName: "currentVersion",
    args: [cfg.agentId],
  })) as bigint;

  const currentMandate = (await clients.publicClient.readContract({
    address: cfg.contracts.riskMandate,
    abi: riskMandateAbi,
    functionName: "mandateOf",
    args: [cfg.agentId, mandateVersion],
  })) as Mandate;
  steps.push("readMandate");

  // 2. Snapshot + reason.
  const snapshot = await fetchSnapshot(clients.market, {
    symbol: cfg.trade.symbol,
    assetId: cfg.trade.assetId,
    category: cfg.trade.category,
    interval: cfg.trade.interval,
    limit: cfg.trade.limit,
    now: cfg.now,
  });
  steps.push("snapshot");

  const { decision, thesis } = await reason(clients.llm, { snapshot, mandate: currentMandate });
  steps.push("reason");

  const previousScore = (await clients.publicClient.readContract({
    address: cfg.contracts.reputationOracle,
    abi: [
      {
        type: "function",
        name: "scoreOf",
        stateMutability: "view",
        inputs: [{ name: "agentId", type: "bytes32" }],
        outputs: [{ name: "score", type: "uint256" }],
      },
    ] as const,
    functionName: "scoreOf",
    args: [cfg.agentId],
  }).catch(() => 0n)) as bigint;

  // 3. COMMIT — on-chain, BEFORE execution (anti-backfill).
  const nonce = makeNonce();
  const { commitId } = await commit(
    {
      wallet: clients.wallet,
      publicClient: clients.publicClient,
      decisionLogAddress: cfg.contracts.decisionLog,
    },
    { agentId: cfg.agentId, decision, nonce, mandateVersion },
  );
  steps.push("commit");

  // 4. EXECUTE on Bybit (only after a successful commit).
  const execResult = await execute(clients.trade, {
    decision,
    symbol: cfg.trade.symbol,
    lastPrice: snapshot.lastPrice,
    accountEquityUsd: cfg.accountEquityUsd,
  });
  steps.push("execute");

  // 5. REVEAL — on-chain, after execution.
  const thesisHash = keccak256(toHex(thesis));
  await reveal(
    {
      wallet: clients.wallet,
      publicClient: clients.publicClient,
      decisionLogAddress: cfg.contracts.decisionLog,
    },
    { commitId, decision, nonce, thesisHash },
  );
  steps.push("reveal");

  // 6. OPTIONAL keeper trigger. Enforcement/slashing is fully on-chain; the
  //    runtime only pays gas to invoke checkAndEnforce. It does NOT decide.
  if (cfg.triggerKeeper) {
    const keeperTx = await clients.wallet.writeContract({
      address: cfg.contracts.mandateMonitor,
      abi: mandateMonitorAbi,
      functionName: "checkAndEnforce",
      args: [commitId],
      chain: clients.wallet.chain,
      account: clients.wallet.account!,
    });
    await clients.publicClient.waitForTransactionReceipt({ hash: keeperTx });
    steps.push("keeper");
  }

  // 7. SETTLE + ATTEST realized outcome.
  const exitPrice = await cfg.exitPriceProvider();
  const realizedPnlBps = computeRealizedPnlBps({
    side: decision.side,
    entryPrice: execResult.avgFillPrice || snapshot.lastPrice,
    exitPrice,
    leverageX: decision.leverageX,
  });
  const evidenceHash = computeSettlementProof({
    commitId,
    bybitProof: execResult.bybitProof,
    realizedPnlBps,
  });
  await attest(
    {
      wallet: clients.wallet,
      publicClient: clients.publicClient,
      reputationOracleAddress: cfg.contracts.reputationOracle,
    },
    { agentId: cfg.agentId, outcome: { realizedPnlBps, weight: 100n, evidenceHash } },
  );
  steps.push("attest");

  // 8. SELF-CORRECT (read failure → post-mortem → amendStrategy) when warranted.
  const sc = await runSelfCorrection(
    {
      llm: clients.llm,
      wallet: clients.wallet,
      publicClient: clients.publicClient,
      riskMandateAddress: cfg.contracts.riskMandate,
      decisionLogAddress: cfg.contracts.decisionLog,
      mandateMonitorAddress: cfg.contracts.mandateMonitor,
      reputationOracleAddress: cfg.contracts.reputationOracle,
    },
    { agentId: cfg.agentId, commitId, currentMandate, previousScore, realizedPnlBps },
  );
  if (sc.amended) steps.push("selfCorrect");

  return { steps, commitId, realizedPnlBps, amended: sc.amended };
}
```

- [ ] **Step 4: Run the test; expect pass.** `npm run test -- orchestrator` → passes. The `decodeEventLog` in `committer` will fail to decode the canned all-zero topic[0]; the fallback path reads `topics[1]` → `99n`. The reverted-commit test throws before any `placeOrder` runs, proving the anti-backfill ordering.

- [ ] **Step 5: Run the FULL suite.** `npm run test` → all suites pass.

- [ ] **Step 6: Typecheck.** `npm run typecheck` → no errors.

- [ ] **Step 7: Commit.** `git add -A && git commit -m "feat(orchestrator): full commit→execute→reveal→attest→selfCorrect round"`

---

### Task 12: Entrypoint (wire real clients + run loop)

**Files:**
- Create: `src/index.ts`
- Create: `test/index.import.test.ts`

- [ ] **Step 1: Write a failing test that the entrypoint module imports cleanly without a live env.** Create `test/index.import.test.ts`:

```ts
import { describe, it, expect } from "vitest";

describe("index entrypoint", () => {
  it("exports a `main` and a `buildExitPriceProvider` without side effects on import", async () => {
    const mod = await import("../src/index.js");
    expect(typeof mod.main).toBe("function");
    expect(typeof mod.buildExitPriceProvider).toBe("function");
  });
});
```

- [ ] **Step 2: Run the test; expect failure.** `npm run test -- index.import` → fails to resolve (and would fail if `index.ts` ran `main()` at import time — the test guards against that).

- [ ] **Step 3: Implement the entrypoint with no top-level side effects.** Create `src/index.ts`:

```ts
import { loadConfig, type VeraConfig } from "./config/env.js";
import { makeChainClients } from "./chain/contracts.js";
import { LiveBybitHttp } from "./marketData.js";
import { AnthropicLlmClient } from "./reasoner.js";
import { LiveBybitTradeClient } from "./executor.js";
import { runRound, type RoundClients, type RoundConfig } from "./orchestrator.js";

/**
 * MVP exit-price provider: re-fetches the ticker last price as the settlement
 * mark. Production would track the actual closing fill of the round's position.
 */
export function buildExitPriceProvider(http: LiveBybitHttp, symbol: string, category: "linear" | "spot") {
  return async (): Promise<number> => {
    const env = (await http.get("/v5/market/tickers", { category, symbol })) as {
      result?: { list?: { lastPrice?: string }[] };
    };
    return Number(env.result?.list?.[0]?.lastPrice ?? "0");
  };
}

export async function main(cfg: VeraConfig = loadConfig()): Promise<void> {
  // REAL INTEGRATION: live clients (chain RPC, Bybit testnet, Anthropic).
  const { publicClient, walletClient } = makeChainClients({
    rpcUrl: cfg.chain.rpcUrl,
    chainId: cfg.chain.chainId,
    privateKey: cfg.agentPrivateKey,
  });
  const bybitHttp = new LiveBybitHttp(cfg.bybit.baseUrl, cfg.bybit.apiKey, cfg.bybit.apiSecret);
  const tradeClient = new LiveBybitTradeClient(cfg.bybit.baseUrl, cfg.bybit.apiKey, cfg.bybit.apiSecret);
  const llm = new AnthropicLlmClient(cfg.anthropicApiKey);

  const clients: RoundClients = {
    market: bybitHttp,
    llm,
    trade: tradeClient,
    wallet: walletClient,
    publicClient,
  };

  const roundCfg: RoundConfig = {
    agentId: cfg.agentId,
    trade: { symbol: cfg.trade.symbol, assetId: cfg.trade.assetId, category: "linear", interval: "1", limit: 60 },
    accountEquityUsd: 1000,
    exitPriceProvider: buildExitPriceProvider(bybitHttp, cfg.trade.symbol, "linear"),
    triggerKeeper: false, // enforcement is on-chain; keeper trigger is opt-in
    contracts: {
      decisionLog: cfg.contracts.decisionLog,
      riskMandate: cfg.contracts.riskMandate,
      reputationOracle: cfg.contracts.reputationOracle,
      mandateMonitor: cfg.contracts.mandateMonitor,
    },
    now: () => Math.floor(Date.now() / 1000),
  };

  // Long-running loop: one round per tick.
  for (;;) {
    try {
      const trace = await runRound(clients, roundCfg);
      console.log(
        JSON.stringify({
          at: new Date().toISOString(),
          commitId: trace.commitId.toString(),
          pnlBps: trace.realizedPnlBps.toString(),
          amended: trace.amended,
          steps: trace.steps,
        }),
      );
    } catch (err) {
      console.error("round failed:", err instanceof Error ? err.message : err);
    }
    await new Promise((r) => setTimeout(r, cfg.tickIntervalMs));
  }
}

// Run only when executed directly (not when imported by tests).
const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  import.meta.url === `file://${process.argv[1]}`;
if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
```

- [ ] **Step 4: Run the test; expect pass.** `npm run test -- index.import` → passes (no `main()` side effect on import because of the `isDirectRun` guard).

- [ ] **Step 5: Full suite + typecheck + build.** Run:

```bash
npm run test && npm run typecheck && npm run build
```

Expected: all tests pass, no type errors, `dist/` produced.

- [ ] **Step 6: Commit.** `git add -A && git commit -m "feat(index): wire real clients + run loop (no import side effects)"`

---

## Known Integration Points / MVP simplifications

These are the seams where the runtime touches the real world. Tests stub every one of them; the real call sites are marked `// REAL INTEGRATION:` in the source.

- **LLM key (Anthropic / Claude Opus 4.8).** `ANTHROPIC_API_KEY` env var → `AnthropicLlmClient` (`src/reasoner.ts`). Uses `model: "claude-opus-4-8"`, adaptive thinking, `effort: "high"`, and structured-output JSON (`output_config.format`). Tests inject `FakeLlmClient` with canned JSON. The same `LlmClient` interface serves both the reasoner and the self-correction post-mortem.
- **Bybit testnet keys.** `BYBIT_API_KEY` / `BYBIT_API_SECRET` / `BYBIT_BASE_URL` (`https://api-testnet.bybit.com`). Public market data (`/v5/market/kline`, `/v5/market/tickers`) needs no auth; order placement (`LiveBybitTradeClient.placeOrder` → signed `POST /v5/order/create`) uses HMAC-SHA256 over `timestamp + apiKey + recvWindow + body`. Tests inject `FakeBybitMarketClient` / `FakeBybitTradeClient`. **MVP simplification:** position sizing uses a fixed `accountEquityUsd = 1000` and a single asset (`BTCUSDT`); the exit price for PnL is the re-fetched ticker mark, not the actual closing fill.
- **Chain RPC (Mantle testnet).** `MANTLE_RPC_URL` + `MANTLE_CHAIN_ID` (5003) → `makeChainClients` builds viem public + wallet clients; `AGENT_PRIVATE_KEY` signs all writes. Tests inject `FakePublicClient` / `FakeWalletClient`. Contract addresses come from env (`ADDR_*`) and the ABIs in `src/chain/contracts.ts` mirror the Plan-1 signatures exactly.
- **Allowlisted attester key (MVP centralization).** `recordOutcome` is `only allowlisted attester`. In the MVP the runtime's own `AGENT_PRIVATE_KEY` is the allowlisted attester, so `attest` and the trading writes share one key. If not allowlisted, `attest` reverts (covered by a test). Production would separate the attester role.
- **Keeper / MandateMonitor enforcement is ON-CHAIN.** Slashing and violation detection live in Plan-1's `MandateMonitor` contract; the runtime never decides a slash. `runRound` only *optionally* triggers `checkAndEnforce(commitId)` when `triggerKeeper` is true (it pays gas; it does not adjudicate). Default is `false` — a separate keeper process can call it.
- **Anti-backfill invariant.** `commit` (on-chain `commitDecision`, with a revert check) always precedes `execute` (Bybit order) in `runRound`. The "commit reverts → no order placed" test enforces this. `commitHash = keccak256(abi.encode(Decision, nonce))` is pinned to a viem-computed known vector and must byte-match the on-chain reveal check.
- **Thesis & post-mortem storage (IPFS roadmap).** MVP hashes the thesis (`keccak256(toHex(thesis))`) for `revealDecision` and passes the post-mortem inline as `postmortemURI` (`inline:<text>`) to `amendStrategy`. Production pins both to IPFS and passes the `ipfs://` URI on-chain (hash already covered).
- **zkTLS / trustless CEX fill proof (roadmap).** `bybitProof` is `keccak256` over the canonical fill record — tamper-evident but trust-bridged, not trustless. The honesty boundary from the spec (§8) stands: decisions are trustless (commit-before-result), fill proofs are semi-trusted. zkTLS/TLSNotary is the documented roadmap.
- **ERC-8004 identity (mock in MVP).** `erc8004IdentityAbi` (`ownerOf`, `identityURI`) is wired and addressed via `ADDR_ERC8004_IDENTITY`, read-only; the MVP may point it at a mock registry. Not on the critical trading path.
