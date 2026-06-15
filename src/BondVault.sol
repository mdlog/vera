// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IBondVault, IERC8004Identity} from "./interfaces/IProofStake.sol";

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

interface IInsurancePoolLike {
    function fundFromSlash(uint256 amount) external;
    function activeClaims(uint256 agentId) external view returns (uint256);
}

contract BondVault is IBondVault {
    IERC20 public immutable token;
    IERC8004Identity public immutable identity;

    address public owner;
    address public registry;
    address public insurancePool;

    uint256 public constant COOLDOWN = 7 days;

    mapping(uint256 => uint256) internal bond;
    mapping(uint256 => bool) internal locked;
    mapping(uint256 => uint256) internal pendingWithdraw;
    mapping(uint256 => uint256) internal unlockAt;

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    constructor(address token_, address identity_) {
        token = IERC20(token_);
        identity = IERC8004Identity(identity_);
        owner = msg.sender;
    }

    function setRegistry(address registry_) external onlyOwner {
        registry = registry_;
    }

    function setInsurancePool(address insurancePool_) external onlyOwner {
        insurancePool = insurancePool_;
    }

    function depositBond(uint256 agentId, uint256 amount) external {
        require(identity.ownerOf(agentId) == msg.sender, "not agent owner");
        require(token.transferFrom(msg.sender, address(this), amount), "transfer failed");
        bond[agentId] += amount;
        emit BondDeposited(agentId, amount);
    }

    function requestWithdraw(uint256 agentId, uint256 amount) external {
        require(identity.ownerOf(agentId) == msg.sender, "not agent owner");
        require(amount <= bond[agentId], "amount exceeds bond");
        pendingWithdraw[agentId] = amount;
        unlockAt[agentId] = block.timestamp + COOLDOWN;
        emit BondWithdrawRequested(agentId, amount, unlockAt[agentId]);
    }

    function withdrawBond(uint256 agentId) external {
        require(identity.ownerOf(agentId) == msg.sender, "not agent owner");
        uint256 amount = pendingWithdraw[agentId];
        require(amount > 0, "no pending withdraw");
        require(block.timestamp >= unlockAt[agentId], "cooldown active");
        require(!locked[agentId], "bond locked");
        require(IInsurancePoolLike(insurancePool).activeClaims(agentId) == 0, "active claims");
        require(amount <= bond[agentId], "amount exceeds bond");

        pendingWithdraw[agentId] = 0;
        bond[agentId] -= amount;
        require(token.transfer(msg.sender, amount), "transfer failed");
        emit BondWithdrawn(agentId, amount);
    }

    function lockForClaim(uint256 agentId) external {
        require(msg.sender == insurancePool, "only insurancePool");
        locked[agentId] = true;
        emit BondLocked(agentId);
    }

    function unlockForClaim(uint256 agentId) external {
        require(msg.sender == insurancePool, "only insurancePool");
        locked[agentId] = false;
        emit BondUnlocked(agentId);
    }

    function slash(uint256 agentId, uint256 amount, bytes32 reasonHash) external {
        require(msg.sender == registry, "only registry");
        require(amount <= bond[agentId], "amount exceeds bond");
        bond[agentId] -= amount;
        require(token.transfer(insurancePool, amount), "transfer failed");
        IInsurancePoolLike(insurancePool).fundFromSlash(amount);
        emit Slashed(agentId, amount, reasonHash);
    }

    function bondOf(uint256 agentId) external view returns (uint256) {
        return bond[agentId];
    }

    function isLocked(uint256 agentId) external view returns (bool) {
        return locked[agentId];
    }
}
