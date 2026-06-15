// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {
    IDecisionLog,
    IERC8004Identity,
    IRiskMandate,
    Decision
} from "./interfaces/IProofStake.sol";

contract DecisionLog is IDecisionLog {
    IERC8004Identity public identity;
    IRiskMandate public riskMandate;

    struct Commit {
        uint256 agentId;
        bytes32 commitHash;
        uint256 mandateVersion;
        bool revealed;
        uint256 timestamp;
    }

    uint256 public commitCount;
    mapping(uint256 => Commit) private commits;
    mapping(uint256 => Decision) private reveals;
    mapping(uint256 => bytes32) private thesisHashes;

    constructor(address identity_, address riskMandate_) {
        identity = IERC8004Identity(identity_);
        riskMandate = IRiskMandate(riskMandate_);
    }

    function commitDecision(uint256 agentId, bytes32 commitHash, uint256 mandateVersion)
        external
        returns (uint256 commitId)
    {
        require(identity.ownerOf(agentId) == msg.sender, "not agent owner");
        require(mandateVersion <= riskMandate.currentVersion(agentId), "bad version");

        commitId = ++commitCount;
        commits[commitId] = Commit({
            agentId: agentId,
            commitHash: commitHash,
            mandateVersion: mandateVersion,
            revealed: false,
            timestamp: block.timestamp
        });

        emit DecisionCommitted(commitId, agentId, commitHash, mandateVersion);
    }

    function revealDecision(uint256 commitId, Decision calldata d, bytes32 nonce, bytes32 thesisHash)
        external
    {
        Commit storage c = commits[commitId];
        require(c.agentId != 0, "no commit");
        require(!c.revealed, "already revealed");
        require(keccak256(abi.encode(d, nonce)) == c.commitHash, "hash mismatch");

        c.revealed = true;
        reveals[commitId] = d;
        thesisHashes[commitId] = thesisHash;

        emit DecisionRevealed(commitId, c.agentId, thesisHash);
    }

    function getCommit(uint256 commitId)
        external
        view
        returns (uint256 agentId, bytes32 commitHash, uint256 mandateVersion, bool revealed, uint256 timestamp)
    {
        Commit storage c = commits[commitId];
        return (c.agentId, c.commitHash, c.mandateVersion, c.revealed, c.timestamp);
    }

    function getReveal(uint256 commitId)
        external
        view
        returns (Decision memory d, bytes32 thesisHash)
    {
        return (reveals[commitId], thesisHashes[commitId]);
    }
}
