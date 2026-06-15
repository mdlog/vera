// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Mandate, IRiskMandate, IERC8004Identity} from "./interfaces/IProofStake.sol";

contract RiskMandate is IRiskMandate {
    address public owner;
    IERC8004Identity public identity;

    // agentId => current version (0 = none published yet)
    mapping(uint256 => uint256) private _currentVersion;
    // agentId => version => Mandate
    mapping(uint256 => mapping(uint256 => Mandate)) private _mandates;

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    constructor(address identity_) {
        owner = msg.sender;
        identity = IERC8004Identity(identity_);
    }

    function publishMandate(uint256 agentId, Mandate calldata m) external returns (uint256 version) {
        require(identity.ownerOf(agentId) == msg.sender, "not agent owner");
        version = _currentVersion[agentId] + 1;
        _currentVersion[agentId] = version;
        _mandates[agentId][version] = m;
        emit MandatePublished(agentId, version);
    }

    function amendStrategy(uint256 agentId, Mandate calldata m, string calldata postmortemURI)
        external
        returns (uint256 newVersion)
    {
        require(identity.ownerOf(agentId) == msg.sender, "not agent owner");
        newVersion = _currentVersion[agentId] + 1;
        _currentVersion[agentId] = newVersion;
        _mandates[agentId][newVersion] = m;
        emit StrategyAmended(agentId, newVersion, postmortemURI);
    }

    function currentVersion(uint256 agentId) external view returns (uint256) {
        return _currentVersion[agentId];
    }

    function mandateOf(uint256 agentId, uint256 version) external view returns (Mandate memory) {
        return _mandates[agentId][version];
    }
}
