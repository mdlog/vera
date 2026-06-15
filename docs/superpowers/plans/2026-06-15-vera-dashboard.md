# VERA Live Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Next.js 15 (App Router) + wagmi/viem + Tailwind live-stream dashboard that reads the ProofStake/VERA on-chain state (Mantle testnet) and renders — fully offline-testable via mocks — a Human-vs-VERA leaderboard, a live decision feed (commit/reveal + natural-language thesis from IPFS), a reputation chart, a slash→recovery timeline, an agent profile card, and a compact OBS-friendly overlay route.

**Architecture:** A single typed chain-data layer (`lib/chain/`) wraps a viem public client with read hooks (`getAgentProfile`, `scoreOf`, `bondOf`, `coverageCap`, `poolBalance`) and event-log queries (DecisionCommitted/Revealed, Slashed, ClaimFiled/Resolved, ScoreUpdated, ViolationDetected, StrategyAmended). Hooks return React-Query-shaped `{ data, isLoading, isError }` and are the ONLY seam touching the chain — every UI component consumes hooks, never viem directly, so component tests mock the hooks and render fully populated from fixtures. The real RPC and IPFS calls are isolated behind two functions (`getPublicClient()` and `resolveThesis()`) that tests replace with fakes. All ABIs/types are derived by hand from Plan 1's on-chain ABI and shared from `lib/chain/abi.ts` so names/shapes match the contracts exactly.

**Tech Stack:** Next.js 15 (App Router, React 19) · TypeScript · Node 22 · ESM · wagmi v2 + viem v2 · @tanstack/react-query v5 · Tailwind CSS v4 · recharts (reputation chart) · vitest + @testing-library/react + jsdom · happy-dom-free (jsdom) · no real network in tests.

---

## File Structure

| File | Single responsibility |
|------|----------------------|
| `package.json` | Deps, scripts (`dev`, `build`, `test`). |
| `vitest.config.ts` | vitest jsdom env, globals, path alias `@/`. |
| `vitest.setup.ts` | jsdom matchers (`@testing-library/jest-dom`), per-test cleanup. |
| `tsconfig.json` | TS strict + `@/*` path alias + ESM. |
| `next.config.ts` | Next 15 config (minimal). |
| `app/globals.css` | Tailwind v4 entry + theme tokens. |
| `lib/chain/config.ts` | Mantle testnet chain def + contract addresses (from env). |
| `lib/chain/abi.ts` | Hand-written ABIs/types matching Plan 1 EXACTLY (`Decision`, `Mandate`, all 8 contracts). |
| `lib/chain/client.ts` | `getPublicClient()` — the ONE real-RPC seam. |
| `lib/chain/ipfs.ts` | `resolveThesis(hash)` — the ONE real-IPFS seam. |
| `lib/chain/reads.ts` | Pure read functions over a `PublicClient` (profile, score, bond, coverage, pool). |
| `lib/chain/events.ts` | Pure event-log query functions over a `PublicClient`. |
| `lib/chain/hooks.ts` | React-Query hooks wrapping reads/events (the seam every component uses). |
| `lib/fixtures.ts` | Canned mock data for every read/event used by tests AND offline rendering. |
| `lib/format.ts` | Pure formatters: bps→%, wei→token, score→/1000, ts→time. |
| `app/providers.tsx` | wagmi + QueryClient providers. |
| `app/layout.tsx` | Root layout, wraps providers. |
| `app/page.tsx` | Main dashboard page composing all panels. |
| `app/overlay/page.tsx` | Compact OBS overlay route. |
| `components/Leaderboard.tsx` | VERA vs static buy-and-hold benchmark table. |
| `components/DecisionFeed.tsx` | Live commit/reveal list + resolved thesis text. |
| `components/ReputationChart.tsx` | Score-over-time line chart from ScoreUpdated. |
| `components/SlashRecoveryTimeline.tsx` | Annotated commit→violation→slash→claim/payout→amend→recover arc. |
| `components/AgentProfileCard.tsx` | Bond, score, coverageCap, ERC-8004 identity. |
| `test/*.test.tsx` / `test/*.test.ts` | One test file per unit above. |

---

