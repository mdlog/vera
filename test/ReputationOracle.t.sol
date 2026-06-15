// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ReputationOracle} from "../src/ReputationOracle.sol";
import {IReputationOracle} from "../src/interfaces/IProofStake.sol";

contract ReputationOracleTest is Test {
    ReputationOracle internal oracle;
    address internal attester = makeAddr("attester");
    address internal stranger = makeAddr("stranger");
    uint256 internal constant AGENT_ID = 1;

    event OutcomeRecorded(uint256 indexed agentId, int256 realizedPnlBps, uint256 weight, bytes32 evidenceHash);
    event ScoreUpdated(uint256 indexed agentId, uint256 newScore);
    event AttesterSet(address indexed attester, bool allowed);

    function setUp() public {
        oracle = new ReputationOracle();
    }

    function test_scoreLazyInitializesTo500() public {
        assertEq(oracle.scoreOf(AGENT_ID), 500);
    }

    function test_setAttesterOnlyOwnerAndEmits() public {
        vm.expectEmit(true, false, false, true);
        emit AttesterSet(attester, true);
        oracle.setAttester(attester, true);

        vm.prank(stranger);
        vm.expectRevert(bytes("not owner"));
        oracle.setAttester(stranger, true);
    }

    function test_recordOutcomeOnlyAllowlistedAttester() public {
        vm.prank(stranger);
        vm.expectRevert(bytes("not attester"));
        oracle.recordOutcome(AGENT_ID, 5000, 50, keccak256("evidence"));
    }

    function test_recordOutcomePositivePnlRaisesScoreViaEma() public {
        oracle.setAttester(attester, true);

        // alpha = 50, target = 1000 (pnl >= 0); newScore = (500*50 + 1000*50)/100 = 750
        vm.prank(attester);
        vm.expectEmit(true, false, false, true);
        emit OutcomeRecorded(AGENT_ID, 5000, 50, keccak256("evidence"));
        vm.expectEmit(true, false, false, true);
        emit ScoreUpdated(AGENT_ID, 750);
        oracle.recordOutcome(AGENT_ID, 5000, 50, keccak256("evidence"));

        assertEq(oracle.scoreOf(AGENT_ID), 750);
    }

    function test_recordOutcomeNegativePnlLowersScoreWithWeightClamp() public {
        oracle.setAttester(attester, true);

        // weight 0 clamps alpha to 1, target = 0 (pnl < 0); newScore = (500*99 + 0*1)/100 = 495
        vm.prank(attester);
        oracle.recordOutcome(AGENT_ID, -1, 0, keccak256("loss"));
        assertEq(oracle.scoreOf(AGENT_ID), 495);

        // weight 1000 clamps alpha to 100, target = 0; newScore = (495*0 + 0*100)/100 = 0
        vm.prank(attester);
        oracle.recordOutcome(AGENT_ID, -1, 1000, keccak256("loss"));
        assertEq(oracle.scoreOf(AGENT_ID), 0);
    }
}
