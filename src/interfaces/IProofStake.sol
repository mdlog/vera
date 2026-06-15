// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

struct Mandate {
    uint256 maxLeverageX;        // e.g. 3 = 3x max
    uint256 maxPositionSizePct;  // 1..100 percent of capital
    uint256 maxDrawdownBps;      // basis points (1500 = 15%)
    uint256 maxDailyLossBps;     // basis points
    bytes32[] allowedAssets;     // e.g. keccak256("BTCUSDT")
}

struct Decision {
    bytes32 assetId;    // must be in mandate.allowedAssets
    uint8 side;         // 0 = long, 1 = short
    uint256 sizePct;    // percent of capital
    uint256 leverageX;  // leverage multiple
}

interface IERC8004Identity {
    function ownerOf(uint256 agentId) external view returns (address);
    function identityURI(uint256 agentId) external view returns (string memory);
}

interface IRiskMandate {
    event MandatePublished(uint256 indexed agentId, uint256 indexed version);
    event StrategyAmended(uint256 indexed agentId, uint256 indexed version, string postmortemURI);
    function publishMandate(uint256 agentId, Mandate calldata m) external returns (uint256 version);
    function amendStrategy(uint256 agentId, Mandate calldata m, string calldata postmortemURI) external returns (uint256 newVersion);
    function currentVersion(uint256 agentId) external view returns (uint256);
    function mandateOf(uint256 agentId, uint256 version) external view returns (Mandate memory);
}

interface IDecisionLog {
    event DecisionCommitted(uint256 indexed commitId, uint256 indexed agentId, bytes32 commitHash, uint256 mandateVersion);
    event DecisionRevealed(uint256 indexed commitId, uint256 indexed agentId, bytes32 thesisHash);
    function commitDecision(uint256 agentId, bytes32 commitHash, uint256 mandateVersion) external returns (uint256 commitId);
    function revealDecision(uint256 commitId, Decision calldata d, bytes32 nonce, bytes32 thesisHash) external;
    function getCommit(uint256 commitId) external view returns (uint256 agentId, bytes32 commitHash, uint256 mandateVersion, bool revealed, uint256 timestamp);
    function getReveal(uint256 commitId) external view returns (Decision memory d, bytes32 thesisHash);
}

interface IBondVault {
    event BondDeposited(uint256 indexed agentId, uint256 amount);
    event BondWithdrawRequested(uint256 indexed agentId, uint256 amount, uint256 unlockAt);
    event BondLocked(uint256 indexed agentId);
    event BondUnlocked(uint256 indexed agentId);
    event BondWithdrawn(uint256 indexed agentId, uint256 amount);
    event Slashed(uint256 indexed agentId, uint256 amount, bytes32 reasonHash);
    function depositBond(uint256 agentId, uint256 amount) external;
    function requestWithdraw(uint256 agentId, uint256 amount) external;
    function withdrawBond(uint256 agentId) external;
    function lockForClaim(uint256 agentId) external;    // only insurancePool
    function unlockForClaim(uint256 agentId) external;  // only insurancePool
    function slash(uint256 agentId, uint256 amount, bytes32 reasonHash) external; // only registry
    function bondOf(uint256 agentId) external view returns (uint256);
    function isLocked(uint256 agentId) external view returns (bool);
}

interface IReputationOracle {
    event OutcomeRecorded(uint256 indexed agentId, int256 realizedPnlBps, uint256 weight, bytes32 evidenceHash);
    event ScoreUpdated(uint256 indexed agentId, uint256 newScore);
    event AttesterSet(address indexed attester, bool allowed);
    function recordOutcome(uint256 agentId, int256 realizedPnlBps, uint256 weight, bytes32 evidenceHash) external; // only allowlisted attester
    function scoreOf(uint256 agentId) external view returns (uint256);
    function setAttester(address attester, bool allowed) external; // onlyOwner
}

interface IInsurancePool {
    event Seeded(uint256 amount);
    event PoolFunded(uint256 amount);
    event ClaimFiled(uint256 indexed claimId, uint256 indexed agentId, uint256 amount);
    event ClaimResolved(uint256 indexed claimId, bool approved, uint256 payout);
    event PayoutSent(uint256 indexed claimId, address indexed to, uint256 amount);
    function seed(uint256 amount) external;
    function fundFromSlash(uint256 amount) external; // only bondVault
    function fileClaim(uint256 agentId, uint256 amount, bytes32 evidenceHash) external returns (uint256 claimId);
    function resolveClaim(uint256 claimId, bool approved) external; // only resolver(owner for MVP)
    function coverageCap(uint256 agentId) external view returns (uint256);
    function poolBalance() external view returns (uint256);
    function activeClaims(uint256 agentId) external view returns (uint256);
}

interface IProofStakeRegistry {
    function isEligible(uint256 agentId, uint256 minBond, uint256 minScore) external view returns (bool);
    function getAgentProfile(uint256 agentId) external view returns (uint256 bond, uint256 score, uint256 activeClaimsCount, uint256 coverageCapValue, string memory identityURI);
    function triggerSlash(uint256 agentId, uint256 amount, bytes32 reasonHash) external; // only mandateMonitor
    function feeBps() external view returns (uint256);
}

interface IMandateMonitor {
    event MandateChecked(uint256 indexed commitId, bool violated);
    event ViolationDetected(uint256 indexed commitId, uint256 indexed agentId, bytes32 reasonHash);
    function checkAndEnforce(uint256 commitId) external;
    function isViolation(uint256 commitId) external view returns (bool violated, bytes32 reasonHash);
}
