// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {DecisionLog} from "../src/DecisionLog.sol";
import {RiskMandate} from "../src/RiskMandate.sol";
import {MockERC8004Identity} from "./mocks/MockERC8004Identity.sol";
import {Mandate, Decision} from "../src/interfaces/IProofStake.sol";

contract DecisionLogTest is Test {
    MockERC8004Identity identity;
    RiskMandate riskMandate;
    DecisionLog decisionLog;

    address agentOwner = makeAddr("agentOwner");
    address stranger = makeAddr("stranger");
    uint256 agentId = 1;

    function setUp() public {
        identity = new MockERC8004Identity();
        riskMandate = new RiskMandate(address(identity));
        decisionLog = new DecisionLog(address(identity), address(riskMandate));

        identity.setOwner(agentId, agentOwner);

        bytes32[] memory assets = new bytes32[](1);
        assets[0] = keccak256("BTCUSDT");
        Mandate memory m = Mandate({
            maxLeverageX: 3,
            maxPositionSizePct: 50,
            maxDrawdownBps: 1500,
            maxDailyLossBps: 500,
            allowedAssets: assets
        });
        vm.prank(agentOwner);
        riskMandate.publishMandate(agentId, m);
    }

    function _decision() internal pure returns (Decision memory) {
        return Decision({
            assetId: keccak256("BTCUSDT"),
            side: 0,
            sizePct: 25,
            leverageX: 2
        });
    }

    function test_CommitAndReveal() public {
        Decision memory d = _decision();
        bytes32 nonce = keccak256("nonce-1");
        bytes32 commitHash = keccak256(abi.encode(d, nonce));
        bytes32 thesisHash = keccak256("thesis");

        vm.prank(agentOwner);
        uint256 commitId = decisionLog.commitDecision(agentId, commitHash, 1);
        assertEq(commitId, 1);

        (uint256 cAgentId, bytes32 cHash, uint256 cVersion, bool revealed, uint256 ts) =
            decisionLog.getCommit(commitId);
        assertEq(cAgentId, agentId);
        assertEq(cHash, commitHash);
        assertEq(cVersion, 1);
        assertEq(revealed, false);
        assertEq(ts, block.timestamp);

        decisionLog.revealDecision(commitId, d, nonce, thesisHash);

        (, , , bool revealedAfter, ) = decisionLog.getCommit(commitId);
        assertEq(revealedAfter, true);

        (Decision memory rd, bytes32 rThesis) = decisionLog.getReveal(commitId);
        assertEq(rd.assetId, d.assetId);
        assertEq(rd.sizePct, d.sizePct);
        assertEq(rd.leverageX, d.leverageX);
        assertEq(rThesis, thesisHash);
    }

    function test_RevertWhen_NotAgentOwnerCommits() public {
        bytes32 commitHash = keccak256("anything");
        vm.prank(stranger);
        vm.expectRevert(bytes("not agent owner"));
        decisionLog.commitDecision(agentId, commitHash, 1);
    }

    function test_RevertWhen_RevealHashMismatch() public {
        Decision memory d = _decision();
        bytes32 nonce = keccak256("nonce-1");
        bytes32 commitHash = keccak256(abi.encode(d, nonce));

        vm.prank(agentOwner);
        uint256 commitId = decisionLog.commitDecision(agentId, commitHash, 1);

        bytes32 wrongNonce = keccak256("nonce-2");
        vm.expectRevert(bytes("hash mismatch"));
        decisionLog.revealDecision(commitId, d, wrongNonce, keccak256("thesis"));
    }
}
