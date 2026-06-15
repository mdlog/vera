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
- Dashboard (if hosted): `<optional>`

## Live on Mantle Sepolia (chain id 5003) — verified
Deployer: `0x32914dF1D5a18c72e4ba32d688A11CF308D8BC5D` · explorer: https://explorer.sepolia.mantle.xyz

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
| Bond token (MockERC20) | `0xE7522912b29b507683D5b7b465aCE93617772741` |

Verified live: `feeBps()=100`, `InsurancePool.poolBalance()=5000e18` (seeded), agent #1 owned by deployer.

**Full lifecycle executed on-chain (14 transactions, all confirmed) — the slash→recovery story, publicly verifiable:**
- 🩸 **Slash** (auto-triggered by the agent's own mandate): https://explorer.sepolia.mantle.xyz/tx/0x2380e4b493ef9d278feddec5653e5305eb9412ccff967b978c5b76d098ad974c
- 💸 **Insurance payout** (500e18 to the victim): https://explorer.sepolia.mantle.xyz/tx/0x46592cdd7dde1326952bb5c36c9781e826bd60eacaa73dab1af2b553faf420e8
- 📈 **Reputation recovery**: https://explorer.sepolia.mantle.xyz/tx/0x3ba6b1ad3d88a5f3f688ed68096577016fbda7796deafc983e63ef6757929eff

Reproduce with `make demo-testnet`. Final on-chain state: `scoreOf=1000` (recovered from 0), `bondOf=500e18` (50% slashed), `currentVersion=2` (amended).

## Honest scope
Bybit fill proof is a semi-trusted attestation bridge (zkTLS roadmap); claim resolution is optimistic-escrow + multisig (decentralized jurors roadmap); ERC-8004 mocked locally pending the real Mantle registry address. Stated up front — we claim only what's provable.

## Team
Solo builder.
