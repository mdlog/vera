// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MandateMonitor} from "../src/MandateMonitor.sol";
import {RiskMandate} from "../src/RiskMandate.sol";
import {DecisionLog} from "../src/DecisionLog.sol";
import {MockERC8004Identity} from "./mocks/MockERC8004Identity.sol";
import {
    IProofStakeRegistry,
    IReputationOracle,
    Mandate,
    Decision
} from "../src/interfaces/IProofStake.sol";

// Minimal mock registry: records triggerSlash calls and answers getAgentProfile.bond.
contract MockRegistry is IProofStakeRegistry {
    uint256 public bond;
    uint256 public lastSlashAgentId;
    uint256 public lastSlashAmount;
    bytes32 public lastSlashReason;
    uint256 public slashCount;

    function setBond(uint256 b) external {
        bond = b;
    }

    function isEligible(uint256, uint256, uint256) external pure returns (bool) {
        return true;
    }

    function getAgentProfile(uint256)
        external
        view
        returns (uint256, uint256, uint256, uint256, string memory)
    {
        return (bond, 500, 0, 0, "");
    }

    function triggerSlash(uint256 agentId, uint256 amount, bytes32 reasonHash) external {
        lastSlashAgentId = agentId;
        lastSlashAmount = amount;
        lastSlashReason = reasonHash;
        slashCount++;
    }

    function feeBps() external pure returns (uint256) {
        return 100;
    }
}

// Minimal mock oracle: records recordOutcome calls.
contract MockOracle is IReputationOracle {
    uint256 public recordCount;
    int256 public lastPnl;

    function recordOutcome(uint256, int256 realizedPnlBps, uint256, bytes32) external {
        lastPnl = realizedPnlBps;
        recordCount++;
    }

    function scoreOf(uint256) external pure returns (uint256) {
        return 500;
    }

    function setAttester(address, bool) external {}
}

contract MandateMonitorTest is Test {
    MockERC8004Identity identity;
    RiskMandate riskMandate;
    DecisionLog decisionLog;
    MockRegistry registry;
    MockOracle oracle;
    MandateMonitor monitor;

    uint256 constant AGENT = 1;
    address agentOwner = makeAddr("agentOwner");
    bytes32 constant BTC = keccak256("BTCUSDT");
    bytes32 constant NONCE = keccak256("nonce");
    bytes32 constant THESIS = keccak256("thesis");

    function setUp() public {
        identity = new MockERC8004Identity();
        identity.setOwner(AGENT, agentOwner);

        riskMandate = new RiskMandate(address(identity));
        decisionLog = new DecisionLog(address(identity), address(riskMandate));
        registry = new MockRegistry();
        oracle = new MockOracle();
        monitor = new MandateMonitor(
            address(decisionLog),
            address(riskMandate),
            address(registry),
            address(oracle),
            10000
        );

        // Publish a mandate: max 3x leverage, max 50% size, BTC allowed.
        bytes32[] memory assets = new bytes32[](1);
        assets[0] = BTC;
        Mandate memory m = Mandate({
            maxLeverageX: 3,
            maxPositionSizePct: 50,
            maxDrawdownBps: 1500,
            maxDailyLossBps: 500,
            allowedAssets: assets
        });
        vm.prank(agentOwner);
        riskMandate.publishMandate(AGENT, m);
    }

    function _commitReveal(Decision memory d) internal returns (uint256 commitId) {
        bytes32 commitHash = keccak256(abi.encode(d, NONCE));
        vm.prank(agentOwner);
        commitId = decisionLog.commitDecision(AGENT, commitHash, 1);
        vm.prank(agentOwner);
        decisionLog.revealDecision(commitId, d, NONCE, THESIS);
    }

    function test_isViolation_compliantDecisionIsNotViolation() public {
        Decision memory d = Decision({assetId: BTC, side: 0, sizePct: 40, leverageX: 2});
        uint256 commitId = _commitReveal(d);

        (bool violated, bytes32 reasonHash) = monitor.isViolation(commitId);
        assertFalse(violated);
        assertEq(reasonHash, bytes32(0));
    }

    function test_isViolation_leverageBreachIsViolation() public {
        Decision memory d = Decision({assetId: BTC, side: 0, sizePct: 40, leverageX: 5});
        uint256 commitId = _commitReveal(d);

        (bool violated, bytes32 reasonHash) = monitor.isViolation(commitId);
        assertTrue(violated);
        assertEq(reasonHash, keccak256("LEVERAGE"));
    }

    function test_checkAndEnforce_violationSlashesAndRecordsOutcome() public {
        registry.setBond(1000e18);
        Decision memory d = Decision({assetId: BTC, side: 0, sizePct: 40, leverageX: 5});
        uint256 commitId = _commitReveal(d);

        monitor.checkAndEnforce(commitId);

        // penaltyBps == 10000 -> full bond slashed.
        assertEq(registry.slashCount(), 1);
        assertEq(registry.lastSlashAgentId(), AGENT);
        assertEq(registry.lastSlashAmount(), 1000e18);
        assertEq(registry.lastSlashReason(), keccak256("LEVERAGE"));
        assertEq(oracle.recordCount(), 1);
        assertEq(oracle.lastPnl(), -10000);
        assertTrue(monitor.checked(commitId));
    }

    function test_checkAndEnforce_idempotentSecondCallIsNoOp() public {
        registry.setBond(1000e18);
        Decision memory d = Decision({assetId: BTC, side: 0, sizePct: 40, leverageX: 5});
        uint256 commitId = _commitReveal(d);

        monitor.checkAndEnforce(commitId);
        monitor.checkAndEnforce(commitId); // second call: silent no-op, no extra slash/record.

        assertEq(registry.slashCount(), 1);
        assertEq(oracle.recordCount(), 1);
    }
}
