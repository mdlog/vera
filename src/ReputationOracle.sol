// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IReputationOracle} from "./interfaces/IProofStake.sol";

contract ReputationOracle is IReputationOracle {
    address public owner;
    mapping(address => bool) public isAttester;
    mapping(uint256 => uint256) private _score;
    mapping(uint256 => bool) private _initialized;

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function setAttester(address attester, bool allowed) external onlyOwner {
        isAttester[attester] = allowed;
        emit AttesterSet(attester, allowed);
    }

    function recordOutcome(uint256 agentId, int256 realizedPnlBps, uint256 weight, bytes32 evidenceHash) external {
        require(isAttester[msg.sender], "not attester");

        uint256 score = _scoreOrInit(agentId);

        uint256 alpha = weight;
        if (alpha < 1) {
            alpha = 1;
        } else if (alpha > 100) {
            alpha = 100;
        }

        uint256 target = realizedPnlBps >= 0 ? uint256(1000) : uint256(0);
        uint256 newScore = (score * (100 - alpha) + target * alpha) / 100;

        _score[agentId] = newScore;
        _initialized[agentId] = true;

        emit OutcomeRecorded(agentId, realizedPnlBps, weight, evidenceHash);
        emit ScoreUpdated(agentId, newScore);
    }

    function scoreOf(uint256 agentId) external view returns (uint256) {
        return _initialized[agentId] ? _score[agentId] : 500;
    }

    function _scoreOrInit(uint256 agentId) internal view returns (uint256) {
        return _initialized[agentId] ? _score[agentId] : 500;
    }
}
