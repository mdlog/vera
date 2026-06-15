// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {
    IProofStakeRegistry,
    IBondVault,
    IReputationOracle,
    IInsurancePool,
    IDecisionLog,
    IRiskMandate,
    IERC8004Identity
} from "./interfaces/IProofStake.sol";

contract ProofStakeRegistry is IProofStakeRegistry {
    address public owner;

    IBondVault public bondVault;
    IReputationOracle public reputationOracle;
    IInsurancePool public insurancePool;
    IDecisionLog public decisionLog;
    IRiskMandate public riskMandate;
    IERC8004Identity public identity;

    address public mandateMonitor;

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    modifier onlyMandateMonitor() {
        require(msg.sender == mandateMonitor, "not mandateMonitor");
        _;
    }

    constructor(
        address bondVault_,
        address reputationOracle_,
        address insurancePool_,
        address decisionLog_,
        address riskMandate_,
        address identity_
    ) {
        owner = msg.sender;
        bondVault = IBondVault(bondVault_);
        reputationOracle = IReputationOracle(reputationOracle_);
        insurancePool = IInsurancePool(insurancePool_);
        decisionLog = IDecisionLog(decisionLog_);
        riskMandate = IRiskMandate(riskMandate_);
        identity = IERC8004Identity(identity_);
    }

    function setMandateMonitor(address mandateMonitor_) external onlyOwner {
        mandateMonitor = mandateMonitor_;
    }

    function feeBps() external pure returns (uint256) {
        return 100;
    }

    function isEligible(uint256 agentId, uint256 minBond, uint256 minScore)
        external
        view
        returns (bool)
    {
        return
            bondVault.bondOf(agentId) >= minBond &&
            reputationOracle.scoreOf(agentId) >= minScore &&
            insurancePool.activeClaims(agentId) == 0;
    }

    function getAgentProfile(uint256 agentId)
        external
        view
        returns (
            uint256 bond,
            uint256 score,
            uint256 activeClaimsCount,
            uint256 coverageCapValue,
            string memory identityURI
        )
    {
        bond = bondVault.bondOf(agentId);
        score = reputationOracle.scoreOf(agentId);
        activeClaimsCount = insurancePool.activeClaims(agentId);
        coverageCapValue = insurancePool.coverageCap(agentId);
        identityURI = identity.identityURI(agentId);
    }

    function triggerSlash(uint256 agentId, uint256 amount, bytes32 reasonHash)
        external
        onlyMandateMonitor
    {
        bondVault.slash(agentId, amount, reasonHash);
    }
}
