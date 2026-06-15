// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {
    IMandateMonitor,
    IDecisionLog,
    IRiskMandate,
    IProofStakeRegistry,
    IReputationOracle,
    Mandate,
    Decision
} from "./interfaces/IProofStake.sol";

contract MandateMonitor is IMandateMonitor {
    address public owner;

    IDecisionLog public decisionLog;
    IRiskMandate public riskMandate;
    IProofStakeRegistry public registry;
    IReputationOracle public reputationOracle;

    uint256 public immutable penaltyBps;

    mapping(uint256 => bool) public checked;

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    constructor(
        address decisionLog_,
        address riskMandate_,
        address registry_,
        address reputationOracle_,
        uint256 penaltyBps_
    ) {
        owner = msg.sender;
        decisionLog = IDecisionLog(decisionLog_);
        riskMandate = IRiskMandate(riskMandate_);
        registry = IProofStakeRegistry(registry_);
        reputationOracle = IReputationOracle(reputationOracle_);
        penaltyBps = penaltyBps_;
    }

    function isViolation(uint256 commitId)
        public
        view
        returns (bool violated, bytes32 reasonHash)
    {
        (uint256 agentId,, uint256 mandateVersion, bool revealed,) =
            decisionLog.getCommit(commitId);
        require(revealed, "not revealed");

        (Decision memory d,) = decisionLog.getReveal(commitId);
        Mandate memory m = riskMandate.mandateOf(agentId, mandateVersion);

        if (d.leverageX > m.maxLeverageX) {
            return (true, keccak256("LEVERAGE"));
        }
        if (d.sizePct > m.maxPositionSizePct) {
            return (true, keccak256("SIZE"));
        }

        bool allowed = false;
        for (uint256 i = 0; i < m.allowedAssets.length; i++) {
            if (m.allowedAssets[i] == d.assetId) {
                allowed = true;
                break;
            }
        }
        if (!allowed) {
            return (true, keccak256("ASSET"));
        }

        return (false, bytes32(0));
    }

    function checkAndEnforce(uint256 commitId) external {
        (uint256 agentId,,, bool revealed,) = decisionLog.getCommit(commitId);
        require(revealed, "not revealed");

        if (checked[commitId]) {
            return;
        }
        checked[commitId] = true;

        (bool violated, bytes32 reasonHash) = isViolation(commitId);
        emit MandateChecked(commitId, violated);

        if (violated) {
            (uint256 bond,,,,) = registry.getAgentProfile(agentId);
            uint256 amount = bond * penaltyBps / 10000;
            registry.triggerSlash(agentId, amount, reasonHash);
            reputationOracle.recordOutcome(agentId, -10000, 100, reasonHash);
            emit ViolationDetected(commitId, agentId, reasonHash);
        }
    }
}
