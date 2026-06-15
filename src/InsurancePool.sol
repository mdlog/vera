// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IInsurancePool, IBondVault} from "./interfaces/IProofStake.sol";

interface IERC20Like {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

contract InsurancePool is IInsurancePool {
    address public owner;

    IERC20Like public immutable token;
    IBondVault public immutable bondVault;
    uint256 public immutable capValue;

    struct Claim {
        uint256 agentId;
        address filer;
        uint256 amount;
        bool resolved;
    }

    uint256 public poolBalance;
    uint256 public nextClaimId = 1;
    mapping(uint256 => Claim) public claims;
    mapping(uint256 => uint256) public activeClaims;

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    constructor(address token_, address bondVault_, uint256 capValue_) {
        owner = msg.sender;
        token = IERC20Like(token_);
        bondVault = IBondVault(bondVault_);
        capValue = capValue_;
    }

    function seed(uint256 amount) external {
        require(token.transferFrom(msg.sender, address(this), amount), "transfer failed");
        poolBalance += amount;
        emit Seeded(amount);
    }

    function fundFromSlash(uint256 amount) external {
        require(msg.sender == address(bondVault), "only bondVault");
        poolBalance += amount;
        emit PoolFunded(amount);
    }

    function fileClaim(uint256 agentId, uint256 amount, bytes32 evidenceHash) external returns (uint256 claimId) {
        claimId = nextClaimId++;
        claims[claimId] = Claim({agentId: agentId, filer: msg.sender, amount: amount, resolved: false});
        activeClaims[agentId] += 1;
        bondVault.lockForClaim(agentId);
        emit ClaimFiled(claimId, agentId, amount);
    }

    function resolveClaim(uint256 claimId, bool approved) external onlyOwner {
        Claim storage c = claims[claimId];
        require(!c.resolved, "already resolved");
        c.resolved = true;

        uint256 payout = 0;
        if (approved) {
            uint256 cap = coverageCap(c.agentId);
            payout = c.amount;
            if (cap < payout) payout = cap;
            if (poolBalance < payout) payout = poolBalance;
            if (payout > 0) {
                poolBalance -= payout;
                require(token.transfer(c.filer, payout), "transfer failed");
                emit PayoutSent(claimId, c.filer, payout);
            }
        }

        activeClaims[c.agentId] -= 1;
        bondVault.unlockForClaim(c.agentId);
        emit ClaimResolved(claimId, approved, payout);
    }

    function coverageCap(uint256 agentId) public view returns (uint256) {
        uint256 bond = bondVault.bondOf(agentId);
        return bond < capValue ? bond : capValue;
    }
}
