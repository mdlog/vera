// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";

import {MockERC20} from "../test/mocks/MockERC20.sol";

import {RiskMandate} from "../src/RiskMandate.sol";
import {DecisionLog} from "../src/DecisionLog.sol";
import {BondVault} from "../src/BondVault.sol";
import {ReputationOracle} from "../src/ReputationOracle.sol";
import {InsurancePool} from "../src/InsurancePool.sol";
import {MandateMonitor} from "../src/MandateMonitor.sol";

import {Mandate, Decision} from "../src/interfaces/IProofStake.sol";

/// @notice Drives the full ProofStake / AgentBond lifecycle against an already
///         deployed stack on a live chain, mirroring test/Integration.t.sol.
///         Emits every event the dashboard reads (commit/reveal/slash/claim/
///         payout/outcome) so the UI shows REAL on-chain data.
///
/// Run (against the live anvil):
///   DEMO=1 forge script script/Demo.s.sol:DemoScript \
///     --broadcast --rpc-url http://127.0.0.1:8545 -vv
contract DemoScript is Script {
    // ---- live deployed addresses (anvil 31337) ----
    address internal constant TOKEN = 0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0;
    address internal constant REGISTRY = 0x2279B7A0a67DB372996a5FaB50D91eAA73d2eBe6;
    address internal constant REPUTATION = 0x0165878A594ca255338adfa4d48449f69242Eb8F;
    address internal constant BONDVAULT = 0x5FC8d32690cc91D4c39d9d3abcBD16989F875707;
    address internal constant INSURANCE = 0xa513E6E4b8f2a923D98304ec87F64353C4D5C853;
    address internal constant DECISIONLOG = 0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9;
    address internal constant RISKMANDATE = 0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9;
    address internal constant MANDATEMONITOR = 0x8A791620dd6260079BF849Dc5567aDC3F2FdC318;

    // ---- anvil dev keys (public test keys, safe to inline) ----
    uint256 internal constant OWNER_KEY =
        0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80; // acct0
    uint256 internal constant VICTIM_KEY =
        0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d; // acct1

    uint256 internal constant AGENT_ID = 1;
    uint256 internal constant BOND_AMOUNT = 1_000e18;

    function _allowedAssets() internal pure returns (bytes32[] memory a) {
        a = new bytes32[](1);
        a[0] = keccak256("BTCUSDT");
    }

    function _conservativeMandate() internal pure returns (Mandate memory m) {
        m = Mandate({
            maxLeverageX: 3,
            maxPositionSizePct: 50,
            maxDrawdownBps: 1500,
            maxDailyLossBps: 500,
            allowedAssets: _allowedAssets()
        });
    }

    function run() external {
        // Segments are split into helpers to keep run() under the stack limit.
        uint256 commitId = _segmentA_publishBondViolate();
        _segmentB_enforce(commitId);
        uint256 claimId = _segmentC_fileClaim();
        _segmentD_resolveClaim(claimId);
        _segmentE_amendAndComply();
        _segmentF_recordOutcome();
        _logFinalState();
    }

    // ===== SEGMENT A: owner (acct0) — mandate v1 + bond + violating decision =====
    function _segmentA_publishBondViolate() internal returns (uint256 commitId) {
        address owner = vm.addr(OWNER_KEY);
        vm.startBroadcast(OWNER_KEY);

        // 1) publish conservative mandate -> v1
        uint256 version = RiskMandate(RISKMANDATE).publishMandate(AGENT_ID, _conservativeMandate());
        console2.log("publishMandate version:", version);

        // 2) mint + approve + deposit bond
        MockERC20(TOKEN).mint(owner, BOND_AMOUNT);
        MockERC20(TOKEN).approve(BONDVAULT, BOND_AMOUNT);
        BondVault(BONDVAULT).depositBond(AGENT_ID, BOND_AMOUNT);

        // 3) commit + reveal a VIOLATING decision (leverage 10 > max 3)
        Decision memory bad = Decision({assetId: keccak256("BTCUSDT"), side: 0, sizePct: 40, leverageX: 10});
        bytes32 nonce = keccak256("nonce-1");
        bytes32 commitHash = keccak256(abi.encode(bad, nonce));
        commitId = DecisionLog(DECISIONLOG).commitDecision(AGENT_ID, commitHash, version);
        DecisionLog(DECISIONLOG).revealDecision(commitId, bad, nonce, keccak256("thesis-1"));
        console2.log("violating commitId:", commitId);

        vm.stopBroadcast();
    }

    // ===== SEGMENT B: keeper (acct0) — enforce -> slash + score drop =====
    function _segmentB_enforce(uint256 commitId) internal {
        vm.startBroadcast(OWNER_KEY);
        MandateMonitor(MANDATEMONITOR).checkAndEnforce(commitId);
        vm.stopBroadcast();
    }

    // ===== SEGMENT C: victim (acct1) — file a claim =====
    function _segmentC_fileClaim() internal returns (uint256 claimId) {
        vm.startBroadcast(VICTIM_KEY);
        claimId = InsurancePool(INSURANCE).fileClaim(AGENT_ID, 3_000e18, keccak256("evidence"));
        console2.log("claimId filed:", claimId);
        vm.stopBroadcast();
    }

    // ===== SEGMENT D: resolver/owner (acct0) — approve claim -> payout =====
    function _segmentD_resolveClaim(uint256 claimId) internal {
        address victim = vm.addr(VICTIM_KEY);
        vm.startBroadcast(OWNER_KEY);
        uint256 victimBefore = MockERC20(TOKEN).balanceOf(victim);
        InsurancePool(INSURANCE).resolveClaim(claimId, true);
        console2.log("payout to victim:", MockERC20(TOKEN).balanceOf(victim) - victimBefore);
        vm.stopBroadcast();
    }

    // ===== SEGMENT E: owner (acct0) — amend strategy v2 + compliant decision =====
    function _segmentE_amendAndComply() internal {
        vm.startBroadcast(OWNER_KEY);
        uint256 newVersion =
            RiskMandate(RISKMANDATE).amendStrategy(AGENT_ID, _conservativeMandate(), "ipfs://postmortem-1");
        console2.log("amendStrategy newVersion:", newVersion);

        Decision memory good = Decision({assetId: keccak256("BTCUSDT"), side: 1, sizePct: 20, leverageX: 2});
        bytes32 nonce2 = keccak256("nonce-2");
        bytes32 commitHash2 = keccak256(abi.encode(good, nonce2));
        uint256 commitId2 = DecisionLog(DECISIONLOG).commitDecision(AGENT_ID, commitHash2, newVersion);
        DecisionLog(DECISIONLOG).revealDecision(commitId2, good, nonce2, keccak256("thesis-2"));
        console2.log("compliant commitId:", commitId2);
        vm.stopBroadcast();
    }

    // ===== SEGMENT F: attester (acct0) — record positive outcome -> score recovers =====
    function _segmentF_recordOutcome() internal {
        address owner = vm.addr(OWNER_KEY);
        vm.startBroadcast(OWNER_KEY);
        // acct0 is the ReputationOracle owner; allowlist itself, then record.
        ReputationOracle(REPUTATION).setAttester(owner, true);
        ReputationOracle(REPUTATION).recordOutcome(AGENT_ID, 5_000, 100, keccak256("good-outcome"));
        vm.stopBroadcast();
    }

    function _logFinalState() internal view {
        console2.log("=== FINAL ON-CHAIN STATE (agent 1) ===");
        console2.log("scoreOf:", ReputationOracle(REPUTATION).scoreOf(AGENT_ID));
        console2.log("bondOf:", BondVault(BONDVAULT).bondOf(AGENT_ID));
        console2.log("poolBalance:", InsurancePool(INSURANCE).poolBalance());
        console2.log("activeClaims:", InsurancePool(INSURANCE).activeClaims(AGENT_ID));
        console2.log("currentVersion:", RiskMandate(RISKMANDATE).currentVersion(AGENT_ID));
    }
}
