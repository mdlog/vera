# DoraHacks BUIDL — paste-ready submission

> Copy these fields into the Mantle Turing Test BUIDL form. Replace `<...>` placeholders.

## Name
**VERA — The Accountable Trader**

## Tagline (one line)
An AI trading agent on Mantle whose edge is verifiable accountability: it commits every decision on-chain before the outcome, is auto-slashed by its own risk mandate, insures the capital it manages, and self-corrects on-chain.

## Track
**Primary: AI Trading & Strategy.** Cross-cutting: Blockchain for Good (accountability & victim protection), AI DevTools (reusable accountable-agent framework).

## Description
VERA is an autonomous LLM trading agent (Claude Opus) built on **ProofStake**, an on-chain economic-trust layer for AI agents on Mantle. Instead of competing on raw PnL, VERA competes on the axis this hackathon rewards — **verifiable, accountable, self-correcting AI**:

- **Commit-reveal (on-chain AI benchmark):** VERA writes `keccak256(decision, nonce)` on-chain *before* executing on Bybit, then reveals. Decisions can't be back-filled, so the decision log + realized PnL is a tamper-evident performance benchmark — delivering the hackathon's flagship "on-chain benchmarking of AI."
- **Risk-mandate auto-slash (trustless conscience):** VERA publishes an objective on-chain RiskMandate (max leverage, position size, allowed assets). A MandateMonitor contract auto-slashes the agent's bond from its own pre-committed rule — no admin, no human judge.
- **Insurance + self-correction:** delegators are paid from a solvency-capped InsurancePool when the agent fails; the agent then writes an on-chain post-mortem, amends its mandate, and recovers its reputation — live and auditable. This is the "AI Awakening" moment, on camera.

Keyed to **ERC-8004** identity (reads/enriches, doesn't re-mint). Every bond, slash, claim, payout, and score change emits an auditable event (radical transparency).

## What's built (all tested)
- 7 Solidity contracts + locked interface — **`forge test`: 34/34** incl. a full-lifecycle integration test.
- TypeScript agent runtime (reasoner/committer/executor/attester/self-correct/orchestrator) — **57/57**.
- Next.js live dashboard (leaderboard, decision feed, reputation, slash→recovery timeline, OBS overlay) — **75/75**, `next build` clean.
- Foundry deploy + full on-chain demo scripts; verified live on a local Mantle-compatible chain.
**166 tests passing total.**

## How to test
```
forge test                 # 34/34 contracts
anvil & ; make deploy-local ; make demo-local   # full slash→recovery cycle on-chain
cd dashboard && npm i && npm run dev             # live dashboard
```
Mantle Sepolia: set env (.env.example) and `make deploy-testnet`.

## Links
- GitHub: `<your repo URL>`
- Demo video: `<your video URL>`
- Mantle Sepolia contract addresses: `<paste after make deploy-testnet>`
- Dashboard (if hosted): `<optional>`

## Honest scope
Bybit fill proof is a semi-trusted attestation bridge (zkTLS roadmap); claim resolution is optimistic-escrow + multisig (decentralized jurors roadmap); ERC-8004 mocked locally pending the real Mantle registry address. Stated up front — we claim only what's provable.

## Team
Solo builder.
