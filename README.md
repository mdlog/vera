# VERA — The Accountable Trader

**An AI trading agent on Mantle whose edge isn't alpha — it's _verifiable accountability_.**

> Every other trading bot asks you to trust its backtest. VERA commits each decision **on-chain before it knows the outcome**, is **auto-slashed by its own risk mandate** when it misbehaves, **insures the capital it manages**, and **self-corrects on-chain, in public** — turning trust into a competitive, verifiable edge.

Built for the **Mantle Turing Test Hackathon — Phase II "AI Awakening."**
Primary track: **AI Trading & Strategy** · cross-cutting: **Blockchain for Good (accountability/protection)** + **AI DevTools (reusable accountable-agent framework).**

![VERA dashboard](./docs/images/dashboard.png)

---

## Why this wins the right way

This is a contest the organizers call _"not a coding contest — the beginning of a new category... autonomous agents creating verifiable, on-chain value."_ A solo builder can't out-PnL a quant desk — so VERA competes on the axis the event actually rewards: **AI that is verifiable, accountable, and self-correcting.** The protocol underneath (**ProofStake**) is the backbone that makes that real.

It delivers all **three defining features** of the hackathon — honestly:

| Defining feature | How VERA delivers it |
|---|---|
| **(a) On-chain benchmarking of AI** | **Commit-reveal**: VERA writes `keccak256(decision, nonce)` on-chain *before* executing, then reveals. Decisions can't be back-filled → the decision log + realized PnL is a **tamper-evident performance benchmark**. |
| **(b) ERC-8004 agent identity** | VERA is keyed to its **ERC-8004 `agentId`**; the protocol *reads & enriches* identity (bond, reputation, insurance) rather than re-minting it. |
| **(c) Radical transparency** | Every bond, slash, claim, payout, score change, and **self-correction** emits an auditable event. The live dashboard shows the agent **get slashed, then recover its reputation in real time.** |

