// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC8004Identity} from "../../src/interfaces/IProofStake.sol";

contract MockERC8004Identity is IERC8004Identity {
    uint256 public nextId;

    mapping(uint256 => address) internal _owners;
    mapping(uint256 => string) internal _uris;

    function registerAgent(address owner, string memory uri) external returns (uint256 id) {
        id = ++nextId;
        _owners[id] = owner;
        _uris[id] = uri;
    }

    function ownerOf(uint256 agentId) external view returns (address) {
        return _owners[agentId];
    }

    function identityURI(uint256 agentId) external view returns (string memory) {
        return _uris[agentId];
    }

    // Test helper: establish a known agentId -> owner mapping without registerAgent.
    function setOwner(uint256 id, address owner) external {
        _owners[id] = owner;
    }
}
