// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {RiskMandate} from "../src/RiskMandate.sol";
import {Mandate, IRiskMandate} from "../src/interfaces/IProofStake.sol";
import {MockERC8004Identity} from "./mocks/MockERC8004Identity.sol";

contract RiskMandateTest is Test {
    RiskMandate internal riskMandate;
    MockERC8004Identity internal identity;

    address internal agentOwner = makeAddr("agentOwner");
    address internal stranger = makeAddr("stranger");
    uint256 internal constant AGENT_ID = 1;

    event MandatePublished(uint256 indexed agentId, uint256 indexed version);
    event StrategyAmended(uint256 indexed agentId, uint256 indexed version, string postmortemURI);

    function setUp() public {
        identity = new MockERC8004Identity();
        riskMandate = new RiskMandate(address(identity));
        identity.setOwner(AGENT_ID, agentOwner);
    }

    function _sampleMandate() internal pure returns (Mandate memory m) {
        bytes32[] memory assets = new bytes32[](1);
        assets[0] = keccak256("BTCUSDT");
        m = Mandate({
            maxLeverageX: 3,
            maxPositionSizePct: 25,
            maxDrawdownBps: 1500,
            maxDailyLossBps: 500,
            allowedAssets: assets
        });
    }

    function test_PublishMandate_StoresAndIncrementsVersion() public {
        Mandate memory m = _sampleMandate();

        vm.expectEmit(true, true, false, false);
        emit MandatePublished(AGENT_ID, 1);

        vm.prank(agentOwner);
        uint256 version = riskMandate.publishMandate(AGENT_ID, m);

        assertEq(version, 1);
        assertEq(riskMandate.currentVersion(AGENT_ID), 1);

        Mandate memory stored = riskMandate.mandateOf(AGENT_ID, 1);
        assertEq(stored.maxLeverageX, 3);
        assertEq(stored.maxPositionSizePct, 25);
        assertEq(stored.maxDrawdownBps, 1500);
        assertEq(stored.maxDailyLossBps, 500);
        assertEq(stored.allowedAssets.length, 1);
        assertEq(stored.allowedAssets[0], keccak256("BTCUSDT"));
    }

    function test_PublishMandate_RevertsForNonOwner() public {
        Mandate memory m = _sampleMandate();

        vm.prank(stranger);
        vm.expectRevert(bytes("not agent owner"));
        riskMandate.publishMandate(AGENT_ID, m);
    }

    function test_AmendStrategy_BumpsVersionAndEmitsPostmortem() public {
        Mandate memory m = _sampleMandate();

        vm.prank(agentOwner);
        riskMandate.publishMandate(AGENT_ID, m);

        Mandate memory m2 = _sampleMandate();
        m2.maxLeverageX = 5;

        vm.expectEmit(true, true, false, true);
        emit StrategyAmended(AGENT_ID, 2, "ipfs://postmortem");

        vm.prank(agentOwner);
        uint256 newVersion = riskMandate.amendStrategy(AGENT_ID, m2, "ipfs://postmortem");

        assertEq(newVersion, 2);
        assertEq(riskMandate.currentVersion(AGENT_ID), 2);

        Mandate memory stored = riskMandate.mandateOf(AGENT_ID, 2);
        assertEq(stored.maxLeverageX, 5);

        Mandate memory original = riskMandate.mandateOf(AGENT_ID, 1);
        assertEq(original.maxLeverageX, 3);
    }
}