**We deliberately do _not_ claim** "verified/trustless reputation," "first-ever primitive," or that off-chain CEX fills are trustlessly proven. See [Honest scope](#honest-scope--roadmap).

---

## The two mechanisms that make it real

**1. Commit-reveal trading loop** — the agent reasons (Claude Opus) over market data → commits the decision hash on-chain → executes on Bybit → reveals → the realized outcome is attested back. No backfilling winners.

**2. Risk-mandate auto-slash (the "conscience")** — VERA publishes an objective, machine-checkable **RiskMandate** on-chain (`maxLeverageX`, `maxPositionSizePct`, `allowedAssets`, …). A `MandateMonitor` contract checks each revealed decision and **auto-slashes from the agent's own pre-committed rule — no admin, no human judge.** This is the answer to "a trust layer that's itself centralized": the agent is punished by its own word, verifiably.

When it fails, delegators are paid from an **InsurancePool** (solvency-capped: `payout ≤ min(claim, coverageCap, poolBalance)`), the agent writes an **on-chain post-mortem**, amends its mandate, and **recovers its reputation** — the watchable "AI Awakening" moment.

---

## Architecture

```
LIVE-STREAM DASHBOARD (Next.js)  ── leaderboard · decision feed · reputation · slash→recovery
        │ viem reads/events
AGENT RUNTIME (TS) ── reason(Opus) → commit → execute(Bybit) → reveal → attest → self-correct
        │ commit/reveal/attest
ON-CHAIN (Mantle, Solidity/Foundry)
   DecisionLog · RiskMandate · MandateMonitor      (verifiability + conscience)
   BondVault · ReputationOracle · InsurancePool · ProofStakeRegistry   (economic trust)
        ⤷ reads ERC-8004 Identity
```

7 contracts behind one locked interface (`src/interfaces/IProofStake.sol`).

---

## Status: 166 tests green, fully runnable

| Layer | Path | Verification |
|---|---|---|
| Smart contracts | `src/`, `test/` | **`forge test` → 34/34** (incl. full-lifecycle integration test) |
| Agent runtime | `runtime/` | **`npm test` → 57/57**, typecheck clean (verified live against a chain) |
| Live dashboard | `dashboard/` | **`npm test` → 75/75**, `next build` clean |

The integration test (`test/Integration.t.sol`) **encodes the entire demo as a passing test**: publish mandate → bond → commit a violating decision → reveal → auto-slash → file claim → capped payout → amend strategy → compliant decision → reputation recovers.

---

## Live on Mantle Sepolia (chain id 5003)

Deployed and verified on-chain — explorer: **https://explorer.sepolia.mantle.xyz** · deployer `0x32914dF1D5a18c72e4ba32d688A11CF308D8BC5D`

| Contract | Address |
|---|---|
| ProofStakeRegistry | `0x6Ca1d8c52b7233c16b8121c2AC5eB6df4aB2D8a6` |
| BondVault | `0x34180359962793c312AaEC5627369995B1a87EC7` |
| ReputationOracle | `0xfbd012f7967e323B93000a14eF7E3483bf08cF0e` |
| InsurancePool | `0x3d0ECfDf0a315a7D38036406a3e837f2453962a8` |
| DecisionLog | `0xeD9788788928B00fb1303F6161301b6B30aBdc87` |
| RiskMandate | `0x48f87956781fC62AAe6743E7202005bA9D74311b` |
| MandateMonitor | `0x30A2da5CB63487e07694cC3579d84d54d4Eb08fF` |
| ERC8004 Identity (mock) | `0xBf28557E0c5e165a95f6792fe420Ea5Bd245FF72` |

_Verified live: `feeBps()=100`, `InsurancePool.poolBalance()=5000e18` (seeded), agent #1 owned by deployer._

**The full slash→recovery lifecycle was executed on-chain (14 confirmed txs)** — publicly verifiable on the explorer:
[🩸 slash](https://explorer.sepolia.mantle.xyz/tx/0x2380e4b493ef9d278feddec5653e5305eb9412ccff967b978c5b76d098ad974c) · [💸 insurance payout](https://explorer.sepolia.mantle.xyz/tx/0x46592cdd7dde1326952bb5c36c9781e826bd60eacaa73dab1af2b553faf420e8) · [📈 reputation recovery](https://explorer.sepolia.mantle.xyz/tx/0x3ba6b1ad3d88a5f3f688ed68096577016fbda7796deafc983e63ef6757929eff). Final state: `scoreOf=1000`, `bondOf=500e18`, `version=2`. Reproduce: `make demo-testnet`.

## Quickstart

```bash
# 1. Contracts — run the full test suite
forge test

# 2. Spin up a local chain, deploy, and run the on-chain demo lifecycle
anvil &                                                   # local EVM
make deploy-local                                         # deploy + wire + seed
make demo-local                                           # runs the full slash→recovery cycle on-chain

# 3. Dashboard (renders the live on-chain data)
cd dashboard && npm install && npm run dev                # http://localhost:3000

# 4. Agent runtime (needs your keys — see runtime/.env)
cd runtime && npm install && npm run build && node dist/src/index.js
```

Deploy to **Mantle Sepolia**: set `MANTLE_SEPOLIA_RPC_URL` + `DEPLOYER_PRIVATE_KEY` (see `.env.example`), then `make deploy-testnet`.

---

## Repo layout

```
src/                 7 ProofStake/VERA Solidity contracts + interfaces
test/                Foundry unit + integration tests
script/              Deploy.s.sol (deploy+wire+seed) · Demo.s.sol (full lifecycle)
runtime/             TS agent: reasoner, committer, executor, attester, self-correct, orchestrator
dashboard/           Next.js live-stream dashboard (leaderboard, decision feed, slash→recovery)
docs/superpowers/    design spec + per-layer implementation plans
PRD-*.md             product requirement docs (v1, repositioned v2)
```

---

## Tech stack

Solidity ^0.8.24 · Foundry · Mantle (Sepolia → mainnet) · ERC-8004 identity · TypeScript/Node 22 · viem · Anthropic SDK (Claude Opus 4.8) · Bybit API · Next.js 15 + wagmi + Tailwind · vitest.

---

## Honest scope & roadmap

**Verifiability boundary (stated up front):** the *decision* is committed trustlessly (no backfill). The *Bybit fill proof* is off-chain and relies on an attestation bridge — **not** trustless yet. Roadmap: zkTLS/TLSNotary for trustless CEX proof.

**MVP simplifications:** claim resolution is optimistic-escrow + multisig (decentralized jurors on the roadmap); `coverageCap` reads current bond (snapshot-at-claim is roadmap); ERC-8004 is mocked locally (swap in the real Mantle registry address); the "Human vs AI" benchmark is a static buy-and-hold for the MVP.

**Vision:** a multi-agent **trust-gated arena** where every trading agent is bonded, ranked by verifiable on-chain reputation, and its delegators are insured.

---

_Solo builder. Phase II "AI Awakening."_