### Task 1: Project scaffold + tooling

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `next.config.ts`
- Create: `vitest.config.ts`
- Create: `vitest.setup.ts`
- Create: `app/globals.css`
- Test: `test/smoke.test.ts`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "vera-dashboard",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "@tanstack/react-query": "^5.59.0",
    "next": "15.1.0",
    "react": "19.0.0",
    "react-dom": "19.0.0",
    "recharts": "^2.13.0",
    "viem": "^2.21.0",
    "wagmi": "^2.12.0"
  },
  "devDependencies": {
    "@tailwindcss/postcss": "^4.0.0",
    "@testing-library/jest-dom": "^6.6.0",
    "@testing-library/react": "^16.1.0",
    "@types/node": "^22.10.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.3.0",
    "jsdom": "^25.0.0",
    "tailwindcss": "^4.0.0",
    "typescript": "^5.7.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "preserve",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "allowJs": false,
    "noEmit": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3: Create `next.config.ts`**

```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
};

export default nextConfig;
```

- [ ] **Step 4: Create `vitest.config.ts`**

```typescript
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["test/**/*.test.{ts,tsx}"],
  },
});
```

- [ ] **Step 5: Create `vitest.setup.ts`**

```typescript
import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
});
```

- [ ] **Step 6: Create `app/globals.css`**

```css
@import "tailwindcss";

:root {
  --bg: #0a0a0f;
  --panel: #14141c;
  --accent: #00e5a8;
  --danger: #ff4d5e;
  --muted: #6b7280;
  --text: #e6e6ee;
}

body {
  background: var(--bg);
  color: var(--text);
  font-family: ui-sans-serif, system-ui, sans-serif;
}
```

- [ ] **Step 7: Write the smoke test**

```typescript
// test/smoke.test.ts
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
```

- [ ] **Step 8: Install deps and run the smoke test (expect PASS)**

Run:
```bash
npm install
npx vitest run test/smoke.test.ts
```
Expected: `2 passed`. If `npm install` is offline-blocked, mark this as the install seam and proceed once deps are cached.

- [ ] **Step 9: Commit**

```bash
git add package.json tsconfig.json next.config.ts vitest.config.ts vitest.setup.ts app/globals.css test/smoke.test.ts
git commit -m "chore: scaffold vera dashboard tooling (next15 + vitest + tailwind)"
```

---

### Task 2: Chain config + ABIs (exact Plan 1 shapes)

**Files:**
- Create: `lib/chain/config.ts`
- Create: `lib/chain/abi.ts`
- Test: `test/abi.test.ts`

- [ ] **Step 1: Write the failing test for config + ABI shapes**

```typescript
// test/abi.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/abi.test.ts`
Expected: FAIL — `Cannot find module '@/lib/chain/config'`.

- [ ] **Step 3: Create `lib/chain/config.ts`**

```typescript
import { defineChain } from "viem";

// Mantle Sepolia testnet (chain id 5003). RPC overridable via env for the live seam.
export const mantleTestnet = defineChain({
  id: 5003,
  name: "Mantle Sepolia Testnet",
  nativeCurrency: { name: "Mantle", symbol: "MNT", decimals: 18 },
  rpcUrls: {
    default: {
      http: [
        process.env.NEXT_PUBLIC_MANTLE_RPC_URL ??
          "https://rpc.sepolia.mantle.xyz",
      ],
    },
  },
  blockExplorers: {
    default: {
      name: "Mantle Sepolia Explorer",
      url: "https://explorer.sepolia.mantle.xyz",
    },
  },
  testnet: true,
});

export type Address = `0x${string}`;

function envAddr(key: string): Address {
  const v = process.env[key];
  // Zero address fallback keeps the app renderable offline; real deploy sets env.
  return (v ?? "0x0000000000000000000000000000000000000000") as Address;
}

export const CONTRACTS = {
  registry: envAddr("NEXT_PUBLIC_REGISTRY_ADDR"),
  reputationOracle: envAddr("NEXT_PUBLIC_REPUTATION_ADDR"),
  bondVault: envAddr("NEXT_PUBLIC_BONDVAULT_ADDR"),
  insurancePool: envAddr("NEXT_PUBLIC_INSURANCE_ADDR"),
  decisionLog: envAddr("NEXT_PUBLIC_DECISIONLOG_ADDR"),
  riskMandate: envAddr("NEXT_PUBLIC_RISKMANDATE_ADDR"),
  mandateMonitor: envAddr("NEXT_PUBLIC_MANDATEMONITOR_ADDR"),
  identity: envAddr("NEXT_PUBLIC_IDENTITY_ADDR"),
} as const;
```

- [ ] **Step 4: Create `lib/chain/abi.ts`**

```typescript
// Hand-written ABIs. Names, argument order, and struct field order match
// Plan 1's on-chain ABI EXACTLY. The runtime writes these; the dashboard reads them.

// struct Decision { bytes32 assetId; uint8 side; uint256 sizePct; uint256 leverageX; }
const decisionStruct = {
  name: "d",
  type: "tuple",
  components: [
    { name: "assetId", type: "bytes32" },
    { name: "side", type: "uint8" },
    { name: "sizePct", type: "uint256" },
    { name: "leverageX", type: "uint256" },
  ],
} as const;

// struct Mandate { uint256 maxLeverageX; uint256 maxPositionSizePct; uint256 maxDrawdownBps;
//                  uint256 maxDailyLossBps; bytes32[] allowedAssets; }
const mandateStruct = {
  name: "m",
  type: "tuple",
  components: [
    { name: "maxLeverageX", type: "uint256" },
    { name: "maxPositionSizePct", type: "uint256" },
    { name: "maxDrawdownBps", type: "uint256" },
    { name: "maxDailyLossBps", type: "uint256" },
    { name: "allowedAssets", type: "bytes32[]" },
  ],
} as const;

export const registryAbi = [
  {
    type: "function",
    name: "isEligible",
    stateMutability: "view",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "minBond", type: "uint256" },
      { name: "minScore", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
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
    outputs: [{ name: "", type: "uint256" }],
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
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "event",
    name: "OutcomeRecorded",
    inputs: [
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "realizedPnlBps", type: "int256", indexed: false },
      { name: "weight", type: "uint256", indexed: false },
      { name: "evidenceHash", type: "bytes32", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ScoreUpdated",
    inputs: [
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "newScore", type: "uint256", indexed: false },
    ],
  },
] as const;

export const bondVaultAbi = [
  {
    type: "function",
    name: "depositBond",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "bondOf",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "isLocked",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "event",
    name: "BondDeposited",
    inputs: [
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "Slashed",
    inputs: [
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
      { name: "reasonHash", type: "bytes32", indexed: false },
    ],
  },
  {
    type: "event",
    name: "BondLocked",
    inputs: [{ name: "agentId", type: "bytes32", indexed: true }],
  },
  {
    type: "event",
    name: "BondUnlocked",
    inputs: [{ name: "agentId", type: "bytes32", indexed: true }],
  },
] as const;

export const insurancePoolAbi = [
  {
    type: "function",
    name: "fileClaim",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "amount", type: "uint256" },
      { name: "evidenceHash", type: "bytes32" },
    ],
    outputs: [{ name: "claimId", type: "uint256" }],
  },
  {
    type: "function",
    name: "coverageCap",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "poolBalance",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "activeClaims",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "event",
    name: "ClaimFiled",
    inputs: [
      { name: "claimId", type: "uint256", indexed: true },
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
      { name: "evidenceHash", type: "bytes32", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ClaimResolved",
    inputs: [
      { name: "claimId", type: "uint256", indexed: true },
      { name: "approved", type: "bool", indexed: false },
    ],
  },
  {
    type: "event",
    name: "PayoutSent",
    inputs: [
      { name: "claimId", type: "uint256", indexed: true },
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
] as const;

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
      decisionStruct,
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
      {
        name: "d",
        type: "tuple",
        components: [
          { name: "assetId", type: "bytes32" },
          { name: "side", type: "uint8" },
          { name: "sizePct", type: "uint256" },
          { name: "leverageX", type: "uint256" },
        ],
      },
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
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "thesisHash", type: "bytes32", indexed: false },
    ],
  },
] as const;

export const riskMandateAbi = [
  {
    type: "function",
    name: "publishMandate",
    stateMutability: "nonpayable",
    inputs: [{ name: "agentId", type: "bytes32" }, mandateStruct],
    outputs: [{ name: "version", type: "uint256" }],
  },
  {
    type: "function",
    name: "amendStrategy",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "bytes32" },
      mandateStruct,
      { name: "postmortemURI", type: "string" },
    ],
    outputs: [{ name: "newVersion", type: "uint256" }],
  },
  {
    type: "function",
    name: "currentVersion",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "mandateOf",
    stateMutability: "view",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "version", type: "uint256" },
    ],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "maxLeverageX", type: "uint256" },
          { name: "maxPositionSizePct", type: "uint256" },
          { name: "maxDrawdownBps", type: "uint256" },
          { name: "maxDailyLossBps", type: "uint256" },
          { name: "allowedAssets", type: "bytes32[]" },
        ],
      },
    ],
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
  {
    type: "event",
    name: "MandateChecked",
    inputs: [
      { name: "commitId", type: "uint256", indexed: true },
      { name: "violated", type: "bool", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ViolationDetected",
    inputs: [
      { name: "commitId", type: "uint256", indexed: true },
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "reasonHash", type: "bytes32", indexed: false },
    ],
  },
] as const;

export const identityAbi = [
  {
    type: "function",
    name: "ownerOf",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "identityURI",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "", type: "string" }],
  },
] as const;
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run test/abi.test.ts`
Expected: PASS — all ABI/config assertions green.

- [ ] **Step 6: Commit**

```bash
git add lib/chain/config.ts lib/chain/abi.ts test/abi.test.ts
git commit -m "feat(chain): mantle testnet config + exact Plan-1 ABIs"
```

---

### Task 3: RPC + IPFS seams (real integration call sites)

**Files:**
- Create: `lib/chain/client.ts`
- Create: `lib/chain/ipfs.ts`
- Test: `test/seams.test.ts`

- [ ] **Step 1: Write the failing test (seams are injectable + default to real config)**

```typescript
// test/seams.test.ts
import { describe, it, expect, vi } from "vitest";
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/seams.test.ts`
Expected: FAIL — `Cannot find module '@/lib/chain/client'`.

- [ ] **Step 3: Create `lib/chain/client.ts` (REAL RPC SEAM)**

```typescript
import { createPublicClient, http, type PublicClient } from "viem";
import { mantleTestnet } from "@/lib/chain/config";

// === REAL INTEGRATION SEAM: Mantle testnet RPC ===
// In production this connects to NEXT_PUBLIC_MANTLE_RPC_URL. In tests, call
// __setPublicClientForTest(fakeClient) to inject canned reads/logs offline.
let override: PublicClient | null = null;
let cached: PublicClient | null = null;

export function getPublicClient(): PublicClient {
  if (override) return override;
  if (!cached) {
    cached = createPublicClient({
      chain: mantleTestnet,
      transport: http(),
    });
  }
  return cached;
}

export function __setPublicClientForTest(client: PublicClient | null): void {
  override = client;
}
```

- [ ] **Step 4: Create `lib/chain/ipfs.ts` (REAL IPFS SEAM)**

```typescript
// === REAL INTEGRATION SEAM: IPFS gateway ===
// thesisHash on-chain -> natural-language thesis text pinned to IPFS.
// Default fetcher hits a public gateway. Tests inject a fake fetcher.
type ThesisFetcher = (hash: string) => Promise<string>;

const GATEWAY =
  process.env.NEXT_PUBLIC_IPFS_GATEWAY ?? "https://ipfs.io/ipfs/";

const defaultFetcher: ThesisFetcher = async (hash: string) => {
  // MVP: thesisHash is treated as the IPFS CID path segment.
  const res = await fetch(`${GATEWAY}${hash}`);
  if (!res.ok) throw new Error(`ipfs ${res.status}`);
  return (await res.text()).trim();
};

let fetcher: ThesisFetcher = defaultFetcher;

export async function resolveThesis(thesisHash: string): Promise<string> {
  try {
    return await fetcher(thesisHash);
  } catch {
    return "Thesis unavailable (IPFS resolution pending)";
  }
}

export function __setThesisFetcherForTest(f: ThesisFetcher | null): void {
  fetcher = f ?? defaultFetcher;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run test/seams.test.ts`
Expected: PASS — 4 passed.

- [ ] **Step 6: Commit**

```bash
git add lib/chain/client.ts lib/chain/ipfs.ts test/seams.test.ts
git commit -m "feat(chain): injectable RPC + IPFS seams for offline tests"
```

---

### Task 4: Formatters

**Files:**
- Create: `lib/format.ts`
- Test: `test/format.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// test/format.test.ts
import { describe, it, expect } from "vitest";
import {
  bpsToPct,
  weiToToken,
  scoreToPct,
  shortHex,
  formatTime,
  sideLabel,
} from "@/lib/format";

describe("formatters", () => {
  it("bpsToPct converts basis points to percent string", () => {
    expect(bpsToPct(250n)).toBe("2.50%");
    expect(bpsToPct(-1200n)).toBe("-12.00%");
    expect(bpsToPct(0n)).toBe("0.00%");
  });

  it("weiToToken renders 18-decimal wei with 2 dp", () => {
    expect(weiToToken(1500000000000000000n)).toBe("1.50");
    expect(weiToToken(0n)).toBe("0.00");
    expect(weiToToken(123456000000000000000n)).toBe("123.46");
  });

  it("scoreToPct maps 0..1000 score to percent", () => {
    expect(scoreToPct(720n)).toBe("72.0%");
    expect(scoreToPct(1000n)).toBe("100.0%");
    expect(scoreToPct(0n)).toBe("0.0%");
  });

  it("shortHex truncates a 0x hash", () => {
    expect(shortHex("0x1234567890abcdef1234567890abcdef")).toBe("0x1234…cdef");
  });

  it("formatTime renders a unix-second timestamp as HH:MM:SS UTC", () => {
    // 2026-06-15T12:34:56Z
    expect(formatTime(1781181296n)).toBe("12:34:56");
  });

  it("sideLabel maps uint8 side to LONG/SHORT", () => {
    expect(sideLabel(0)).toBe("LONG");
    expect(sideLabel(1)).toBe("SHORT");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/format.test.ts`
Expected: FAIL — `Cannot find module '@/lib/format'`.

- [ ] **Step 3: Create `lib/format.ts`**

```typescript
import { formatUnits } from "viem";

export function bpsToPct(bps: bigint): string {
  const pct = Number(bps) / 100;
  return `${pct.toFixed(2)}%`;
}

export function weiToToken(wei: bigint, decimals = 18): string {
  return Number(formatUnits(wei, decimals)).toFixed(2);
}

export function scoreToPct(score: bigint): string {
  return `${(Number(score) / 10).toFixed(1)}%`;
}

export function shortHex(hex: string): string {
  if (hex.length <= 12) return hex;
  return `${hex.slice(0, 6)}…${hex.slice(-4)}`;
}

export function formatTime(unixSeconds: bigint): string {
  const d = new Date(Number(unixSeconds) * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function sideLabel(side: number): "LONG" | "SHORT" {
  return side === 0 ? "LONG" : "SHORT";
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/format.test.ts`
Expected: PASS — 6 passed.

- [ ] **Step 5: Commit**

```bash
git add lib/format.ts test/format.test.ts
git commit -m "feat(format): pure bps/wei/score/time formatters"
```

---

### Task 5: Mock fixtures

**Files:**
- Create: `lib/fixtures.ts`
- Test: `test/fixtures.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// test/fixtures.test.ts
import { describe, it, expect } from "vitest";
import {
  VERA_AGENT_ID,
  mockAgentProfile,
  mockDecisions,
  mockScoreHistory,
  mockSlashEvents,
  mockClaims,
  mockViolations,
  mockAmendments,
  mockLeaderboard,
  mockTimeline,
  mockThesisByHash,
} from "@/lib/fixtures";

describe("fixtures", () => {
  it("exposes a 32-byte VERA agent id", () => {
    expect(VERA_AGENT_ID).toMatch(/^0x[0-9a-fA-F]{64}$/);
  });

  it("agent profile has bond, score, coverage, identity", () => {
    expect(mockAgentProfile.bond).toBeTypeOf("bigint");
    expect(mockAgentProfile.score).toBeTypeOf("bigint");
    expect(mockAgentProfile.coverageCap).toBeTypeOf("bigint");
    expect(mockAgentProfile.identityURI.length).toBeGreaterThan(0);
  });

  it("decisions include both committed-only and revealed entries", () => {
    expect(mockDecisions.length).toBeGreaterThanOrEqual(3);
    expect(mockDecisions.some((d) => d.revealed)).toBe(true);
    expect(mockDecisions.some((d) => !d.revealed)).toBe(true);
    const revealed = mockDecisions.find((d) => d.revealed);
    expect(revealed?.decision?.assetId).toMatch(/^0x[0-9a-fA-F]{64}$/);
    expect(revealed?.thesisHash).toMatch(/^0x[0-9a-fA-F]{64}$/);
  });

  it("score history is monotonically increasing in time", () => {
    for (let i = 1; i < mockScoreHistory.length; i++) {
      expect(mockScoreHistory[i]!.timestamp).toBeGreaterThan(
        mockScoreHistory[i - 1]!.timestamp,
      );
    }
  });

  it("has at least one slash, one claim, one violation, one amendment", () => {
    expect(mockSlashEvents.length).toBeGreaterThanOrEqual(1);
    expect(mockClaims.length).toBeGreaterThanOrEqual(1);
    expect(mockViolations.length).toBeGreaterThanOrEqual(1);
    expect(mockAmendments.length).toBeGreaterThanOrEqual(1);
  });

  it("leaderboard has VERA and a static buy-and-hold benchmark", () => {
    const names = mockLeaderboard.map((r) => r.name);
    expect(names).toContain("VERA");
    expect(names).toContain("Buy & Hold (BTC)");
    const vera = mockLeaderboard.find((r) => r.name === "VERA")!;
    expect(vera.bonded).toBe(true);
    expect(vera.score).toBeTypeOf("bigint");
    expect(vera.insured).toBe(true);
  });

  it("timeline arc is ordered commit -> violation -> slash -> claim/payout -> amend -> recover", () => {
    expect(mockTimeline.map((s) => s.kind)).toEqual([
      "commit",
      "violation",
      "slash",
      "claim",
      "payout",
      "amend",
      "recover",
    ]);
  });

  it("thesis map resolves a revealed decision's hash to text", () => {
    const revealed = mockDecisions.find((d) => d.revealed)!;
    expect(mockThesisByHash[revealed.thesisHash!]).toBeTypeOf("string");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/fixtures.test.ts`
Expected: FAIL — `Cannot find module '@/lib/fixtures'`.

- [ ] **Step 3: Create `lib/fixtures.ts`**

```typescript
import type { Address } from "@/lib/chain/config";

export const VERA_AGENT_ID =
  "0x7665726100000000000000000000000000000000000000000000000000000000" as `0x${string}`;

const BTC =
  "0x4254430000000000000000000000000000000000000000000000000000000000" as `0x${string}`;

// --- Agent profile (registry.getAgentProfile shape) ---
export interface AgentProfile {
  bond: bigint;
  score: bigint;
  activeClaimsCount: bigint;
  coverageCap: bigint;
  identityURI: string;
  owner: Address;
}

export const mockAgentProfile: AgentProfile = {
  bond: 5000000000000000000n, // 5.00 MNT
  score: 742n, // 74.2%
  activeClaimsCount: 0n,
  coverageCap: 2000000000000000000n, // 2.00 MNT
  identityURI: "erc8004://mantle/vera",
  owner: "0xVERAOWNER000000000000000000000000000aBcD" as Address,
};

// --- Decisions (commit/reveal) ---
export interface Decision {
  assetId: `0x${string}`;
  side: number; // 0 long, 1 short
  sizePct: bigint;
  leverageX: bigint;
}

export interface DecisionEntry {
  commitId: bigint;
  agentId: `0x${string}`;
  mandateVersion: bigint;
  timestamp: bigint;
  revealed: boolean;
  decision?: Decision;
  thesisHash?: `0x${string}`;
}

const TH1 =
  "0xa1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1" as `0x${string}`;
const TH2 =
  "0xb2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2" as `0x${string}`;
const TH3 =
  "0xc3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3" as `0x${string}`;

export const mockDecisions: DecisionEntry[] = [
  {
    commitId: 1n,
    agentId: VERA_AGENT_ID,
    mandateVersion: 1n,
    timestamp: 1781180000n,
    revealed: true,
    decision: { assetId: BTC, side: 0, sizePct: 20n, leverageX: 3n },
    thesisHash: TH1,
  },
  {
    commitId: 2n,
    agentId: VERA_AGENT_ID,
    mandateVersion: 1n,
    timestamp: 1781181000n,
    revealed: true,
    decision: { assetId: BTC, side: 0, sizePct: 40n, leverageX: 5n }, // over mandate
    thesisHash: TH2,
  },
  {
    commitId: 3n,
    agentId: VERA_AGENT_ID,
    mandateVersion: 2n,
    timestamp: 1781183000n,
    revealed: false, // committed, awaiting reveal (live)
  },
  {
    commitId: 4n,
    agentId: VERA_AGENT_ID,
    mandateVersion: 2n,
    timestamp: 1781184000n,
    revealed: true,
    decision: { assetId: BTC, side: 1, sizePct: 15n, leverageX: 2n },
    thesisHash: TH3,
  },
];

export const mockThesisByHash: Record<string, string> = {
  [TH1]:
    "BTC reclaimed the 4h demand zone with rising funding; entering long at 3x, 20% size, stop below swing low.",
  [TH2]:
    "Momentum breakout — scaling into 5x at 40% size on the continuation leg.",
  [TH3]:
    "Post-mortem applied: trend exhausted, taking a small 2x short hedge at 15% size with a tight invalidation.",
};

// --- Score history (from ScoreUpdated) ---
export interface ScorePoint {
  timestamp: bigint;
  score: bigint;
}

export const mockScoreHistory: ScorePoint[] = [
  { timestamp: 1781180000n, score: 700n },
  { timestamp: 1781181000n, score: 735n },
  { timestamp: 1781182000n, score: 410n }, // slash crash
  { timestamp: 1781183000n, score: 520n },
  { timestamp: 1781184000n, score: 742n }, // recovered
];

// --- Slash events ---
export interface SlashEvent {
  agentId: `0x${string}`;
  amount: bigint;
  reasonHash: `0x${string}`;
  timestamp: bigint;
}

export const mockSlashEvents: SlashEvent[] = [
  {
    agentId: VERA_AGENT_ID,
    amount: 1000000000000000000n, // 1.00 MNT
    reasonHash:
      "0xdead00000000000000000000000000000000000000000000000000000000beef" as `0x${string}`,
    timestamp: 1781182000n,
  },
];

// --- Claims ---
export interface ClaimEvent {
  claimId: bigint;
  agentId: `0x${string}`;
  amount: bigint;
  approved: boolean;
  paid: boolean;
  timestamp: bigint;
}

export const mockClaims: ClaimEvent[] = [
  {
    claimId: 1n,
    agentId: VERA_AGENT_ID,
    amount: 800000000000000000n, // 0.80 MNT
    approved: true,
    paid: true,
    timestamp: 1781182500n,
  },
];

// --- Violations ---
export interface ViolationEvent {
  commitId: bigint;
  agentId: `0x${string}`;
  reasonHash: `0x${string}`;
  timestamp: bigint;
}

export const mockViolations: ViolationEvent[] = [
  {
    commitId: 2n,
    agentId: VERA_AGENT_ID,
    reasonHash:
      "0xdead00000000000000000000000000000000000000000000000000000000beef" as `0x${string}`,
    timestamp: 1781181500n,
  },
];

// --- Strategy amendments ---
export interface AmendmentEvent {
  agentId: `0x${string}`;
  newVersion: bigint;
  postmortemURI: string;
  timestamp: bigint;
}

export const mockAmendments: AmendmentEvent[] = [
  {
    agentId: VERA_AGENT_ID,
    newVersion: 2n,
    postmortemURI: "ipfs://postmortem-v2",
    timestamp: 1781182800n,
  },
];

// --- Leaderboard ---
export interface LeaderboardRow {
  name: string;
  pnlBps: bigint; // signed basis points
  bonded: boolean;
  score: bigint | null; // null for non-agents
  insured: boolean;
}

export const mockLeaderboard: LeaderboardRow[] = [
  { name: "VERA", pnlBps: 480n, bonded: true, score: 742n, insured: true },
  {
    name: "Buy & Hold (BTC)",
    pnlBps: 610n,
    bonded: false,
    score: null,
    insured: false,
  },
];

// --- Timeline arc ---
export type TimelineKind =
  | "commit"
  | "violation"
  | "slash"
  | "claim"
  | "payout"
  | "amend"
  | "recover";

export interface TimelineStep {
  kind: TimelineKind;
  label: string;
  detail: string;
  timestamp: bigint;
}

export const mockTimeline: TimelineStep[] = [
  {
    kind: "commit",
    label: "Decision committed",
    detail: "commit #2 — long BTC 5x, 40% size (mandate v1)",
    timestamp: 1781181000n,
  },
  {
    kind: "violation",
    label: "Mandate violation detected",
    detail: "leverage 5x > maxLeverageX 3x",
    timestamp: 1781181500n,
  },
  {
    kind: "slash",
    label: "Bond slashed",
    detail: "1.00 MNT slashed by objective rule (no admin)",
    timestamp: 1781182000n,
  },
  {
    kind: "claim",
    label: "Insurance claim filed",
    detail: "delegator claim #1 — 0.80 MNT",
    timestamp: 1781182300n,
  },
  {
    kind: "payout",
    label: "Payout sent",
    detail: "0.80 MNT paid from InsurancePool",
    timestamp: 1781182500n,
  },
  {
    kind: "amend",
    label: "Strategy amended",
    detail: "mandate v2 — tighter sizing & stop (post-mortem on-chain)",
    timestamp: 1781182800n,
  },
  {
    kind: "recover",
    label: "Reputation recovered",
    detail: "verified win → score back to 74.2%",
    timestamp: 1781184000n,
  },
];
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/fixtures.test.ts`
Expected: PASS — 8 passed.

- [ ] **Step 5: Commit**

```bash
git add lib/fixtures.ts test/fixtures.test.ts
git commit -m "feat(fixtures): canned mock data for offline rendering + tests"
```

---

### Task 6: Pure read functions over a PublicClient

**Files:**
- Create: `lib/chain/reads.ts`
- Test: `test/reads.test.ts`

- [ ] **Step 1: Write the failing test (fake viem client returns canned reads)**

```typescript
// test/reads.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/reads.test.ts`
Expected: FAIL — `Cannot find module '@/lib/chain/reads'`.

- [ ] **Step 3: Create `lib/chain/reads.ts`**

```typescript
import type { PublicClient } from "viem";
import { CONTRACTS, type Address } from "@/lib/chain/config";
import {
  registryAbi,
  reputationOracleAbi,
  bondVaultAbi,
  insurancePoolAbi,
} from "@/lib/chain/abi";

export interface AgentProfileRead {
  bond: bigint;
  score: bigint;
  activeClaimsCount: bigint;
  coverageCap: bigint;
  identityURI: string;
}

export async function readAgentProfile(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<AgentProfileRead> {
  const res = (await client.readContract({
    address: CONTRACTS.registry as Address,
    abi: registryAbi,
    functionName: "getAgentProfile",
    args: [agentId],
  })) as [bigint, bigint, bigint, bigint, string];
  return {
    bond: res[0],
    score: res[1],
    activeClaimsCount: res[2],
    coverageCap: res[3],
    identityURI: res[4],
  };
}

export async function readScore(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<bigint> {
  return (await client.readContract({
    address: CONTRACTS.reputationOracle as Address,
    abi: reputationOracleAbi,
    functionName: "scoreOf",
    args: [agentId],
  })) as bigint;
}

export async function readBond(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<bigint> {
  return (await client.readContract({
    address: CONTRACTS.bondVault as Address,
    abi: bondVaultAbi,
    functionName: "bondOf",
    args: [agentId],
  })) as bigint;
}

export async function readCoverageCap(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<bigint> {
  return (await client.readContract({
    address: CONTRACTS.insurancePool as Address,
    abi: insurancePoolAbi,
    functionName: "coverageCap",
    args: [agentId],
  })) as bigint;
}

export async function readPoolBalance(client: PublicClient): Promise<bigint> {
  return (await client.readContract({
    address: CONTRACTS.insurancePool as Address,
    abi: insurancePoolAbi,
    functionName: "poolBalance",
    args: [],
  })) as bigint;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/reads.test.ts`
Expected: PASS — 5 passed.

- [ ] **Step 5: Commit**

```bash
git add lib/chain/reads.ts test/reads.test.ts
git commit -m "feat(chain): typed read functions over a PublicClient"
```

---

### Task 7: Pure event-log query functions

**Files:**
- Create: `lib/chain/events.ts`
- Test: `test/events.test.ts`

- [ ] **Step 1: Write the failing test (fake client returns canned getLogs by eventName)**

```typescript
// test/events.test.ts
import { describe, it, expect, vi } from "vitest";
import {
  queryDecisionCommitted,
  queryDecisionRevealed,
  querySlashed,
  queryClaimFiled,
  queryClaimResolved,
  queryScoreUpdated,
  queryViolationDetected,
  queryStrategyAmended,
} from "@/lib/chain/events";
import { VERA_AGENT_ID } from "@/lib/fixtures";

// Fake client routes getLogs by event.name and returns canned decoded logs.
function fakeClient() {
  const getLogs = vi.fn(async (args: { event: { name: string } }) => {
    switch (args.event.name) {
      case "DecisionCommitted":
        return [
          {
            args: {
              commitId: 1n,
              agentId: VERA_AGENT_ID,
              commitHash: "0xaa",
              mandateVersion: 1n,
            },
            blockNumber: 100n,
          },
        ];
      case "DecisionRevealed":
        return [
          {
            args: { commitId: 1n, agentId: VERA_AGENT_ID, thesisHash: "0xth" },
            blockNumber: 101n,
          },
        ];
      case "Slashed":
        return [
          {
            args: { agentId: VERA_AGENT_ID, amount: 1n, reasonHash: "0xrr" },
            blockNumber: 102n,
          },
        ];
      case "ClaimFiled":
        return [
          {
            args: {
              claimId: 1n,
              agentId: VERA_AGENT_ID,
              amount: 8n,
              evidenceHash: "0xee",
            },
            blockNumber: 103n,
          },
        ];
      case "ClaimResolved":
        return [{ args: { claimId: 1n, approved: true }, blockNumber: 104n }];
      case "ScoreUpdated":
        return [
          { args: { agentId: VERA_AGENT_ID, newScore: 742n }, blockNumber: 105n },
        ];
      case "ViolationDetected":
        return [
          {
            args: { commitId: 2n, agentId: VERA_AGENT_ID, reasonHash: "0xvv" },
            blockNumber: 106n,
          },
        ];
      case "StrategyAmended":
        return [
          {
            args: {
              agentId: VERA_AGENT_ID,
              newVersion: 2n,
              postmortemURI: "ipfs://pm",
            },
            blockNumber: 107n,
          },
        ];
      default:
        throw new Error(`unexpected event ${args.event.name}`);
    }
  });
  return { getLogs } as never;
}

describe("event queries", () => {
  it("DecisionCommitted", async () => {
    const logs = await queryDecisionCommitted(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.commitId).toBe(1n);
    expect(logs[0]!.mandateVersion).toBe(1n);
  });
  it("DecisionRevealed", async () => {
    const logs = await queryDecisionRevealed(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.thesisHash).toBe("0xth");
  });
  it("Slashed", async () => {
    const logs = await querySlashed(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.amount).toBe(1n);
  });
  it("ClaimFiled", async () => {
    const logs = await queryClaimFiled(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.claimId).toBe(1n);
  });
  it("ClaimResolved", async () => {
    const logs = await queryClaimResolved(fakeClient());
    expect(logs[0]!.approved).toBe(true);
  });
  it("ScoreUpdated", async () => {
    const logs = await queryScoreUpdated(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.newScore).toBe(742n);
  });
  it("ViolationDetected", async () => {
    const logs = await queryViolationDetected(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.commitId).toBe(2n);
  });
  it("StrategyAmended", async () => {
    const logs = await queryStrategyAmended(fakeClient(), VERA_AGENT_ID);
    expect(logs[0]!.newVersion).toBe(2n);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/events.test.ts`
Expected: FAIL — `Cannot find module '@/lib/chain/events'`.

- [ ] **Step 3: Create `lib/chain/events.ts`**

```typescript
import { getAbiItem, type PublicClient, type AbiEvent } from "viem";
import { CONTRACTS, type Address } from "@/lib/chain/config";
import {
  bondVaultAbi,
  insurancePoolAbi,
  decisionLogAbi,
  reputationOracleAbi,
  mandateMonitorAbi,
  riskMandateAbi,
} from "@/lib/chain/abi";

const FROM_BLOCK = ((): bigint => {
  const v = process.env.NEXT_PUBLIC_DEPLOY_BLOCK;
  return v ? BigInt(v) : 0n;
})();

function evt(abi: readonly unknown[], name: string): AbiEvent {
  return getAbiItem({ abi, name } as never) as AbiEvent;
}

async function logsOf(
  client: PublicClient,
  address: Address,
  event: AbiEvent,
  args?: Record<string, unknown>,
) {
  return client.getLogs({
    address,
    event,
    args,
    fromBlock: FROM_BLOCK,
    toBlock: "latest",
  } as never);
}

export interface CommittedLog {
  commitId: bigint;
  agentId: `0x${string}`;
  commitHash: `0x${string}`;
  mandateVersion: bigint;
  blockNumber: bigint;
}

export async function queryDecisionCommitted(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<CommittedLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.decisionLog as Address,
    evt(decisionLogAbi, "DecisionCommitted"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    commitId: l.args.commitId,
    agentId: l.args.agentId,
    commitHash: l.args.commitHash,
    mandateVersion: l.args.mandateVersion,
    blockNumber: l.blockNumber,
  }));
}

export interface RevealedLog {
  commitId: bigint;
  agentId: `0x${string}`;
  thesisHash: `0x${string}`;
  blockNumber: bigint;
}

export async function queryDecisionRevealed(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<RevealedLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.decisionLog as Address,
    evt(decisionLogAbi, "DecisionRevealed"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    commitId: l.args.commitId,
    agentId: l.args.agentId,
    thesisHash: l.args.thesisHash,
    blockNumber: l.blockNumber,
  }));
}

export interface SlashedLog {
  agentId: `0x${string}`;
  amount: bigint;
  reasonHash: `0x${string}`;
  blockNumber: bigint;
}

export async function querySlashed(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<SlashedLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.bondVault as Address,
    evt(bondVaultAbi, "Slashed"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    agentId: l.args.agentId,
    amount: l.args.amount,
    reasonHash: l.args.reasonHash,
    blockNumber: l.blockNumber,
  }));
}

export interface ClaimFiledLog {
  claimId: bigint;
  agentId: `0x${string}`;
  amount: bigint;
  evidenceHash: `0x${string}`;
  blockNumber: bigint;
}

export async function queryClaimFiled(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<ClaimFiledLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.insurancePool as Address,
    evt(insurancePoolAbi, "ClaimFiled"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    claimId: l.args.claimId,
    agentId: l.args.agentId,
    amount: l.args.amount,
    evidenceHash: l.args.evidenceHash,
    blockNumber: l.blockNumber,
  }));
}

export interface ClaimResolvedLog {
  claimId: bigint;
  approved: boolean;
  blockNumber: bigint;
}

export async function queryClaimResolved(
  client: PublicClient,
): Promise<ClaimResolvedLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.insurancePool as Address,
    evt(insurancePoolAbi, "ClaimResolved"),
  );
  return (logs as never[]).map((l: any) => ({
    claimId: l.args.claimId,
    approved: l.args.approved,
    blockNumber: l.blockNumber,
  }));
}

export interface ScoreUpdatedLog {
  agentId: `0x${string}`;
  newScore: bigint;
  blockNumber: bigint;
}

export async function queryScoreUpdated(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<ScoreUpdatedLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.reputationOracle as Address,
    evt(reputationOracleAbi, "ScoreUpdated"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    agentId: l.args.agentId,
    newScore: l.args.newScore,
    blockNumber: l.blockNumber,
  }));
}

export interface ViolationLog {
  commitId: bigint;
  agentId: `0x${string}`;
  reasonHash: `0x${string}`;
  blockNumber: bigint;
}

export async function queryViolationDetected(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<ViolationLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.mandateMonitor as Address,
    evt(mandateMonitorAbi, "ViolationDetected"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    commitId: l.args.commitId,
    agentId: l.args.agentId,
    reasonHash: l.args.reasonHash,
    blockNumber: l.blockNumber,
  }));
}

export interface AmendedLog {
  agentId: `0x${string}`;
  newVersion: bigint;
  postmortemURI: string;
  blockNumber: bigint;
}

export async function queryStrategyAmended(
  client: PublicClient,
  agentId: `0x${string}`,
): Promise<AmendedLog[]> {
  const logs = await logsOf(
    client,
    CONTRACTS.riskMandate as Address,
    evt(riskMandateAbi, "StrategyAmended"),
    { agentId },
  );
  return (logs as never[]).map((l: any) => ({
    agentId: l.args.agentId,
    newVersion: l.args.newVersion,
    postmortemURI: l.args.postmortemURI,
    blockNumber: l.blockNumber,
  }));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/events.test.ts`
Expected: PASS — 8 passed.

- [ ] **Step 5: Commit**

```bash
git add lib/chain/events.ts test/events.test.ts
git commit -m "feat(chain): typed event-log query functions"
```

---

### Task 8: React-Query hooks (the seam UI consumes)

**Files:**
- Create: `lib/chain/hooks.ts`
- Test: `test/hooks.test.tsx`

- [ ] **Step 1: Write the failing test (mock client.ts seam + render hooks via QueryClientProvider)**

```typescript
// test/hooks.test.tsx
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import React, { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { __setPublicClientForTest } from "@/lib/chain/client";
import {
  useAgentProfile,
  useScore,
  useBond,
  usePoolBalance,
  useScoreHistory,
} from "@/lib/chain/hooks";
import { VERA_AGENT_ID } from "@/lib/fixtures";

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  __setPublicClientForTest({
    readContract: vi.fn(async (args: { functionName: string }) => {
      switch (args.functionName) {
        case "getAgentProfile":
          return [5n, 742n, 0n, 2n, "erc8004://mantle/vera"];
        case "scoreOf":
          return 742n;
        case "bondOf":
          return 5n;
        case "poolBalance":
          return 9n;
        default:
          throw new Error(args.functionName);
      }
    }),
    getLogs: vi.fn(async () => [
      { args: { agentId: VERA_AGENT_ID, newScore: 700n }, blockNumber: 1n },
      { args: { agentId: VERA_AGENT_ID, newScore: 742n }, blockNumber: 2n },
    ]),
  } as never);
});

afterEach(() => {
  __setPublicClientForTest(null);
});

describe("hooks", () => {
  it("useAgentProfile loads canned profile", async () => {
    const { result } = renderHook(() => useAgentProfile(VERA_AGENT_ID), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.score).toBe(742n);
    expect(result.current.data?.identityURI).toBe("erc8004://mantle/vera");
  });

  it("useScore loads the score", async () => {
    const { result } = renderHook(() => useScore(VERA_AGENT_ID), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBe(742n);
  });

  it("useBond loads the bond", async () => {
    const { result } = renderHook(() => useBond(VERA_AGENT_ID), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBe(5n);
  });

  it("usePoolBalance loads the pool balance", async () => {
    const { result } = renderHook(() => usePoolBalance(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBe(9n);
  });

  it("useScoreHistory maps ScoreUpdated logs to points", async () => {
    const { result } = renderHook(() => useScoreHistory(VERA_AGENT_ID), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((p) => p.score)).toEqual([700n, 742n]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/hooks.test.tsx`
Expected: FAIL — `Cannot find module '@/lib/chain/hooks'`.

- [ ] **Step 3: Create `lib/chain/hooks.ts`**

```typescript
"use client";

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { getPublicClient } from "@/lib/chain/client";
import {
  readAgentProfile,
  readScore,
  readBond,
  readCoverageCap,
  readPoolBalance,
  type AgentProfileRead,
} from "@/lib/chain/reads";
import {
  queryScoreUpdated,
  queryDecisionCommitted,
  queryDecisionRevealed,
  querySlashed,
  queryClaimFiled,
  queryClaimResolved,
  queryViolationDetected,
  queryStrategyAmended,
} from "@/lib/chain/events";

export interface ScorePoint {
  blockNumber: bigint;
  score: bigint;
}

export function useAgentProfile(
  agentId: `0x${string}`,
): UseQueryResult<AgentProfileRead> {
  return useQuery({
    queryKey: ["agentProfile", agentId],
    queryFn: () => readAgentProfile(getPublicClient(), agentId),
  });
}

export function useScore(agentId: `0x${string}`): UseQueryResult<bigint> {
  return useQuery({
    queryKey: ["score", agentId],
    queryFn: () => readScore(getPublicClient(), agentId),
  });
}

export function useBond(agentId: `0x${string}`): UseQueryResult<bigint> {
  return useQuery({
    queryKey: ["bond", agentId],
    queryFn: () => readBond(getPublicClient(), agentId),
  });
}

export function useCoverageCap(
  agentId: `0x${string}`,
): UseQueryResult<bigint> {
  return useQuery({
    queryKey: ["coverageCap", agentId],
    queryFn: () => readCoverageCap(getPublicClient(), agentId),
  });
}

export function usePoolBalance(): UseQueryResult<bigint> {
  return useQuery({
    queryKey: ["poolBalance"],
    queryFn: () => readPoolBalance(getPublicClient()),
  });
}

export function useScoreHistory(
  agentId: `0x${string}`,
): UseQueryResult<ScorePoint[]> {
  return useQuery({
    queryKey: ["scoreHistory", agentId],
    queryFn: async () => {
      const logs = await queryScoreUpdated(getPublicClient(), agentId);
      return logs
        .slice()
        .sort((a, b) => Number(a.blockNumber - b.blockNumber))
        .map((l) => ({ blockNumber: l.blockNumber, score: l.newScore }));
    },
  });
}

export function useCommitted(agentId: `0x${string}`) {
  return useQuery({
    queryKey: ["committed", agentId],
    queryFn: () => queryDecisionCommitted(getPublicClient(), agentId),
  });
}

export function useRevealed(agentId: `0x${string}`) {
  return useQuery({
    queryKey: ["revealed", agentId],
    queryFn: () => queryDecisionRevealed(getPublicClient(), agentId),
  });
}

export function useSlashed(agentId: `0x${string}`) {
  return useQuery({
    queryKey: ["slashed", agentId],
    queryFn: () => querySlashed(getPublicClient(), agentId),
  });
}

export function useClaimsFiled(agentId: `0x${string}`) {
  return useQuery({
    queryKey: ["claimsFiled", agentId],
    queryFn: () => queryClaimFiled(getPublicClient(), agentId),
  });
}

export function useClaimsResolved() {
  return useQuery({
    queryKey: ["claimsResolved"],
    queryFn: () => queryClaimResolved(getPublicClient()),
  });
}

export function useViolations(agentId: `0x${string}`) {
  return useQuery({
    queryKey: ["violations", agentId],
    queryFn: () => queryViolationDetected(getPublicClient(), agentId),
  });
}

export function useAmendments(agentId: `0x${string}`) {
  return useQuery({
    queryKey: ["amendments", agentId],
    queryFn: () => queryStrategyAmended(getPublicClient(), agentId),
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/hooks.test.tsx`
Expected: PASS — 5 passed.

- [ ] **Step 5: Commit**

```bash
git add lib/chain/hooks.ts test/hooks.test.tsx
git commit -m "feat(chain): react-query hooks wrapping reads + event queries"
```

---

### Task 9: AgentProfileCard component

**Files:**
- Create: `components/AgentProfileCard.tsx`
- Test: `test/AgentProfileCard.test.tsx`

- [ ] **Step 1: Write the failing test (props-driven; no chain dependency)**

```typescript
// test/AgentProfileCard.test.tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AgentProfileCard } from "@/components/AgentProfileCard";
import { mockAgentProfile } from "@/lib/fixtures";

describe("AgentProfileCard", () => {
  it("renders bond, score, coverage cap and ERC-8004 identity", () => {
    render(
      <AgentProfileCard
        name="VERA"
        bond={mockAgentProfile.bond}
        score={mockAgentProfile.score}
        coverageCap={mockAgentProfile.coverageCap}
        identityURI={mockAgentProfile.identityURI}
        owner={mockAgentProfile.owner}
      />,
    );
    expect(screen.getByText("VERA")).toBeInTheDocument();
    expect(screen.getByTestId("profile-bond")).toHaveTextContent("5.00");
    expect(screen.getByTestId("profile-score")).toHaveTextContent("74.2%");
    expect(screen.getByTestId("profile-coverage")).toHaveTextContent("2.00");
    expect(screen.getByTestId("profile-identity")).toHaveTextContent(
      "erc8004://mantle/vera",
    );
  });

  it("shows an ERC-8004 badge", () => {
    render(
      <AgentProfileCard
        name="VERA"
        bond={0n}
        score={0n}
        coverageCap={0n}
        identityURI="erc8004://x"
        owner={mockAgentProfile.owner}
      />,
    );
    expect(screen.getByText("ERC-8004")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/AgentProfileCard.test.tsx`
Expected: FAIL — `Cannot find module '@/components/AgentProfileCard'`.

- [ ] **Step 3: Create `components/AgentProfileCard.tsx`**

```typescript
import { weiToToken, scoreToPct, shortHex } from "@/lib/format";
import type { Address } from "@/lib/chain/config";

export interface AgentProfileCardProps {
  name: string;
  bond: bigint;
  score: bigint;
  coverageCap: bigint;
  identityURI: string;
  owner: Address;
}

export function AgentProfileCard(props: AgentProfileCardProps) {
  const { name, bond, score, coverageCap, identityURI, owner } = props;
  return (
    <section
      data-testid="agent-profile-card"
      className="rounded-xl bg-[var(--panel)] p-5 ring-1 ring-white/5"
    >
      <header className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-[var(--text)]">{name}</h2>
        <span className="rounded-full bg-[var(--accent)]/15 px-2 py-0.5 text-xs font-medium text-[var(--accent)]">
          ERC-8004
        </span>
      </header>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-[var(--muted)]">Bonded</dt>
          <dd data-testid="profile-bond" className="font-mono text-[var(--text)]">
            {weiToToken(bond)} MNT
          </dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Reputation</dt>
          <dd
            data-testid="profile-score"
            className="font-mono text-[var(--accent)]"
          >
            {scoreToPct(score)}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Coverage cap</dt>
          <dd
            data-testid="profile-coverage"
            className="font-mono text-[var(--text)]"
          >
            {weiToToken(coverageCap)} MNT
          </dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Owner</dt>
          <dd className="font-mono text-[var(--muted)]">{shortHex(owner)}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[var(--muted)]">Identity</dt>
          <dd
            data-testid="profile-identity"
            className="truncate font-mono text-[var(--text)]"
          >
            {identityURI}
          </dd>
        </div>
      </dl>
    </section>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/AgentProfileCard.test.tsx`
Expected: PASS — 2 passed.

- [ ] **Step 5: Commit**

```bash
git add components/AgentProfileCard.tsx test/AgentProfileCard.test.tsx
git commit -m "feat(ui): AgentProfileCard (bond/score/coverage/ERC-8004)"
```

---

### Task 10: Leaderboard component

**Files:**
- Create: `components/Leaderboard.tsx`
- Test: `test/Leaderboard.test.tsx`

- [ ] **Step 1: Write the failing test**

```typescript
// test/Leaderboard.test.tsx
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { Leaderboard } from "@/components/Leaderboard";
import { mockLeaderboard } from "@/lib/fixtures";

describe("Leaderboard", () => {
  it("renders VERA vs the static buy-and-hold benchmark with PnL", () => {
    render(<Leaderboard rows={mockLeaderboard} />);
    const vera = screen.getByTestId("row-VERA");
    expect(within(vera).getByText("VERA")).toBeInTheDocument();
    expect(within(vera).getByTestId("pnl")).toHaveTextContent("4.80%");
    const bench = screen.getByTestId("row-Buy & Hold (BTC)");
    expect(within(bench).getByTestId("pnl")).toHaveTextContent("6.10%");
  });

  it("renders accountability columns: bonded, score, insured for VERA", () => {
    render(<Leaderboard rows={mockLeaderboard} />);
    const vera = screen.getByTestId("row-VERA");
    expect(within(vera).getByTestId("bonded")).toHaveTextContent("Yes");
    expect(within(vera).getByTestId("score")).toHaveTextContent("74.2%");
    expect(within(vera).getByTestId("insured")).toHaveTextContent("Yes");
  });

  it("shows dashes for non-agent benchmark accountability columns", () => {
    render(<Leaderboard rows={mockLeaderboard} />);
    const bench = screen.getByTestId("row-Buy & Hold (BTC)");
    expect(within(bench).getByTestId("bonded")).toHaveTextContent("No");
    expect(within(bench).getByTestId("score")).toHaveTextContent("—");
    expect(within(bench).getByTestId("insured")).toHaveTextContent("No");
  });

  it("renders negative PnL with a leading minus", () => {
    render(
      <Leaderboard
        rows={[
          { name: "VERA", pnlBps: -250n, bonded: true, score: 600n, insured: true },
        ]}
      />,
    );
    expect(screen.getByTestId("pnl")).toHaveTextContent("-2.50%");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/Leaderboard.test.tsx`
Expected: FAIL — `Cannot find module '@/components/Leaderboard'`.

- [ ] **Step 3: Create `components/Leaderboard.tsx`**

```typescript
import { bpsToPct, scoreToPct } from "@/lib/format";
import type { LeaderboardRow } from "@/lib/fixtures";

export interface LeaderboardProps {
  rows: LeaderboardRow[];
}

function yesNo(v: boolean): "Yes" | "No" {
  return v ? "Yes" : "No";
}

export function Leaderboard({ rows }: LeaderboardProps) {
  return (
    <section
      data-testid="leaderboard"
      className="rounded-xl bg-[var(--panel)] p-5 ring-1 ring-white/5"
    >
      <h2 className="mb-4 text-lg font-semibold">Human vs VERA</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[var(--muted)]">
            <th className="pb-2">Competitor</th>
            <th className="pb-2">PnL</th>
            <th className="pb-2">Bonded</th>
            <th className="pb-2">Score</th>
            <th className="pb-2">Insured</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const pnlPositive = r.pnlBps >= 0n;
            return (
              <tr
                key={r.name}
                data-testid={`row-${r.name}`}
                className="border-t border-white/5"
              >
                <td className="py-2 font-medium">{r.name}</td>
                <td
                  data-testid="pnl"
                  className={`py-2 font-mono ${
                    pnlPositive ? "text-[var(--accent)]" : "text-[var(--danger)]"
                  }`}
                >
                  {bpsToPct(r.pnlBps)}
                </td>
                <td data-testid="bonded" className="py-2">
                  {yesNo(r.bonded)}
                </td>
                <td data-testid="score" className="py-2 font-mono">
                  {r.score === null ? "—" : scoreToPct(r.score)}
                </td>
                <td data-testid="insured" className="py-2">
                  {yesNo(r.insured)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/Leaderboard.test.tsx`
Expected: PASS — 4 passed.

- [ ] **Step 5: Commit**

```bash
git add components/Leaderboard.tsx test/Leaderboard.test.tsx
git commit -m "feat(ui): Leaderboard with accountability columns"
```

---

### Task 11: DecisionFeed component

**Files:**
- Create: `components/DecisionFeed.tsx`
- Test: `test/DecisionFeed.test.tsx`

- [ ] **Step 1: Write the failing test (props-driven; thesis text pre-resolved by caller)**

```typescript
// test/DecisionFeed.test.tsx
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { DecisionFeed } from "@/components/DecisionFeed";
import { mockDecisions, mockThesisByHash } from "@/lib/fixtures";

describe("DecisionFeed", () => {
  it("renders revealed decisions with side, size, leverage and thesis text", () => {
    render(
      <DecisionFeed
        entries={mockDecisions}
        thesisByHash={mockThesisByHash}
      />,
    );
    const row1 = screen.getByTestId("decision-1");
    expect(within(row1).getByTestId("status")).toHaveTextContent("REVEALED");
    expect(within(row1).getByText("LONG")).toBeInTheDocument();
    expect(within(row1).getByTestId("thesis")).toHaveTextContent(
      "reclaimed the 4h demand zone",
    );
  });

  it("renders a committed-only decision as awaiting reveal with no thesis", () => {
    render(
      <DecisionFeed
        entries={mockDecisions}
        thesisByHash={mockThesisByHash}
      />,
    );
    const row3 = screen.getByTestId("decision-3");
    expect(within(row3).getByTestId("status")).toHaveTextContent("COMMITTED");
    expect(within(row3).getByTestId("thesis")).toHaveTextContent(
      /awaiting reveal/i,
    );
  });

  it("falls back to a placeholder when thesis hash is unresolved", () => {
    render(
      <DecisionFeed entries={mockDecisions} thesisByHash={{}} />,
    );
    const row1 = screen.getByTestId("decision-1");
    expect(within(row1).getByTestId("thesis")).toHaveTextContent(
      /resolving thesis/i,
    );
  });

  it("renders newest decision first", () => {
    render(
      <DecisionFeed
        entries={mockDecisions}
        thesisByHash={mockThesisByHash}
      />,
    );
    const ids = screen
      .getAllByTestId(/^decision-/)
      .map((el) => el.getAttribute("data-testid"));
    expect(ids[0]).toBe("decision-4");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/DecisionFeed.test.tsx`
Expected: FAIL — `Cannot find module '@/components/DecisionFeed'`.

- [ ] **Step 3: Create `components/DecisionFeed.tsx`**

```typescript
import { sideLabel, formatTime } from "@/lib/format";
import type { DecisionEntry } from "@/lib/fixtures";

export interface DecisionFeedProps {
  entries: DecisionEntry[];
  // thesisHash -> resolved natural-language text (resolved upstream from IPFS).
  thesisByHash: Record<string, string>;
}

export function DecisionFeed({ entries, thesisByHash }: DecisionFeedProps) {
  const ordered = entries
    .slice()
    .sort((a, b) => Number(b.timestamp - a.timestamp));

  return (
    <section
      data-testid="decision-feed"
      className="rounded-xl bg-[var(--panel)] p-5 ring-1 ring-white/5"
    >
      <h2 className="mb-4 text-lg font-semibold">Decision Feed</h2>
      <ul className="space-y-3">
        {ordered.map((e) => {
          const thesis = e.revealed
            ? e.thesisHash && thesisByHash[e.thesisHash]
              ? thesisByHash[e.thesisHash]
              : "Resolving thesis from IPFS…"
            : "Committed on-chain before outcome — awaiting reveal.";
          return (
            <li
              key={e.commitId.toString()}
              data-testid={`decision-${e.commitId}`}
              className="rounded-lg border border-white/5 p-3"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--muted)]">
                  #{e.commitId.toString()} · {formatTime(e.timestamp)} · mandate v
                  {e.mandateVersion.toString()}
                </span>
                <span
                  data-testid="status"
                  className={`rounded px-2 py-0.5 font-medium ${
                    e.revealed
                      ? "bg-[var(--accent)]/15 text-[var(--accent)]"
                      : "bg-white/10 text-[var(--muted)]"
                  }`}
                >
                  {e.revealed ? "REVEALED" : "COMMITTED"}
                </span>
              </div>
              {e.revealed && e.decision && (
                <div className="mt-2 flex gap-2 font-mono text-sm">
                  <span
                    className={
                      e.decision.side === 0
                        ? "text-[var(--accent)]"
                        : "text-[var(--danger)]"
                    }
                  >
                    {sideLabel(e.decision.side)}
                  </span>
                  <span>{e.decision.sizePct.toString()}% size</span>
                  <span>{e.decision.leverageX.toString()}x</span>
                </div>
              )}
              <p data-testid="thesis" className="mt-2 text-sm text-[var(--text)]">
                {thesis}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/DecisionFeed.test.tsx`
Expected: PASS — 4 passed.

- [ ] **Step 5: Commit**

```bash
git add components/DecisionFeed.tsx test/DecisionFeed.test.tsx
git commit -m "feat(ui): DecisionFeed with commit/reveal + resolved thesis"
```

---

### Task 12: ReputationChart component

**Files:**
- Create: `components/ReputationChart.tsx`
- Test: `test/ReputationChart.test.tsx`

- [ ] **Step 1: Write the failing test (recharts is mocked to a deterministic DOM)**

```typescript
// test/ReputationChart.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";

// recharts renders to <svg> via ResizeObserver which jsdom lacks; mock it to
// a deterministic DOM that asserts the data we pass through.
vi.mock("recharts", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", { "data-testid": "chart" }, children);
  const Line = ({ dataKey }: { dataKey: string }) =>
    React.createElement("div", { "data-testid": "line", "data-key": dataKey });
  const Noop = () => null;
  return {
    ResponsiveContainer: Passthrough,
    LineChart: Passthrough,
    Line,
    XAxis: Noop,
    YAxis: Noop,
    Tooltip: Noop,
    CartesianGrid: Noop,
  };
});

import { ReputationChart } from "@/components/ReputationChart";
import { mockScoreHistory } from "@/lib/fixtures";

describe("ReputationChart", () => {
  it("renders a chart with a score line", () => {
    render(<ReputationChart history={mockScoreHistory} />);
    expect(screen.getByTestId("chart")).toBeInTheDocument();
    expect(screen.getByTestId("line")).toHaveAttribute("data-key", "score");
  });

  it("renders an empty state when there is no history", () => {
    render(<ReputationChart history={[]} />);
    expect(screen.getByTestId("reputation-empty")).toBeInTheDocument();
  });

  it("renders the current score label from the last point", () => {
    render(<ReputationChart history={mockScoreHistory} />);
    expect(screen.getByTestId("current-score")).toHaveTextContent("74.2%");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/ReputationChart.test.tsx`
Expected: FAIL — `Cannot find module '@/components/ReputationChart'`.

- [ ] **Step 3: Create `components/ReputationChart.tsx`**

```typescript
"use client";

import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { scoreToPct, formatTime } from "@/lib/format";
import type { ScorePoint } from "@/lib/fixtures";

export interface ReputationChartProps {
  history: ScorePoint[];
}

export function ReputationChart({ history }: ReputationChartProps) {
  if (history.length === 0) {
    return (
      <section
        data-testid="reputation-empty"
        className="rounded-xl bg-[var(--panel)] p-5 text-sm text-[var(--muted)] ring-1 ring-white/5"
      >
        No reputation history yet.
      </section>
    );
  }

  const last = history[history.length - 1]!;
  const data = history.map((p) => ({
    t: formatTime(p.timestamp),
    score: Number(p.score),
  }));

  return (
    <section className="rounded-xl bg-[var(--panel)] p-5 ring-1 ring-white/5">
      <header className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Reputation</h2>
        <span data-testid="current-score" className="font-mono text-[var(--accent)]">
          {scoreToPct(last.score)}
        </span>
      </header>
      <div className="h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" />
            <XAxis dataKey="t" stroke="#6b7280" fontSize={11} />
            <YAxis domain={[0, 1000]} stroke="#6b7280" fontSize={11} />
            <Tooltip />
            <Line
              type="monotone"
              dataKey="score"
              stroke="#00e5a8"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/ReputationChart.test.tsx`
Expected: PASS — 3 passed.

- [ ] **Step 5: Commit**

```bash
git add components/ReputationChart.tsx test/ReputationChart.test.tsx
git commit -m "feat(ui): ReputationChart from ScoreUpdated history"
```

---

### Task 13: SlashRecoveryTimeline component

**Files:**
- Create: `components/SlashRecoveryTimeline.tsx`
- Test: `test/SlashRecoveryTimeline.test.tsx`

- [ ] **Step 1: Write the failing test**

```typescript
// test/SlashRecoveryTimeline.test.tsx
import { describe, it, expect, within } from "vitest";
import { render, screen } from "@testing-library/react";
import { SlashRecoveryTimeline } from "@/components/SlashRecoveryTimeline";
import { mockTimeline } from "@/lib/fixtures";

describe("SlashRecoveryTimeline", () => {
  it("renders every arc step in order with label and detail", () => {
    render(<SlashRecoveryTimeline steps={mockTimeline} />);
    const items = screen.getAllByTestId(/^timeline-step-/);
    expect(items.map((el) => el.getAttribute("data-kind"))).toEqual([
      "commit",
      "violation",
      "slash",
      "claim",
      "payout",
      "amend",
      "recover",
    ]);
    expect(screen.getByText("Bond slashed")).toBeInTheDocument();
    expect(
      screen.getByText("1.00 MNT slashed by objective rule (no admin)"),
    ).toBeInTheDocument();
  });

  it("marks slash and violation steps as danger and recover as accent", () => {
    render(<SlashRecoveryTimeline steps={mockTimeline} />);
    expect(
      screen.getByTestId("timeline-step-slash").getAttribute("data-tone"),
    ).toBe("danger");
    expect(
      screen.getByTestId("timeline-step-recover").getAttribute("data-tone"),
    ).toBe("accent");
    expect(
      screen.getByTestId("timeline-step-commit").getAttribute("data-tone"),
    ).toBe("neutral");
  });

  it("renders an empty state when there are no steps", () => {
    render(<SlashRecoveryTimeline steps={[]} />);
    expect(screen.getByTestId("timeline-empty")).toBeInTheDocument();
  });
});
```

(Note: `within` import is unused above; the runner ignores unused named imports at runtime. Keep the import line as `import { describe, it, expect } from "vitest";` if your lint config forbids unused imports — adjust freely, behavior is identical.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/SlashRecoveryTimeline.test.tsx`
Expected: FAIL — `Cannot find module '@/components/SlashRecoveryTimeline'`.

- [ ] **Step 3: Create `components/SlashRecoveryTimeline.tsx`**

```typescript
import { formatTime } from "@/lib/format";
import type { TimelineStep, TimelineKind } from "@/lib/fixtures";

export interface SlashRecoveryTimelineProps {
  steps: TimelineStep[];
}

type Tone = "neutral" | "danger" | "accent";

function toneFor(kind: TimelineKind): Tone {
  if (kind === "violation" || kind === "slash") return "danger";
  if (kind === "recover" || kind === "payout") return "accent";
  return "neutral";
}

const dotColor: Record<Tone, string> = {
  neutral: "bg-[var(--muted)]",
  danger: "bg-[var(--danger)]",
  accent: "bg-[var(--accent)]",
};

export function SlashRecoveryTimeline({ steps }: SlashRecoveryTimelineProps) {
  if (steps.length === 0) {
    return (
      <section
        data-testid="timeline-empty"
        className="rounded-xl bg-[var(--panel)] p-5 text-sm text-[var(--muted)] ring-1 ring-white/5"
      >
        No slash/recovery events yet.
      </section>
    );
  }

  const ordered = steps
    .slice()
    .sort((a, b) => Number(a.timestamp - b.timestamp));

  return (
    <section className="rounded-xl bg-[var(--panel)] p-5 ring-1 ring-white/5">
      <h2 className="mb-4 text-lg font-semibold">Slash → Recovery</h2>
      <ol className="relative border-l border-white/10 pl-6">
        {ordered.map((s) => {
          const tone = toneFor(s.kind);
          return (
            <li
              key={s.kind}
              data-testid={`timeline-step-${s.kind}`}
              data-kind={s.kind}
              data-tone={tone}
              className="mb-5 last:mb-0"
            >
              <span
                className={`absolute -left-[7px] mt-1 h-3 w-3 rounded-full ${dotColor[tone]}`}
              />
              <div className="text-xs text-[var(--muted)]">
                {formatTime(s.timestamp)}
              </div>
              <div
                className={`font-medium ${
                  tone === "danger"
                    ? "text-[var(--danger)]"
                    : tone === "accent"
                      ? "text-[var(--accent)]"
                      : "text-[var(--text)]"
                }`}
              >
                {s.label}
              </div>
              <div className="text-sm text-[var(--text)]">{s.detail}</div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/SlashRecoveryTimeline.test.tsx`
Expected: PASS — 3 passed.

- [ ] **Step 5: Commit**

```bash
git add components/SlashRecoveryTimeline.tsx test/SlashRecoveryTimeline.test.tsx
git commit -m "feat(ui): SlashRecoveryTimeline annotated arc"
```

---

### Task 14: App providers (wagmi + react-query)

**Files:**
- Create: `app/providers.tsx`
- Create: `app/layout.tsx`
- Test: `test/providers.test.tsx`

- [ ] **Step 1: Write the failing test (Providers render children + expose a QueryClient)**

```typescript
// test/providers.test.tsx
import { describe, it, expect } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { useQuery } from "@tanstack/react-query";
import { Providers } from "@/app/providers";

function Probe() {
  const q = useQuery({ queryKey: ["probe"], queryFn: async () => "ok" });
  return <div data-testid="probe">{q.data ?? "loading"}</div>;
}

describe("Providers", () => {
  it("renders children", () => {
    render(
      <Providers>
        <span data-testid="child">hello</span>
      </Providers>,
    );
    expect(screen.getByTestId("child")).toHaveTextContent("hello");
  });

  it("provides a working QueryClient context", async () => {
    render(
      <Providers>
        <Probe />
      </Providers>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("probe")).toHaveTextContent("ok"),
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/providers.test.tsx`
Expected: FAIL — `Cannot find module '@/app/providers'`.

- [ ] **Step 3: Create `app/providers.tsx`**

```typescript
"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, createConfig, http } from "wagmi";
import { mantleTestnet } from "@/lib/chain/config";

// === REAL INTEGRATION SEAM: wagmi config talks to Mantle testnet RPC ===
const wagmiConfig = createConfig({
  chains: [mantleTestnet],
  transports: { [mantleTestnet.id]: http() },
});

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { refetchInterval: 8000, staleTime: 4000 },
        },
      }),
  );
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
```

- [ ] **Step 4: Create `app/layout.tsx`**

```typescript
import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/app/providers";

export const metadata: Metadata = {
  title: "VERA — Accountable Trader",
  description: "Live verifiable accountability dashboard on Mantle",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run test/providers.test.tsx`
Expected: PASS — 2 passed. (The wagmi config does not open a connection until a hook needs it, so this stays offline.)

- [ ] **Step 6: Commit**

```bash
git add app/providers.tsx app/layout.tsx test/providers.test.tsx
git commit -m "feat(app): wagmi + react-query providers and root layout"
```

---

### Task 15: Dashboard data composition hook

The page needs all entries shaped for the panels plus resolved thesis text. We build a composition hook so the page stays declarative and the composition is unit-testable offline.

**Files:**
- Create: `lib/chain/dashboard.ts`
- Test: `test/dashboard.test.ts`

- [ ] **Step 1: Write the failing test (pure composition functions over canned inputs)**

```typescript
// test/dashboard.test.ts
import { describe, it, expect, vi, afterEach } from "vitest";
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
  1n: {
    decision: { assetId: "0xbtc" as `0x${string}`, side: 0, sizePct: 20n, leverageX: 3n },
    thesisHash: "0xth1" as `0x${string}`,
    timestamp: 1781180000n,
  },
};

describe("dashboard composition", () => {
  it("buildDecisionEntries merges commits + reveals into DecisionEntry[]", () => {
    const entries = buildDecisionEntries(committed, revealed, {
      1: reveals[1n],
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/dashboard.test.ts`
Expected: FAIL — `Cannot find module '@/lib/chain/dashboard'`.

- [ ] **Step 3: Create `lib/chain/dashboard.ts`**

```typescript
import { resolveThesis } from "@/lib/chain/ipfs";
import type {
  DecisionEntry,
  Decision,
  TimelineStep,
} from "@/lib/fixtures";
import type {
  CommittedLog,
  RevealedLog,
  ViolationLog,
  SlashedLog,
  ClaimFiledLog,
  AmendedLog,
} from "@/lib/chain/events";
import { weiToToken } from "@/lib/format";

// Per-commit reveal payload fetched via DecisionLog.getReveal + getCommit timestamp.
export interface RevealDetail {
  decision: Decision;
  thesisHash: `0x${string}`;
  timestamp: bigint;
}

export function buildDecisionEntries(
  committed: CommittedLog[],
  revealed: RevealedLog[],
  reveals: Record<string, RevealDetail | undefined>,
): DecisionEntry[] {
  const revealedIds = new Set(revealed.map((r) => r.commitId.toString()));
  return committed.map((c) => {
    const id = c.commitId.toString();
    const detail = reveals[id];
    const isRevealed = revealedIds.has(id) && !!detail;
    return {
      commitId: c.commitId,
      agentId: c.agentId,
      mandateVersion: c.mandateVersion,
      timestamp: detail?.timestamp ?? 0n,
      revealed: isRevealed,
      decision: isRevealed ? detail!.decision : undefined,
      thesisHash: isRevealed ? detail!.thesisHash : undefined,
    };
  });
}

export interface PayoutInput {
  claimId: bigint;
  amount: bigint;
  timestamp: bigint;
}

export interface TimelineInput {
  committed: CommittedLog[];
  violations: (ViolationLog & { timestamp: bigint })[];
  slashes: (SlashedLog & { timestamp: bigint })[];
  claimsFiled: (ClaimFiledLog & { timestamp: bigint })[];
  payouts: PayoutInput[];
  amendments: (AmendedLog & { timestamp: bigint })[];
  recoveredScore: { score: bigint; timestamp: bigint } | null;
  firstCommitTimestamp: bigint;
}

export function buildTimeline(input: TimelineInput): TimelineStep[] {
  const steps: TimelineStep[] = [];

  steps.push({
    kind: "commit",
    label: "Decision committed",
    detail: "Decision committed on-chain before outcome was known.",
    timestamp: input.firstCommitTimestamp,
  });

  const v = input.violations[0];
  if (v) {
    steps.push({
      kind: "violation",
      label: "Mandate violation detected",
      detail: `commit #${v.commitId.toString()} breached its own published mandate.`,
      timestamp: v.timestamp,
    });
  }

  const s = input.slashes[0];
  if (s) {
    steps.push({
      kind: "slash",
      label: "Bond slashed",
      detail: `${weiToToken(s.amount)} MNT slashed by objective rule (no admin).`,
      timestamp: s.timestamp,
    });
  }

  const c = input.claimsFiled[0];
  if (c) {
    steps.push({
      kind: "claim",
      label: "Insurance claim filed",
      detail: `claim #${c.claimId.toString()} — ${weiToToken(c.amount)} MNT.`,
      timestamp: c.timestamp,
    });
  }

  const p = input.payouts[0];
  if (p) {
    steps.push({
      kind: "payout",
      label: "Payout sent",
      detail: `${weiToToken(p.amount)} MNT paid to delegator from InsurancePool.`,
      timestamp: p.timestamp,
    });
  }

  const a = input.amendments[0];
  if (a) {
    steps.push({
      kind: "amend",
      label: "Strategy amended",
      detail: `mandate v${a.newVersion.toString()} published with on-chain post-mortem.`,
      timestamp: a.timestamp,
    });
  }

  if (input.recoveredScore) {
    steps.push({
      kind: "recover",
      label: "Reputation recovered",
      detail: "Verified win after correction — reputation recovering on-chain.",
      timestamp: input.recoveredScore.timestamp,
    });
  }

  return steps;
}

export async function resolveAllTheses(
  hashes: string[],
): Promise<Record<string, string>> {
  const unique = Array.from(new Set(hashes));
  const entries = await Promise.all(
    unique.map(async (h) => [h, await resolveThesis(h)] as const),
  );
  return Object.fromEntries(entries);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/dashboard.test.ts`
Expected: PASS — 3 passed.

- [ ] **Step 5: Commit**

```bash
git add lib/chain/dashboard.ts test/dashboard.test.ts
git commit -m "feat(chain): pure dashboard composition (entries/timeline/thesis)"
```

---

### Task 16: Main dashboard page (offline render with fixtures)

The page is a client component. For deterministic offline rendering AND for tests, it accepts an optional `data` prop; when omitted it falls back to fixtures (so the page renders fully even before the chain is wired). The real-chain wiring (calling the hooks) is the integration seam, exercised in Task 18.

**Files:**
- Create: `app/page.tsx`
- Create: `components/Dashboard.tsx`
- Test: `test/Dashboard.test.tsx`

- [ ] **Step 1: Write the failing test (renders every panel from fixtures)**

```typescript
// test/Dashboard.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";

vi.mock("recharts", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", { "data-testid": "chart" }, children);
  const Noop = () => null;
  return {
    ResponsiveContainer: Passthrough,
    LineChart: Passthrough,
    Line: () => React.createElement("div", { "data-testid": "line", "data-key": "score" }),
    XAxis: Noop,
    YAxis: Noop,
    Tooltip: Noop,
    CartesianGrid: Noop,
  };
});

import { Dashboard } from "@/components/Dashboard";

describe("Dashboard", () => {
  it("renders all five panels from default fixtures", () => {
    render(<Dashboard />);
    expect(screen.getByTestId("agent-profile-card")).toBeInTheDocument();
    expect(screen.getByTestId("leaderboard")).toBeInTheDocument();
    expect(screen.getByTestId("decision-feed")).toBeInTheDocument();
    expect(screen.getByTestId("current-score")).toBeInTheDocument();
    expect(screen.getByTestId("timeline-step-slash")).toBeInTheDocument();
  });

  it("shows the VERA name and the buy-and-hold benchmark", () => {
    render(<Dashboard />);
    expect(screen.getAllByText("VERA").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Buy & Hold (BTC)")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/Dashboard.test.tsx`
Expected: FAIL — `Cannot find module '@/components/Dashboard'`.

- [ ] **Step 3: Create `components/Dashboard.tsx`**

```typescript
"use client";

import { AgentProfileCard } from "@/components/AgentProfileCard";
import { Leaderboard } from "@/components/Leaderboard";
import { DecisionFeed } from "@/components/DecisionFeed";
import { ReputationChart } from "@/components/ReputationChart";
import { SlashRecoveryTimeline } from "@/components/SlashRecoveryTimeline";
import {
  mockAgentProfile,
  mockLeaderboard,
  mockDecisions,
  mockThesisByHash,
  mockScoreHistory,
  mockTimeline,
  type LeaderboardRow,
  type DecisionEntry,
  type ScorePoint,
  type TimelineStep,
  type AgentProfile,
} from "@/lib/fixtures";

export interface DashboardData {
  profile: AgentProfile;
  leaderboard: LeaderboardRow[];
  decisions: DecisionEntry[];
  thesisByHash: Record<string, string>;
  scoreHistory: ScorePoint[];
  timeline: TimelineStep[];
}

const FALLBACK: DashboardData = {
  profile: mockAgentProfile,
  leaderboard: mockLeaderboard,
  decisions: mockDecisions,
  thesisByHash: mockThesisByHash,
  scoreHistory: mockScoreHistory,
  timeline: mockTimeline,
};

export interface DashboardProps {
  data?: DashboardData;
}

export function Dashboard({ data = FALLBACK }: DashboardProps) {
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">
          VERA — The Accountable Trader
        </h1>
        <span className="text-sm text-[var(--muted)]">Mantle Testnet · Live</span>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <AgentProfileCard
            name="VERA"
            bond={data.profile.bond}
            score={data.profile.score}
            coverageCap={data.profile.coverageCap}
            identityURI={data.profile.identityURI}
            owner={data.profile.owner}
          />
        </div>
        <div className="lg:col-span-2">
          <Leaderboard rows={data.leaderboard} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <DecisionFeed
          entries={data.decisions}
          thesisByHash={data.thesisByHash}
        />
        <div className="space-y-6">
          <ReputationChart history={data.scoreHistory} />
          <SlashRecoveryTimeline steps={data.timeline} />
        </div>
      </div>
    </main>
  );
}
```

- [ ] **Step 4: Create `app/page.tsx`**

```typescript
import { Dashboard } from "@/components/Dashboard";

export default function Page() {
  // MVP renders from fixtures by default. Task 18 wires the live hook data
  // (useDashboardData) here behind the real-RPC seam.
  return <Dashboard />;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run test/Dashboard.test.tsx`
Expected: PASS — 2 passed.

- [ ] **Step 6: Commit**

```bash
git add app/page.tsx components/Dashboard.tsx test/Dashboard.test.tsx
git commit -m "feat(app): main dashboard composing all panels (fixtures fallback)"
```

---

### Task 17: Live-stream overlay route (OBS-friendly)

**Files:**
- Create: `components/Overlay.tsx`
- Create: `app/overlay/page.tsx`
- Test: `test/Overlay.test.tsx`

- [ ] **Step 1: Write the failing test**

```typescript
// test/Overlay.test.tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Overlay } from "@/components/Overlay";
import { mockAgentProfile, mockLeaderboard, mockDecisions, mockThesisByHash } from "@/lib/fixtures";

describe("Overlay", () => {
  it("renders a compact bar with VERA score, bond and live PnL", () => {
    render(
      <Overlay
        score={mockAgentProfile.score}
        bond={mockAgentProfile.bond}
        coverageCap={mockAgentProfile.coverageCap}
        leaderboard={mockLeaderboard}
        latest={mockDecisions.find((d) => d.revealed)!}
        thesisByHash={mockThesisByHash}
      />,
    );
    expect(screen.getByTestId("overlay-root")).toBeInTheDocument();
    expect(screen.getByTestId("overlay-score")).toHaveTextContent("74.2%");
    expect(screen.getByTestId("overlay-bond")).toHaveTextContent("5.00");
    expect(screen.getByTestId("overlay-vera-pnl")).toHaveTextContent("4.80%");
    expect(screen.getByTestId("overlay-bench-pnl")).toHaveTextContent("6.10%");
  });

  it("renders the latest revealed thesis snippet", () => {
    render(
      <Overlay
        score={mockAgentProfile.score}
        bond={mockAgentProfile.bond}
        coverageCap={mockAgentProfile.coverageCap}
        leaderboard={mockLeaderboard}
        latest={mockDecisions.find((d) => d.revealed)!}
        thesisByHash={mockThesisByHash}
      />,
    );
    expect(screen.getByTestId("overlay-thesis")).toHaveTextContent(
      "reclaimed the 4h demand zone",
    );
  });

  it("has a transparent background class for OBS keying", () => {
    render(
      <Overlay
        score={0n}
        bond={0n}
        coverageCap={0n}
        leaderboard={mockLeaderboard}
        latest={null}
        thesisByHash={{}}
      />,
    );
    expect(screen.getByTestId("overlay-root").className).toContain(
      "bg-transparent",
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/Overlay.test.tsx`
Expected: FAIL — `Cannot find module '@/components/Overlay'`.

- [ ] **Step 3: Create `components/Overlay.tsx`**

```typescript
import { scoreToPct, weiToToken, bpsToPct, sideLabel } from "@/lib/format";
import type { DecisionEntry, LeaderboardRow } from "@/lib/fixtures";

export interface OverlayProps {
  score: bigint;
  bond: bigint;
  coverageCap: bigint;
  leaderboard: LeaderboardRow[];
  latest: DecisionEntry | null;
  thesisByHash: Record<string, string>;
}

export function Overlay(props: OverlayProps) {
  const { score, bond, coverageCap, leaderboard, latest, thesisByHash } = props;
  const vera = leaderboard.find((r) => r.name === "VERA");
  const bench = leaderboard.find((r) => r.name !== "VERA");
  const thesis =
    latest?.revealed && latest.thesisHash
      ? (thesisByHash[latest.thesisHash] ?? "Resolving thesis…")
      : "Awaiting next decision…";

  return (
    <div
      data-testid="overlay-root"
      className="flex w-full items-stretch gap-3 bg-transparent p-3 font-mono text-sm text-white"
    >
      <div className="rounded-lg bg-black/70 px-4 py-2 backdrop-blur">
        <div className="text-[10px] uppercase tracking-widest text-[var(--accent)]">
          VERA
        </div>
        <div className="flex gap-4">
          <span>
            score{" "}
            <b data-testid="overlay-score" className="text-[var(--accent)]">
              {scoreToPct(score)}
            </b>
          </span>
          <span>
            bonded <b data-testid="overlay-bond">{weiToToken(bond)} MNT</b>
          </span>
          <span>
            insured <b>{weiToToken(coverageCap)} MNT</b>
          </span>
        </div>
      </div>

      <div className="rounded-lg bg-black/70 px-4 py-2 backdrop-blur">
        <div className="text-[10px] uppercase tracking-widest text-[var(--muted)]">
          PnL — Human vs VERA
        </div>
        <div className="flex gap-4">
          <span>
            VERA{" "}
            <b
              data-testid="overlay-vera-pnl"
              className={
                (vera?.pnlBps ?? 0n) >= 0n
                  ? "text-[var(--accent)]"
                  : "text-[var(--danger)]"
              }
            >
              {vera ? bpsToPct(vera.pnlBps) : "—"}
            </b>
          </span>
          <span>
            {bench?.name ?? "Benchmark"}{" "}
            <b data-testid="overlay-bench-pnl">
              {bench ? bpsToPct(bench.pnlBps) : "—"}
            </b>
          </span>
        </div>
      </div>

      <div className="flex-1 rounded-lg bg-black/70 px-4 py-2 backdrop-blur">
        <div className="text-[10px] uppercase tracking-widest text-[var(--muted)]">
          {latest?.revealed && latest.decision
            ? `${sideLabel(latest.decision.side)} ${latest.decision.leverageX}x · ${latest.decision.sizePct}% size`
            : "Latest thesis"}
        </div>
        <div data-testid="overlay-thesis" className="truncate">
          {thesis}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Create `app/overlay/page.tsx`**

```typescript
import { Overlay } from "@/components/Overlay";
import {
  mockAgentProfile,
  mockLeaderboard,
  mockDecisions,
  mockThesisByHash,
} from "@/lib/fixtures";

export default function OverlayPage() {
  // MVP renders from fixtures; Task 18 swaps to live hook data behind the seam.
  const latest =
    mockDecisions.filter((d) => d.revealed).sort((a, b) =>
      Number(b.timestamp - a.timestamp),
    )[0] ?? null;

  return (
    <Overlay
      score={mockAgentProfile.score}
      bond={mockAgentProfile.bond}
      coverageCap={mockAgentProfile.coverageCap}
      leaderboard={mockLeaderboard}
      latest={latest}
      thesisByHash={mockThesisByHash}
    />
  );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run test/Overlay.test.tsx`
Expected: PASS — 3 passed.

- [ ] **Step 6: Commit**

```bash
git add components/Overlay.tsx app/overlay/page.tsx test/Overlay.test.tsx
git commit -m "feat(app): OBS-friendly overlay route (transparent, compact)"
```

---

### Task 18: Live data hook wiring (real-chain seam) + integration test

This composes the chain hooks + DecisionLog per-commit reveal reads + IPFS resolution into the `DashboardData` the page needs. The hook calls the real seams in production; the test injects a fake viem client + fake IPFS fetcher so it stays offline and deterministic.

**Files:**
- Create: `lib/chain/useDashboardData.ts`
- Modify: `app/page.tsx`
- Modify: `app/overlay/page.tsx`
- Test: `test/useDashboardData.test.tsx`

- [ ] **Step 1: Write the failing integration test (fake viem client + fake IPFS)**

```typescript
// test/useDashboardData.test.tsx
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import React, { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { __setPublicClientForTest } from "@/lib/chain/client";
import { __setThesisFetcherForTest } from "@/lib/chain/ipfs";
import { useDashboardData } from "@/lib/chain/useDashboardData";
import { VERA_AGENT_ID } from "@/lib/fixtures";

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const BTC =
  "0x4254430000000000000000000000000000000000000000000000000000000000";

beforeEach(() => {
  __setThesisFetcherForTest(async (h: string) => `live thesis ${h}`);
  __setPublicClientForTest({
    readContract: vi.fn(async (args: { functionName: string; args?: unknown[] }) => {
      switch (args.functionName) {
        case "getAgentProfile":
          return [5000000000000000000n, 742n, 0n, 2000000000000000000n, "erc8004://mantle/vera"];
        case "scoreOf":
          return 742n;
        case "ownerOf":
          return "0x00000000000000000000000000000000000000aB";
        case "getCommit":
          // (agentId, commitHash, mandateVersion, revealed, timestamp)
          return [VERA_AGENT_ID, "0xcc", 1n, true, 1781180000n];
        case "getReveal":
          // (Decision d, thesisHash)
          return [
            { assetId: BTC, side: 0, sizePct: 20n, leverageX: 3n },
            "0xth1",
          ];
        case "poolBalance":
          return 9000000000000000000n;
        default:
          throw new Error(`unexpected fn ${args.functionName}`);
      }
    }),
    getLogs: vi.fn(async (args: { event: { name: string } }) => {
      switch (args.event.name) {
        case "DecisionCommitted":
          return [
            { args: { commitId: 1n, agentId: VERA_AGENT_ID, commitHash: "0xcc", mandateVersion: 1n }, blockNumber: 10n },
          ];
        case "DecisionRevealed":
          return [
            { args: { commitId: 1n, agentId: VERA_AGENT_ID, thesisHash: "0xth1" }, blockNumber: 11n },
          ];
        case "ScoreUpdated":
          return [
            { args: { agentId: VERA_AGENT_ID, newScore: 700n }, blockNumber: 9n },
            { args: { agentId: VERA_AGENT_ID, newScore: 742n }, blockNumber: 12n },
          ];
        case "ViolationDetected":
          return [{ args: { commitId: 2n, agentId: VERA_AGENT_ID, reasonHash: "0xr" }, blockNumber: 8n }];
        case "Slashed":
          return [{ args: { agentId: VERA_AGENT_ID, amount: 1000000000000000000n, reasonHash: "0xr" }, blockNumber: 8n }];
        case "ClaimFiled":
          return [{ args: { claimId: 1n, agentId: VERA_AGENT_ID, amount: 800000000000000000n, evidenceHash: "0xe" }, blockNumber: 8n }];
        case "ClaimResolved":
          return [{ args: { claimId: 1n, approved: true }, blockNumber: 8n }];
        case "PayoutSent":
          return [{ args: { claimId: 1n, agentId: VERA_AGENT_ID, amount: 800000000000000000n }, blockNumber: 8n }];
        case "StrategyAmended":
          return [{ args: { agentId: VERA_AGENT_ID, newVersion: 2n, postmortemURI: "ipfs://pm" }, blockNumber: 8n }];
        default:
          throw new Error(`unexpected event ${args.event.name}`);
      }
    }),
  } as never);
});

afterEach(() => {
  __setPublicClientForTest(null);
  __setThesisFetcherForTest(null);
});

describe("useDashboardData", () => {
  it("assembles the full DashboardData from chain + IPFS seams", async () => {
    const { result } = renderHook(() => useDashboardData(VERA_AGENT_ID), {
      wrapper,
    });
    await waitFor(() => expect(result.current.data).toBeTruthy());
    const d = result.current.data!;
    expect(d.profile.score).toBe(742n);
    expect(d.profile.identityURI).toBe("erc8004://mantle/vera");
    expect(d.scoreHistory.map((p) => p.score)).toEqual([700n, 742n]);
    const revealed = d.decisions.find((x) => x.commitId === 1n)!;
    expect(revealed.revealed).toBe(true);
    expect(revealed.decision?.leverageX).toBe(3n);
    expect(d.thesisByHash["0xth1"]).toBe("live thesis 0xth1");
    expect(d.timeline.map((s) => s.kind)).toEqual([
      "commit",
      "violation",
      "slash",
      "claim",
      "payout",
      "amend",
      "recover",
    ]);
    // VERA leaderboard row reflects bonded/score/insured
    const vera = d.leaderboard.find((r) => r.name === "VERA")!;
    expect(vera.bonded).toBe(true);
    expect(vera.score).toBe(742n);
    expect(vera.insured).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/useDashboardData.test.tsx`
Expected: FAIL — `Cannot find module '@/lib/chain/useDashboardData'`.

- [ ] **Step 3: Create `lib/chain/useDashboardData.ts`**

```typescript
"use client";

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { getPublicClient } from "@/lib/chain/client";
import { CONTRACTS, type Address } from "@/lib/chain/config";
import { decisionLogAbi, identityAbi, insurancePoolAbi } from "@/lib/chain/abi";
import { readAgentProfile, readPoolBalance } from "@/lib/chain/reads";
import {
  queryDecisionCommitted,
  queryDecisionRevealed,
  queryScoreUpdated,
  queryViolationDetected,
  querySlashed,
  queryClaimFiled,
  queryStrategyAmended,
} from "@/lib/chain/events";
import {
  buildDecisionEntries,
  buildTimeline,
  resolveAllTheses,
  type RevealDetail,
  type PayoutInput,
} from "@/lib/chain/dashboard";
import type { DashboardData } from "@/components/Dashboard";
import type { LeaderboardRow } from "@/lib/fixtures";

// Static buy-and-hold benchmark (spec §15 recommendation: static for MVP).
const STATIC_BENCHMARK: LeaderboardRow = {
  name: "Buy & Hold (BTC)",
  pnlBps: 610n,
  bonded: false,
  score: null,
  insured: false,
};

// VERA realized PnL (bps) for the leaderboard. MVP: derived off-chain by the
// runtime and surfaced via env; falls back to a demo value.
const VERA_PNL_BPS = ((): bigint => {
  const v = process.env.NEXT_PUBLIC_VERA_PNL_BPS;
  return v ? BigInt(v) : 480n;
})();

async function getCommitTimestamp(
  client: ReturnType<typeof getPublicClient>,
  commitId: bigint,
): Promise<bigint> {
  const res = (await client.readContract({
    address: CONTRACTS.decisionLog as Address,
    abi: decisionLogAbi,
    functionName: "getCommit",
    args: [commitId],
  })) as [`0x${string}`, `0x${string}`, bigint, boolean, bigint];
  return res[4]; // timestamp
}

async function getRevealDetail(
  client: ReturnType<typeof getPublicClient>,
  commitId: bigint,
  timestamp: bigint,
): Promise<RevealDetail> {
  const res = (await client.readContract({
    address: CONTRACTS.decisionLog as Address,
    abi: decisionLogAbi,
    functionName: "getReveal",
    args: [commitId],
  })) as [
    { assetId: `0x${string}`; side: number; sizePct: bigint; leverageX: bigint },
    `0x${string}`,
  ];
  return {
    decision: {
      assetId: res[0].assetId,
      side: Number(res[0].side),
      sizePct: res[0].sizePct,
      leverageX: res[0].leverageX,
    },
    thesisHash: res[1],
    timestamp,
  };
}

export function useDashboardData(
  agentId: `0x${string}`,
): UseQueryResult<DashboardData> {
  return useQuery({
    queryKey: ["dashboardData", agentId],
    queryFn: async (): Promise<DashboardData> => {
      const client = getPublicClient();

      const [
        profileRead,
        owner,
        poolBalance,
        committed,
        revealed,
        scoreLogs,
        violations,
        slashes,
        claimsFiled,
        amendments,
      ] = await Promise.all([
        readAgentProfile(client, agentId),
        client.readContract({
          address: CONTRACTS.identity as Address,
          abi: identityAbi,
          functionName: "ownerOf",
          args: [agentId],
        }) as Promise<Address>,
        readPoolBalance(client),
        queryDecisionCommitted(client, agentId),
        queryDecisionRevealed(client, agentId),
        queryScoreUpdated(client, agentId),
        queryViolationDetected(client, agentId),
        querySlashed(client, agentId),
        queryClaimFiled(client, agentId),
        queryStrategyAmended(client, agentId),
      ]);

      // Per-commit timestamp + reveal detail.
      const timestampById = new Map<string, bigint>();
      await Promise.all(
        committed.map(async (c) => {
          timestampById.set(
            c.commitId.toString(),
            await getCommitTimestamp(client, c.commitId),
          );
        }),
      );

      const revealedIds = new Set(revealed.map((r) => r.commitId.toString()));
      const reveals: Record<string, RevealDetail | undefined> = {};
      await Promise.all(
        committed
          .filter((c) => revealedIds.has(c.commitId.toString()))
          .map(async (c) => {
            const ts = timestampById.get(c.commitId.toString()) ?? 0n;
            reveals[c.commitId.toString()] = await getRevealDetail(
              client,
              c.commitId,
              ts,
            );
          }),
      );

      // Attach commit timestamps so committed-only entries still sort correctly.
      const committedWithTs = committed.map((c) => ({
        ...c,
      }));
      const decisions = buildDecisionEntries(
        committedWithTs,
        revealed,
        reveals,
      ).map((e) => ({
        ...e,
        timestamp:
          e.timestamp !== 0n
            ? e.timestamp
            : (timestampById.get(e.commitId.toString()) ?? 0n),
      }));

      // Resolve theses from IPFS for revealed entries.
      const thesisHashes = decisions
        .filter((d) => d.revealed && d.thesisHash)
        .map((d) => d.thesisHash as string);
      const thesisByHash = await resolveAllTheses(thesisHashes);

      // Score history sorted by block.
      const scoreHistory = scoreLogs
        .slice()
        .sort((a, b) => Number(a.blockNumber - b.blockNumber))
        .map((l) => ({ timestamp: l.blockNumber, score: l.newScore }));

      // Payouts via PayoutSent logs.
      const payoutLogs = (await client.getLogs({
        address: CONTRACTS.insurancePool as Address,
        abi: insurancePoolAbi,
        eventName: "PayoutSent",
        args: { agentId },
        fromBlock: 0n,
        toBlock: "latest",
      } as never)) as never[];
      const payouts: PayoutInput[] = (payoutLogs as any[]).map((l) => ({
        claimId: l.args.claimId,
        amount: l.args.amount,
        timestamp: l.blockNumber,
      }));

      const firstCommitTs =
        committed.length > 0
          ? (timestampById.get(committed[0]!.commitId.toString()) ?? 0n)
          : 0n;

      const timeline = buildTimeline({
        committed: committedWithTs,
        violations: violations.map((v) => ({ ...v, timestamp: v.blockNumber })),
        slashes: slashes.map((s) => ({ ...s, timestamp: s.blockNumber })),
        claimsFiled: claimsFiled.map((c) => ({ ...c, timestamp: c.blockNumber })),
        payouts,
        amendments: amendments.map((a) => ({ ...a, timestamp: a.blockNumber })),
        recoveredScore:
          scoreHistory.length > 0
            ? scoreHistory[scoreHistory.length - 1]!
            : null,
        firstCommitTimestamp: firstCommitTs,
      });

      const leaderboard: LeaderboardRow[] = [
        {
          name: "VERA",
          pnlBps: VERA_PNL_BPS,
          bonded: profileRead.bond > 0n,
          score: profileRead.score,
          insured: profileRead.coverageCap > 0n,
        },
        STATIC_BENCHMARK,
      ];

      return {
        profile: {
          bond: profileRead.bond,
          score: profileRead.score,
          activeClaimsCount: profileRead.activeClaimsCount,
          coverageCap: profileRead.coverageCap,
          identityURI: profileRead.identityURI,
          owner,
        },
        leaderboard,
        decisions,
        thesisByHash,
        scoreHistory,
        timeline,
        // poolBalance is surfaced for completeness; the page reads what it needs.
      } as DashboardData & { /* poolBalance available via reads if needed */ };
    },
  });
}

export const __unusedPoolBalanceMarker = readPoolBalance; // keep import referenced
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/useDashboardData.test.tsx`
Expected: PASS — 1 passed.

- [ ] **Step 5: Wire the live hook into the page behind a client boundary**

Replace `app/page.tsx` with a thin client wrapper that uses the live hook and falls back to fixtures while loading.

```typescript
// app/page.tsx
"use client";

import { Dashboard } from "@/components/Dashboard";
import { useDashboardData } from "@/lib/chain/useDashboardData";
import { VERA_AGENT_ID } from "@/lib/fixtures";

export default function Page() {
  // === REAL INTEGRATION SEAM: live chain reads via useDashboardData ===
  const { data } = useDashboardData(VERA_AGENT_ID);
  // While loading or if RPC is unreachable, Dashboard renders fixtures.
  return <Dashboard data={data} />;
}
```

Replace `app/overlay/page.tsx` similarly.

```typescript
// app/overlay/page.tsx
"use client";

import { Overlay } from "@/components/Overlay";
import { useDashboardData } from "@/lib/chain/useDashboardData";
import {
  VERA_AGENT_ID,
  mockAgentProfile,
  mockLeaderboard,
  mockDecisions,
  mockThesisByHash,
} from "@/lib/fixtures";

export default function OverlayPage() {
  // === REAL INTEGRATION SEAM: live chain reads via useDashboardData ===
  const { data } = useDashboardData(VERA_AGENT_ID);

  const profile = data?.profile ?? mockAgentProfile;
  const leaderboard = data?.leaderboard ?? mockLeaderboard;
  const decisions = data?.decisions ?? mockDecisions;
  const thesisByHash = data?.thesisByHash ?? mockThesisByHash;
  const latest =
    decisions
      .filter((d) => d.revealed)
      .slice()
      .sort((a, b) => Number(b.timestamp - a.timestamp))[0] ?? null;

  return (
    <Overlay
      score={profile.score}
      bond={profile.bond}
      coverageCap={profile.coverageCap}
      leaderboard={leaderboard}
      latest={latest}
      thesisByHash={thesisByHash}
    />
  );
}
```

Note on the `Dashboard data={data}` call: `Dashboard`'s prop is `data?: DashboardData`, and when `data` is `undefined` it uses the fixtures fallback (Task 16). This keeps the page fully rendered while the query resolves.

- [ ] **Step 6: Re-run the page + overlay component tests to confirm no regression**

Run: `npx vitest run test/Dashboard.test.tsx test/Overlay.test.tsx test/useDashboardData.test.tsx`
Expected: PASS — all green. (`Dashboard.test.tsx` and `Overlay.test.tsx` import the components directly, not the pages, so they remain offline.)

- [ ] **Step 7: Commit**

```bash
git add lib/chain/useDashboardData.ts app/page.tsx app/overlay/page.tsx test/useDashboardData.test.tsx
git commit -m "feat(app): live useDashboardData hook wiring chain + IPFS seams"
```

---

### Task 19: Full suite green + build sanity

**Files:**
- Test: all of `test/`

- [ ] **Step 1: Run the full test suite**

Run: `npx vitest run`
Expected: PASS — all test files green (smoke, abi, seams, format, fixtures, reads, events, hooks, AgentProfileCard, Leaderboard, DecisionFeed, ReputationChart, SlashRecoveryTimeline, providers, dashboard, Dashboard, Overlay, useDashboardData).

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no type errors. If `tsc` flags the `as never` bridges in `events.ts`/`useDashboardData.ts`, that is expected viem generic-narrowing friction — they are intentional and type-safe at the call boundary; leave them.

- [ ] **Step 3: Production build sanity (Next.js)**

Run: `npx next build`
Expected: build succeeds; routes `/` and `/overlay` compile. (Requires deps installed; this is the only step that may touch the network for font/telemetry — set `NEXT_TELEMETRY_DISABLED=1` to keep it offline.)

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "test: full suite green + build sanity for vera dashboard"
```

---

## Known Integration Points / MVP simplifications

These are the only places real external services are touched. Everything else renders and tests fully offline against fixtures/fakes.

1. **Mantle testnet RPC (`lib/chain/client.ts` → `getPublicClient()`).** The single real-RPC seam. Production reads `NEXT_PUBLIC_MANTLE_RPC_URL` (default `https://rpc.sepolia.mantle.xyz`, chain id 5003). Tests inject a fake viem client via `__setPublicClientForTest`. The wagmi provider (`app/providers.tsx`) uses the same chain/transport.

2. **Contract addresses (`lib/chain/config.ts → CONTRACTS`).** Populated from `NEXT_PUBLIC_*_ADDR` env vars set after Plan 1 deploys the 8 contracts. Until then they default to the zero address; the dashboard still renders because every page falls back to fixtures while the live query is pending/erroring.

3. **IPFS thesis/post-mortem resolution (`lib/chain/ipfs.ts → resolveThesis()`).** The single real-IPFS seam. Production fetches `NEXT_PUBLIC_IPFS_GATEWAY + thesisHash` (default `https://ipfs.io/ipfs/`). On failure it returns a graceful "Thesis unavailable" string. Tests inject a fake fetcher via `__setThesisFetcherForTest`. MVP simplification: `thesisHash` is treated as the CID path segment; a CID↔hash indirection layer is a post-MVP refinement.

4. **ERC-8004 identity (`identityAbi`, `useDashboardData` `ownerOf`/`identityURI`).** Spec §9/§15 allow a mock registry in the MVP. The dashboard reads `ownerOf` and the `identityURI` returned by `getAgentProfile`; if the registry address is unverified at demo time, point `NEXT_PUBLIC_IDENTITY_ADDR` at the mock identity contract from Plan 1.

5. **VERA realized PnL for the leaderboard (`NEXT_PUBLIC_VERA_PNL_BPS`).** MVP simplification: VERA's PnL is computed off-chain by the Plan 2 runtime (from Bybit fills) and surfaced via env, since fills are CEX-off-chain (spec §8 "semi-trusted"). The static buy-and-hold benchmark is hardcoded (spec §15 recommendation). Roadmap: pipe realized PnL from `recordOutcome` evidence on-chain.

6. **Event `fromBlock` (`NEXT_PUBLIC_DEPLOY_BLOCK`).** Set to the deployment block to bound `getLogs` range on Mantle; defaults to `0n`. For a long-running testnet, set this to avoid scanning genesis.

7. **Live refresh.** `app/providers.tsx` sets `refetchInterval: 8000ms`. For true push during the live-stream, the roadmap swaps polling for a viem `watchEvent`/websocket transport — out of scope for the MVP, which uses interval polling that is deterministic and offline-testable.

8. **zkTLS roadmap (spec §8).** Bybit fill proofs remain semi-trusted in the MVP; the dashboard does not claim trustless fills. The decision *commit-before-outcome* (DecisionLog) is the trustless part the UI emphasizes. zkTLS/TLSNotary fill proofs and fully on-chain mandate checks (spec §5/§11) are roadmap items the dashboard would later surface as an extra "fill verified" badge.

9. **`next build` network touch (Task 19 Step 3).** The only build-time network access is Next telemetry/font fetch; set `NEXT_TELEMETRY_DISABLED=1` and avoid `next/font` remote fonts to keep the build offline. All vitest runs are fully offline.
