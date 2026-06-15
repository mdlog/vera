// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

import {MockERC20} from "./mocks/MockERC20.sol";
import {MockERC8004Identity} from "./mocks/MockERC8004Identity.sol";

import {RiskMandate} from "../src/RiskMandate.sol";
import {DecisionLog} from "../src/DecisionLog.sol";
import {BondVault} from "../src/BondVault.sol";
import {ReputationOracle} from "../src/ReputationOracle.sol";
import {InsurancePool} from "../src/InsurancePool.sol";
import {ProofStakeRegistry} from "../src/ProofStakeRegistry.sol";
import {MandateMonitor} from "../src/MandateMonitor.sol";

import {Mandate, Decision} from "../src/interfaces/IProofStake.sol";

contract IntegrationTest is Test {
    MockERC20 internal token;
    MockERC8004Identity internal identity;

    RiskMandate internal riskMandate;
    DecisionLog internal decisionLog;
    BondVault internal bondVault;
    ReputationOracle internal reputation;
    InsurancePool internal pool;
    ProofStakeRegistry internal registry;
    MandateMonitor internal monitor;

    address internal agentOwner = makeAddr("agentOwner");
    address internal victim = makeAddr("victim");
    address internal funder = makeAddr("funder");

    uint256 internal constant AGENT_ID = 1;
    uint256 internal constant BOND_AMOUNT = 1_000e18;
    uint256 internal constant POOL_SEED = 5_000e18;
    uint256 internal constant CAP_VALUE = 2_000e18;
    uint256 internal constant PENALTY_BPS = 5_000; // 50% slash: residual bond keeps coverageCap > 0 so the victim gets a real payout (coverageCap reads current bond; see MVP note)

    function setUp() public {
        // 1) mocks
        token = new MockERC20("Bond", "BND");
        identity = new MockERC8004Identity();

        // 2) contracts (pinned signatures)
        riskMandate = new RiskMandate(address(identity));
        decisionLog = new DecisionLog(address(identity), address(riskMandate));
        bondVault = new BondVault(address(token), address(identity));
        reputation = new ReputationOracle();
        pool = new InsurancePool(address(token), address(bondVault), CAP_VALUE);
        registry = new ProofStakeRegistry(
            address(bondVault),
            address(reputation),
            address(pool),
            address(decisionLog),
            address(riskMandate),
            address(identity)
        );
        monitor = new MandateMonitor(
            address(decisionLog),
            address(riskMandate),
            address(registry),
            address(reputation),
            PENALTY_BPS
        );

        // 3) wire circular deps
        bondVault.setRegistry(address(registry));
        bondVault.setInsurancePool(address(pool));
        registry.setMandateMonitor(address(monitor));
        reputation.setAttester(address(monitor), true);

        // 4) establish agent identity
        identity.setOwner(AGENT_ID, agentOwner);

        // 5) fund + seed pool
        token.mint(address(this), POOL_SEED);
        token.approve(address(pool), POOL_SEED);
        pool.seed(POOL_SEED);

        // 6) fund agent for bond deposit
        token.mint(agentOwner, BOND_AMOUNT);
    }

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

    function test_FullLifecycle() public {
        // --- publish mandate + deposit bond ---
        vm.startPrank(agentOwner);
        uint256 version = riskMandate.publishMandate(AGENT_ID, _conservativeMandate());
        assertEq(version, 1, "first mandate version is 1");

        token.approve(address(bondVault), BOND_AMOUNT);
        bondVault.depositBond(AGENT_ID, BOND_AMOUNT);
        assertEq(bondVault.bondOf(AGENT_ID), BOND_AMOUNT, "bond deposited");

        // --- commit a VIOLATING decision (leverage 10 > max 3) ---
        Decision memory bad = Decision({
            assetId: keccak256("BTCUSDT"),
            side: 0,
            sizePct: 40,
            leverageX: 10
        });
        bytes32 nonce = keccak256("nonce-1");
        bytes32 commitHash = keccak256(abi.encode(bad, nonce));
        uint256 commitId = decisionLog.commitDecision(AGENT_ID, commitHash, version);

        decisionLog.revealDecision(commitId, bad, nonce, keccak256("thesis-1"));
        vm.stopPrank();

        // pre-enforcement reputation is the lazy default
        assertEq(reputation.scoreOf(AGENT_ID), 500, "default score before outcome");

        // --- enforce: expect a 50% slash; residual bond keeps coverageCap > 0 ---
        (bool violated,) = monitor.isViolation(commitId);
        assertTrue(violated, "decision violates mandate");

        uint256 expectedSlash = BOND_AMOUNT * PENALTY_BPS / 10_000;
        monitor.checkAndEnforce(commitId);

        assertEq(bondVault.bondOf(AGENT_ID), BOND_AMOUNT - expectedSlash, "bond slashed");
        assertEq(pool.poolBalance(), POOL_SEED + expectedSlash, "pool funded from slash");
        assertEq(reputation.scoreOf(AGENT_ID), 0, "score dropped to 0 on violation");

        // idempotent: second enforce is a silent no-op (no further state change)
        monitor.checkAndEnforce(commitId);
        assertEq(bondVault.bondOf(AGENT_ID), BOND_AMOUNT - expectedSlash, "bond unchanged on re-enforce");
        assertEq(pool.poolBalance(), POOL_SEED + expectedSlash, "pool unchanged on re-enforce");

        // --- victim files a claim, owner resolves it true ---
        uint256 claimAmount = 3_000e18; // larger than cap to prove bounding
        vm.prank(victim);
        uint256 claimId = pool.fileClaim(AGENT_ID, claimAmount, keccak256("evidence"));
        assertEq(pool.activeClaims(AGENT_ID), 1, "active claim recorded");
        assertTrue(bondVault.isLocked(AGENT_ID), "bond locked while claim pending");

        uint256 cap = pool.coverageCap(AGENT_ID); // min(bondOf, CAP_VALUE)
        uint256 poolBefore = pool.poolBalance();
        uint256 expectedPayout = claimAmount;
        if (cap < expectedPayout) expectedPayout = cap;
        if (poolBefore < expectedPayout) expectedPayout = poolBefore;

        uint256 victimBefore = token.balanceOf(victim);
        pool.resolveClaim(claimId, true);

        assertEq(token.balanceOf(victim) - victimBefore, expectedPayout, "victim paid bounded payout");
        assertEq(pool.poolBalance(), poolBefore - expectedPayout, "pool reduced by payout");
        assertEq(pool.activeClaims(AGENT_ID), 0, "claim cleared");
        assertFalse(bondVault.isLocked(AGENT_ID), "bond unlocked after resolve");

        // --- amend strategy: new mandate version, then compliant commit/reveal ---
        vm.startPrank(agentOwner);
        uint256 newVersion = riskMandate.amendStrategy(AGENT_ID, _conservativeMandate(), "ipfs://postmortem");
        assertEq(newVersion, 2, "amended mandate is version 2");

        Decision memory good = Decision({
            assetId: keccak256("BTCUSDT"),
            side: 1,
            sizePct: 20,
            leverageX: 2
        });
        bytes32 nonce2 = keccak256("nonce-2");
        bytes32 commitHash2 = keccak256(abi.encode(good, nonce2));
        uint256 commitId2 = decisionLog.commitDecision(AGENT_ID, commitHash2, newVersion);
        decisionLog.revealDecision(commitId2, good, nonce2, keccak256("thesis-2"));
        vm.stopPrank();

        (bool violated2,) = monitor.isViolation(commitId2);
        assertFalse(violated2, "compliant decision does not violate");

        // --- record a positive outcome: score recovers above the post-slash 0 ---
        vm.prank(address(monitor));
        reputation.recordOutcome(AGENT_ID, 5_000, 100, keccak256("good-outcome"));
        assertGt(reputation.scoreOf(AGENT_ID), 0, "score recovers after positive outcome");
    }
}
