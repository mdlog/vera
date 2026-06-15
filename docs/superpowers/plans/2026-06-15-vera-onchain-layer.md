# VERA On-Chain Layer (Plan 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and test the 7 ProofStake/VERA smart contracts on Mantle (Foundry, TDD) that make an AI trading agent's decisions verifiable (commit-reveal), bonded, auto-slashable by its own on-chain risk mandate, and insured for delegators.

**Architecture:** Seven self-contained contracts behind one locked interface (`src/interfaces/IProofStake.sol`). `DecisionLog` records commit-reveal decisions; `RiskMandate` stores objective per-agent rules; `MandateMonitor` (triggered by an off-chain keeper) deterministically detects mandate violations from revealed data and calls `ProofStakeRegistry.triggerSlash`; `BondVault` holds/locks/slashes bond; `InsurancePool` pays delegators within a solvency cap; `ReputationOracle` scores agents from verified outcomes. ERC-8004 identity is read via a mock for MVP. An end-to-end Foundry test (Task 8) walks the full live-demo cycle.

**Tech Stack:** Solidity ^0.8.24, Foundry (forge-std), Mantle testnet. Self-contained (no OpenZeppelin); 18-decimal MockERC20 and MockERC8004Identity for tests. TDD with frequent commits.

**Spec:** `docs/superpowers/specs/2026-06-15-vera-accountable-trader-design.md`

**Build order:** Task 0 (scaffold) -> 1 RiskMandate -> 2 DecisionLog -> 3 BondVault -> 4 ReputationOracle -> 5 InsurancePool -> 6 ProofStakeRegistry -> 7 MandateMonitor -> 8 integration.

---

### Task 0: Project scaffold + mocks + shared interface

**Files:**
- Create: `foundry.toml`
- Create: `src/interfaces/IProofStake.sol`
- Create: `test/mocks/MockERC20.sol`
- Create: `test/mocks/MockERC8004Identity.sol`
- Test: `test/Scaffold.t.sol`

- [ ] **Step 1: Initialize the Foundry project and pin config.**

The working dir already contains `docs/` and the PRD files (non-empty) and is **not** a git repo, so `forge init` on its own would fail and the per-task `git commit` steps would have no repo. Initialize git first, add a `.gitignore`, then install `forge-std` directly (avoids `forge init`'s non-empty-dir error and the `Counter` scaffold), and pin `foundry.toml`.

```bash
git init -q 2>/dev/null || true
printf 'out/\ncache/\nlib/\n.env\nnode_modules/\nbroadcast/\n' > .gitignore
mkdir -p src/interfaces test/mocks
forge install foundry-rs/forge-std --no-commit 2>/dev/null || forge install foundry-rs/forge-std
# sanity: forge-std must be present before any test runs
test -f lib/forge-std/src/Test.sol && echo "forge-std OK"
```

Write `foundry.toml`:

```toml
[profile.default]
src = "src"
out = "out"
libs = ["lib"]
solc = "0.8.24"
optimizer = true
optimizer_runs = 200
remappings = ["forge-std/=lib/forge-std/src/"]
```

- [ ] **Step 2: Create the LOCKED shared interface file VERBATIM.**

```solidity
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
```

- [ ] **Step 3: Write the failing scaffold test with FULL test code.**

This references `MockERC20` and `MockERC8004Identity`, which do not exist yet, so it must fail to compile.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockERC20} from "./mocks/MockERC20.sol";
import {MockERC8004Identity} from "./mocks/MockERC8004Identity.sol";

contract ScaffoldTest is Test {
    MockERC20 internal token;
    MockERC8004Identity internal identity;

    address internal agentOwner = makeAddr("agentOwner");

    function setUp() public {
        token = new MockERC20("Bond", "BND");
        identity = new MockERC8004Identity();
    }

    function test_TokenMetadataAndMint() public {
        assertEq(token.name(), "Bond");
        assertEq(token.symbol(), "BND");
        assertEq(token.decimals(), 18);

        token.mint(agentOwner, 1_000e18);
        assertEq(token.balanceOf(agentOwner), 1_000e18);
        assertEq(token.totalSupply(), 1_000e18);
    }

    function test_TransferAndAllowance() public {
        token.mint(address(this), 500e18);

        address spender = makeAddr("spender");
        token.approve(spender, 200e18);
        assertEq(token.allowance(address(this), spender), 200e18);

        vm.prank(spender);
        token.transferFrom(address(this), agentOwner, 150e18);
        assertEq(token.balanceOf(agentOwner), 150e18);
        assertEq(token.allowance(address(this), spender), 50e18);
    }

    function test_RegisterAgentAssignsIncrementingIds() public {
        uint256 id1 = identity.registerAgent(agentOwner, "ipfs://agent1");
        uint256 id2 = identity.registerAgent(agentOwner, "ipfs://agent2");

        assertEq(id1, 1);
        assertEq(id2, 2);
        assertEq(identity.ownerOf(id1), agentOwner);
        assertEq(identity.identityURI(id1), "ipfs://agent1");
    }

    function test_SetOwnerHelperEstablishesKnownAgentId() public {
        uint256 agentId = 42;
        identity.setOwner(agentId, agentOwner);
        assertEq(identity.ownerOf(agentId), agentOwner);
    }
}
```

- [ ] **Step 4: Run the scaffold test and confirm it FAILS.**

Expected failure: compilation error because `test/mocks/MockERC20.sol` and `test/mocks/MockERC8004Identity.sol` do not exist yet (unresolved imports).

```bash
forge test --match-contract ScaffoldTest -vvv
```

- [ ] **Step 5: Implement the minimal 18-decimal MockERC20.**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract MockERC20 {
    string public name;
    string public symbol;
    uint256 public totalSupply;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(string memory name_, string memory symbol_) {
        name = name_;
        symbol = symbol_;
    }

    function decimals() external pure returns (uint8) {
        return 18;
    }

    function mint(address to, uint256 amount) external {
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "ERC20: insufficient allowance");
        if (allowed != type(uint256).max) {
            allowance[from][msg.sender] = allowed - amount;
        }
        _transfer(from, to, amount);
        return true;
    }

    function _transfer(address from, address to, uint256 amount) internal {
        require(balanceOf[from] >= amount, "ERC20: insufficient balance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}
```

- [ ] **Step 6: Implement the SINGLE identity mock MockERC8004Identity.**

```solidity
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
```

- [ ] **Step 7: Run the scaffold test and confirm it PASSES.**

Expected: all four `ScaffoldTest` tests pass; the mocks now compile and resolve.

```bash
forge test --match-contract ScaffoldTest -vvv
```

- [ ] **Step 8: Commit the scaffold.**

```bash
git add foundry.toml src/interfaces/IProofStake.sol test/mocks/MockERC20.sol test/mocks/MockERC8004Identity.sol test/Scaffold.t.sol
git commit -m "Task 0: project scaffold, MockERC20 + MockERC8004Identity mocks, locked IProofStake interface, sanity test"
```

---

### Task 1: RiskMandate

**Files:**
- Create: `src/RiskMandate.sol`
- Test: `test/RiskMandate.t.sol`

- [ ] **Step 1: Write failing test for publishMandate happy path + the unauthorized-publisher guard**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {RiskMandate} from "../src/RiskMandate.sol";
import {Mandate, IRiskMandate} from "../src/interfaces/IProofStake.sol";
import {MockERC8004Identity} from "./mocks/MockERC8004Identity.sol";

contract RiskMandateTest is Test {
    RiskMandate internal riskMandate;
    MockERC8004Identity internal identity;

    address internal agentOwner = makeAddr("agentOwner");
    address internal stranger = makeAddr("stranger");
    uint256 internal constant AGENT_ID = 1;

    event MandatePublished(uint256 indexed agentId, uint256 indexed version);
    event StrategyAmended(uint256 indexed agentId, uint256 indexed version, string postmortemURI);

    function setUp() public {
        identity = new MockERC8004Identity();
        riskMandate = new RiskMandate(address(identity));
        identity.setOwner(AGENT_ID, agentOwner);
    }

    function _sampleMandate() internal pure returns (Mandate memory m) {
        bytes32[] memory assets = new bytes32[](1);
        assets[0] = keccak256("BTCUSDT");
        m = Mandate({
            maxLeverageX: 3,
            maxPositionSizePct: 25,
            maxDrawdownBps: 1500,
            maxDailyLossBps: 500,
            allowedAssets: assets
        });
    }

    function test_PublishMandate_StoresAndIncrementsVersion() public {
        Mandate memory m = _sampleMandate();

        vm.expectEmit(true, true, false, false);
        emit MandatePublished(AGENT_ID, 1);

        vm.prank(agentOwner);
        uint256 version = riskMandate.publishMandate(AGENT_ID, m);

        assertEq(version, 1);
        assertEq(riskMandate.currentVersion(AGENT_ID), 1);

        Mandate memory stored = riskMandate.mandateOf(AGENT_ID, 1);
        assertEq(stored.maxLeverageX, 3);
        assertEq(stored.maxPositionSizePct, 25);
        assertEq(stored.maxDrawdownBps, 1500);
        assertEq(stored.maxDailyLossBps, 500);
        assertEq(stored.allowedAssets.length, 1);
        assertEq(stored.allowedAssets[0], keccak256("BTCUSDT"));
    }

    function test_PublishMandate_RevertsForNonOwner() public {
        Mandate memory m = _sampleMandate();

        vm.prank(stranger);
        vm.expectRevert(bytes("not agent owner"));
        riskMandate.publishMandate(AGENT_ID, m);
    }

    function test_AmendStrategy_BumpsVersionAndEmitsPostmortem() public {
        Mandate memory m = _sampleMandate();

        vm.prank(agentOwner);
        riskMandate.publishMandate(AGENT_ID, m);

        Mandate memory m2 = _sampleMandate();
        m2.maxLeverageX = 5;

        vm.expectEmit(true, true, false, true);
        emit StrategyAmended(AGENT_ID, 2, "ipfs://postmortem");

        vm.prank(agentOwner);
        uint256 newVersion = riskMandate.amendStrategy(AGENT_ID, m2, "ipfs://postmortem");

        assertEq(newVersion, 2);
        assertEq(riskMandate.currentVersion(AGENT_ID), 2);

        Mandate memory stored = riskMandate.mandateOf(AGENT_ID, 2);
        assertEq(stored.maxLeverageX, 5);

        Mandate memory original = riskMandate.mandateOf(AGENT_ID, 1);
        assertEq(original.maxLeverageX, 3);
    }
}
```

- [ ] **Step 2: Run the test, expecting FAIL (RiskMandate.sol does not exist yet, so the contract import is unresolved and compilation fails)**

```bash
forge test --match-contract RiskMandateTest -vvv
```

- [ ] **Step 3: Write minimal full implementation of RiskMandate**

```solidity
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
```

- [ ] **Step 4: Run the test, expecting PASS (publish stores + increments, non-owner reverts with "not agent owner", amend bumps version and emits postmortem URI)**

```bash
forge test --match-contract RiskMandateTest -vvv
```

- [ ] **Step 5: Commit the RiskMandate contract and tests**

```bash
git add src/RiskMandate.sol test/RiskMandate.t.sol
git commit -m "feat: RiskMandate with versioned publish/amend and owner-gated writes"
```

---

### Task 2: DecisionLog

**Files:**
- Create: `src/DecisionLog.sol`
- Test: `test/DecisionLog.t.sol`

- [ ] **Step 1: Write failing test for commit + reveal happy path and the most important guard (commitHash mismatch on reveal)**
```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {DecisionLog} from "../src/DecisionLog.sol";
import {RiskMandate} from "../src/RiskMandate.sol";
import {MockERC8004Identity} from "./mocks/MockERC8004Identity.sol";
import {Mandate, Decision} from "../src/interfaces/IProofStake.sol";

// NOTE: the contract handle is named `decisionLog`, NOT `log` — `log` collides with
// forge-std StdAssertions' inherited `event log(string)` and fails to compile.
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
```

- [ ] **Step 2: Run the test, expecting FAIL (DecisionLog does not exist yet, so the contract import fails to compile)**
```bash
forge test --match-contract DecisionLogTest -vvv
```

- [ ] **Step 3: Write minimal DecisionLog implementation**
```solidity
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
```

- [ ] **Step 4: Run the test, expecting PASS**
```bash
forge test --match-contract DecisionLogTest -vvv
```

- [ ] **Step 5: Commit**
```bash
git add src/DecisionLog.sol test/DecisionLog.t.sol
git commit -m "feat: DecisionLog commit-reveal with ownership and mandate version checks"
```

---

### Task 3: BondVault

**Files:**
- Create: `src/BondVault.sol`
- Test: `test/BondVault.t.sol`

- [ ] **Step 1: Write failing test for depositBond happy path + auth guard**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {BondVault} from "../src/BondVault.sol";
import {MockERC20} from "./mocks/MockERC20.sol";
import {MockERC8004Identity} from "./mocks/MockERC8004Identity.sol";

contract BondVaultTest is Test {
    BondVault internal vault;
    MockERC20 internal token;
    MockERC8004Identity internal identity;

    address internal agentOwner = makeAddr("agentOwner");
    address internal registry = makeAddr("registry");
    address internal pool = makeAddr("pool");
    uint256 internal constant AGENT_ID = 1;

    function setUp() public {
        token = new MockERC20("Bond", "BND");
        identity = new MockERC8004Identity();
        vault = new BondVault(address(token), address(identity));
        vault.setRegistry(registry);
        vault.setInsurancePool(pool);

        identity.setOwner(AGENT_ID, agentOwner);

        token.mint(agentOwner, 1_000e18);
        vm.prank(agentOwner);
        token.approve(address(vault), type(uint256).max);
    }

    function test_DepositBondHappyPath() public {
        vm.prank(agentOwner);
        vault.depositBond(AGENT_ID, 100e18);

        assertEq(vault.bondOf(AGENT_ID), 100e18);
        assertEq(token.balanceOf(address(vault)), 100e18);
    }

    function test_DepositBondRevertsForNonOwner() public {
        address attacker = makeAddr("attacker");
        token.mint(attacker, 100e18);
        vm.startPrank(attacker);
        token.approve(address(vault), type(uint256).max);
        vm.expectRevert(bytes("not agent owner"));
        vault.depositBond(AGENT_ID, 100e18);
        vm.stopPrank();
    }
}
```

- [ ] **Step 2: Run the test, expecting FAILURE (compile error: src/BondVault.sol does not exist yet)**

```bash
forge test --match-contract BondVaultTest -vvv
```

- [ ] **Step 3: Write minimal implementation of BondVault with deposit + withdraw flow**

```solidity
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
```

- [ ] **Step 4: Run the test, expecting PASS**

```bash
forge test --match-contract BondVaultTest -vvv
```

- [ ] **Step 5: Add failing test for slash auth + withdraw cooldown guard**

```solidity
    function test_SlashOnlyRegistry() public {
        vm.prank(agentOwner);
        vault.depositBond(AGENT_ID, 100e18);

        bytes32 reason = keccak256("bad");

        // non-registry caller reverts
        vm.expectRevert(bytes("only registry"));
        vault.slash(AGENT_ID, 10e18, reason);

        // registry caller succeeds; tokens routed to pool via fundFromSlash
        vm.mockCall(
            pool,
            abi.encodeWithSignature("fundFromSlash(uint256)", uint256(10e18)),
            bytes("")
        );
        vm.prank(registry);
        vault.slash(AGENT_ID, 10e18, reason);

        assertEq(vault.bondOf(AGENT_ID), 90e18);
        assertEq(token.balanceOf(pool), 10e18);
    }

    function test_WithdrawRevertsDuringCooldown() public {
        vm.prank(agentOwner);
        vault.depositBond(AGENT_ID, 100e18);

        vm.prank(agentOwner);
        vault.requestWithdraw(AGENT_ID, 40e18);

        // still within cooldown window
        vm.prank(agentOwner);
        vm.expectRevert(bytes("cooldown active"));
        vault.withdrawBond(AGENT_ID);

        // after cooldown, with no active claims, withdraw succeeds
        vm.warp(block.timestamp + 7 days);
        vm.mockCall(
            pool,
            abi.encodeWithSignature("activeClaims(uint256)", AGENT_ID),
            abi.encode(uint256(0))
        );
        vm.prank(agentOwner);
        vault.withdrawBond(AGENT_ID);

        assertEq(vault.bondOf(AGENT_ID), 60e18);
        assertEq(token.balanceOf(agentOwner), 940e18);
    }
```

- [ ] **Step 6: Run the test, expecting PASS (logic already covers slash auth + cooldown guard)**

```bash
forge test --match-contract BondVaultTest -vvv
```

- [ ] **Step 7: Commit**

```bash
git add src/BondVault.sol test/BondVault.t.sol
git commit -m "feat: BondVault with deposit, cooldown withdraw, lock, and registry-gated slash"
```

---

### Task 4: ReputationOracle

**Files:**
- Create: `src/ReputationOracle.sol`
- Test: `test/ReputationOracle.t.sol`

- [ ] **Step 1: Write failing test — lazy-init to 500, setAttester gating, EMA update + ScoreUpdated event**
```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ReputationOracle} from "../src/ReputationOracle.sol";
import {IReputationOracle} from "../src/interfaces/IProofStake.sol";

contract ReputationOracleTest is Test {
    ReputationOracle internal oracle;
    address internal attester = makeAddr("attester");
    address internal stranger = makeAddr("stranger");
    uint256 internal constant AGENT_ID = 1;

    event OutcomeRecorded(uint256 indexed agentId, int256 realizedPnlBps, uint256 weight, bytes32 evidenceHash);
    event ScoreUpdated(uint256 indexed agentId, uint256 newScore);
    event AttesterSet(address indexed attester, bool allowed);

    function setUp() public {
        oracle = new ReputationOracle();
    }

    function test_scoreLazyInitializesTo500() public {
        assertEq(oracle.scoreOf(AGENT_ID), 500);
    }

    function test_setAttesterOnlyOwnerAndEmits() public {
        vm.expectEmit(true, false, false, true);
        emit AttesterSet(attester, true);
        oracle.setAttester(attester, true);

        vm.prank(stranger);
        vm.expectRevert(bytes("not owner"));
        oracle.setAttester(stranger, true);
    }

    function test_recordOutcomeOnlyAllowlistedAttester() public {
        vm.prank(stranger);
        vm.expectRevert(bytes("not attester"));
        oracle.recordOutcome(AGENT_ID, 5000, 50, keccak256("evidence"));
    }

    function test_recordOutcomePositivePnlRaisesScoreViaEma() public {
        oracle.setAttester(attester, true);

        // alpha = 50, target = 1000 (pnl >= 0); newScore = (500*50 + 1000*50)/100 = 750
        vm.prank(attester);
        vm.expectEmit(true, false, false, true);
        emit OutcomeRecorded(AGENT_ID, 5000, 50, keccak256("evidence"));
        vm.expectEmit(true, false, false, true);
        emit ScoreUpdated(AGENT_ID, 750);
        oracle.recordOutcome(AGENT_ID, 5000, 50, keccak256("evidence"));

        assertEq(oracle.scoreOf(AGENT_ID), 750);
    }

    function test_recordOutcomeNegativePnlLowersScoreWithWeightClamp() public {
        oracle.setAttester(attester, true);

        // weight 0 clamps alpha to 1, target = 0 (pnl < 0); newScore = (500*99 + 0*1)/100 = 495
        vm.prank(attester);
        oracle.recordOutcome(AGENT_ID, -1, 0, keccak256("loss"));
        assertEq(oracle.scoreOf(AGENT_ID), 495);

        // weight 1000 clamps alpha to 100, target = 0; newScore = (495*0 + 0*100)/100 = 0
        vm.prank(attester);
        oracle.recordOutcome(AGENT_ID, -1, 1000, keccak256("loss"));
        assertEq(oracle.scoreOf(AGENT_ID), 0);
    }
}
```

- [ ] **Step 2: Run the test — expect FAIL (ReputationOracle contract does not exist yet, so compilation fails)**
```bash
forge test --match-contract ReputationOracleTest -vvv
```

- [ ] **Step 3: Write minimal implementation of `src/ReputationOracle.sol`**
```solidity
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
```

- [ ] **Step 4: Run the test — expect PASS (all 5 cases green)**
```bash
forge test --match-contract ReputationOracleTest -vvv
```

- [ ] **Step 5: Commit**
```bash
git add src/ReputationOracle.sol test/ReputationOracle.t.sol
git commit -m "feat: ReputationOracle with lazy-init 500 score and EMA outcome updates"
```

---

### Task 5: InsurancePool

**Files:**
- Create: `src/InsurancePool.sol`
- Test: `test/InsurancePool.t.sol`
- Reuses (from prior tasks): `src/interfaces/IProofStake.sol`, `test/mocks/MockERC20.sol`, `test/mocks/MockERC8004Identity.sol`, `src/BondVault.sol`

- [ ] **Step 1: Write failing test for seed/poolBalance, coverageCap, and the fileClaim -> resolveClaim(approved) payout path**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {InsurancePool} from "../src/InsurancePool.sol";
import {BondVault} from "../src/BondVault.sol";
import {MockERC20} from "./mocks/MockERC20.sol";
import {MockERC8004Identity} from "./mocks/MockERC8004Identity.sol";

contract InsurancePoolTest is Test {
    MockERC20 token;
    MockERC8004Identity identity;
    BondVault bondVault;
    InsurancePool pool;

    uint256 constant AGENT = 1;
    uint256 constant CAP = 1_000e18;
    address agentOwner = makeAddr("agentOwner");
    address resolver; // = address(this) (owner)

    function setUp() public {
        resolver = address(this);
        token = new MockERC20("Bond", "BND");
        identity = new MockERC8004Identity();
        bondVault = new BondVault(address(token), address(identity));
        pool = new InsurancePool(address(token), address(bondVault), CAP);
        bondVault.setRegistry(makeAddr("registry"));
        bondVault.setInsurancePool(address(pool));

        identity.setOwner(AGENT, agentOwner);

        // give agentOwner a bond so coverageCap has a bondOf component
        token.mint(agentOwner, 500e18);
        vm.startPrank(agentOwner);
        token.approve(address(bondVault), 500e18);
        bondVault.depositBond(AGENT, 500e18);
        vm.stopPrank();

        // seed the pool from the resolver/owner
        token.mint(resolver, 10_000e18);
        token.approve(address(pool), type(uint256).max);
        pool.seed(2_000e18);
    }

    function testSeedTracksPoolBalance() public {
        assertEq(pool.poolBalance(), 2_000e18);
        assertEq(token.balanceOf(address(pool)), 2_000e18);
    }

    function testCoverageCapIsMinOfBondAndCap() public {
        // bondOf = 500e18, capValue = 1_000e18 -> min = 500e18
        assertEq(pool.coverageCap(AGENT), 500e18);
    }

    function testFileAndResolveApprovedPaysCappedAmount() public {
        bytes32 evidence = keccak256("evidence");
        uint256 claimId = pool.fileClaim(AGENT, 800e18, evidence);

        assertEq(pool.activeClaims(AGENT), 1);
        assertTrue(bondVault.isLocked(AGENT));

        uint256 filerBefore = token.balanceOf(address(this));
        pool.resolveClaim(claimId, true);

        // payout = min(800e18 claim, 500e18 coverageCap, 2_000e18 pool) = 500e18
        assertEq(token.balanceOf(address(this)) - filerBefore, 500e18);
        assertEq(pool.poolBalance(), 1_500e18);
        assertEq(pool.activeClaims(AGENT), 0);
        assertFalse(bondVault.isLocked(AGENT));
    }
}
```

- [ ] **Step 2: Run the test, expecting FAILURE (InsurancePool.sol does not exist yet, so compilation fails)**

```bash
forge test --match-contract InsurancePoolTest -vvv
```

- [ ] **Step 3: Write the minimal InsurancePool implementation**

```solidity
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
```

- [ ] **Step 4: Run the test, expecting PASS**

```bash
forge test --match-contract InsurancePoolTest -vvv
```

- [ ] **Step 5: Write failing test for the resolveClaim(false) path (no payout, but still decrements activeClaims and unlocks) and the fundFromSlash access guard**

```solidity
    function testResolveRejectedNoPayoutButUnlocks() public {
        bytes32 evidence = keccak256("evidence");
        uint256 claimId = pool.fileClaim(AGENT, 800e18, evidence);
        assertEq(pool.activeClaims(AGENT), 1);
        assertTrue(bondVault.isLocked(AGENT));

        uint256 filerBefore = token.balanceOf(address(this));
        pool.resolveClaim(claimId, false);

        assertEq(token.balanceOf(address(this)), filerBefore);
        assertEq(pool.poolBalance(), 2_000e18);
        assertEq(pool.activeClaims(AGENT), 0);
        assertFalse(bondVault.isLocked(AGENT));
    }

    function testFundFromSlashOnlyBondVault() public {
        vm.prank(makeAddr("attacker"));
        vm.expectRevert("only bondVault");
        pool.fundFromSlash(100e18);
    }
```

- [ ] **Step 6: Run the test, expecting PASS (the Step 3 implementation already satisfies these; this locks in the reject path and access guard)**

```bash
forge test --match-contract InsurancePoolTest -vvv
```

- [ ] **Step 7: Commit**

```bash
git add src/InsurancePool.sol test/InsurancePool.t.sol
git commit -m "feat: InsurancePool with seed, coverageCap, file/resolve claim payout (capped), and bondVault-gated fundFromSlash"
```

---

### Task 6: ProofStakeRegistry

**Files:**
- Create: `src/ProofStakeRegistry.sol`
- Test: `test/ProofStakeRegistry.t.sol`

- [ ] **Step 1: Write failing test for getAgentProfile aggregation + onlyMandateMonitor triggerSlash guard**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ProofStakeRegistry} from "../src/ProofStakeRegistry.sol";
import {MockERC20} from "./mocks/MockERC20.sol";
import {MockERC8004Identity} from "./mocks/MockERC8004Identity.sol";
import {BondVault} from "../src/BondVault.sol";
import {ReputationOracle} from "../src/ReputationOracle.sol";
import {InsurancePool} from "../src/InsurancePool.sol";
import {DecisionLog} from "../src/DecisionLog.sol";
import {RiskMandate} from "../src/RiskMandate.sol";

contract ProofStakeRegistryTest is Test {
    MockERC20 token;
    MockERC8004Identity identity;
    BondVault bondVault;
    ReputationOracle reputation;
    InsurancePool pool;
    DecisionLog decisionLog;
    RiskMandate riskMandate;
    ProofStakeRegistry registry;

    address agentOwner = makeAddr("agentOwner");
    address monitor = makeAddr("monitor");
    uint256 agentId = 1;

    function setUp() public {
        token = new MockERC20("Bond", "BND");
        identity = new MockERC8004Identity();
        identity.setOwner(agentId, agentOwner);

        riskMandate = new RiskMandate(address(identity));
        decisionLog = new DecisionLog(address(identity), address(riskMandate));
        bondVault = new BondVault(address(token), address(identity));
        reputation = new ReputationOracle();
        pool = new InsurancePool(address(token), address(bondVault), 1_000e18);
        registry = new ProofStakeRegistry(
            address(bondVault),
            address(reputation),
            address(pool),
            address(decisionLog),
            address(riskMandate),
            address(identity)
        );

        bondVault.setRegistry(address(registry));
        bondVault.setInsurancePool(address(pool));
        registry.setMandateMonitor(monitor);

        token.mint(agentOwner, 1_000e18);
        vm.startPrank(agentOwner);
        token.approve(address(bondVault), type(uint256).max);
        bondVault.depositBond(agentId, 500e18);
        vm.stopPrank();
    }

    function test_getAgentProfile_aggregates() public view {
        (
            uint256 bond,
            uint256 score,
            uint256 activeClaimsCount,
            uint256 coverageCapValue,
            string memory uri
        ) = registry.getAgentProfile(agentId);
        assertEq(bond, 500e18);
        assertEq(score, 500);
        assertEq(activeClaimsCount, 0);
        assertEq(coverageCapValue, 500e18);
        assertEq(bytes(uri).length, 0);
    }

    function test_isEligible_truthTable() public view {
        assertTrue(registry.isEligible(agentId, 500e18, 500));
        assertFalse(registry.isEligible(agentId, 500e18 + 1, 500));
        assertFalse(registry.isEligible(agentId, 500e18, 501));
    }

    function test_feeBps_isConstant() public view {
        assertEq(registry.feeBps(), 100);
    }

    function test_triggerSlash_onlyMandateMonitor() public {
        vm.expectRevert(bytes("not mandateMonitor"));
        registry.triggerSlash(agentId, 1e18, keccak256("r"));
    }

    function test_triggerSlash_forwardsToBondVault() public {
        vm.prank(monitor);
        registry.triggerSlash(agentId, 100e18, keccak256("violation"));
        assertEq(bondVault.bondOf(agentId), 400e18);
    }
}
```

- [ ] **Step 2: Run the test, expect FAIL (ProofStakeRegistry does not exist yet, so compilation fails)**

```bash
forge test --match-contract ProofStakeRegistryTest -vvv
```

- [ ] **Step 3: Write the minimal full ProofStakeRegistry implementation**

```solidity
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
```

- [ ] **Step 4: Run the test, expect PASS**

```bash
forge test --match-contract ProofStakeRegistryTest -vvv
```

- [ ] **Step 5: Commit**

```bash
git add src/ProofStakeRegistry.sol test/ProofStakeRegistry.t.sol
git commit -m "feat(registry): ProofStakeRegistry profile aggregation, eligibility, constant feeBps, mandateMonitor-gated triggerSlash"
```

---

### Task 7: MandateMonitor

**Files:**
- Create: `src/MandateMonitor.sol`
- Test: `test/MandateMonitor.t.sol`
- Reuse (from earlier tasks): `src/interfaces/IProofStake.sol`, `test/mocks/MockERC8004Identity.sol`, `src/RiskMandate.sol`, `src/DecisionLog.sol`

> **Wiring note (NOT exercised in this task — it is verified in Task 8 integration):** for `checkAndEnforce` to actually slash and record reputation, the deployed `MandateMonitor` MUST be (a) set as the registry's mandate monitor via `registry.setMandateMonitor(address(monitor))` so `registry.triggerSlash` accepts its calls, and (b) allowlisted via `reputationOracle.setAttester(address(monitor), true)` so `recordOutcome` accepts its calls. In this task's unit tests we drive `MandateMonitor` against lightweight mock registry/oracle so we can assert calls in isolation.

- [ ] **Step 1: Write failing test for `isViolation` (happy path = compliant decision + the single most important guard = leverage breach)**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MandateMonitor} from "../src/MandateMonitor.sol";
import {RiskMandate} from "../src/RiskMandate.sol";
import {DecisionLog} from "../src/DecisionLog.sol";
import {MockERC8004Identity} from "./mocks/MockERC8004Identity.sol";
import {
    IProofStakeRegistry,
    IReputationOracle,
    Mandate,
    Decision
} from "../src/interfaces/IProofStake.sol";

// Minimal mock registry: records triggerSlash calls and answers getAgentProfile.bond.
contract MockRegistry is IProofStakeRegistry {
    uint256 public bond;
    uint256 public lastSlashAgentId;
    uint256 public lastSlashAmount;
    bytes32 public lastSlashReason;
    uint256 public slashCount;

    function setBond(uint256 b) external {
        bond = b;
    }

    function isEligible(uint256, uint256, uint256) external pure returns (bool) {
        return true;
    }

    function getAgentProfile(uint256)
        external
        view
        returns (uint256, uint256, uint256, uint256, string memory)
    {
        return (bond, 500, 0, 0, "");
    }

    function triggerSlash(uint256 agentId, uint256 amount, bytes32 reasonHash) external {
        lastSlashAgentId = agentId;
        lastSlashAmount = amount;
        lastSlashReason = reasonHash;
        slashCount++;
    }

    function feeBps() external pure returns (uint256) {
        return 100;
    }
}

// Minimal mock oracle: records recordOutcome calls.
contract MockOracle is IReputationOracle {
    uint256 public recordCount;
    int256 public lastPnl;

    function recordOutcome(uint256, int256 realizedPnlBps, uint256, bytes32) external {
        lastPnl = realizedPnlBps;
        recordCount++;
    }

    function scoreOf(uint256) external pure returns (uint256) {
        return 500;
    }

    function setAttester(address, bool) external {}
}

contract MandateMonitorTest is Test {
    MockERC8004Identity identity;
    RiskMandate riskMandate;
    DecisionLog decisionLog;
    MockRegistry registry;
    MockOracle oracle;
    MandateMonitor monitor;

    uint256 constant AGENT = 1;
    address agentOwner = makeAddr("agentOwner");
    bytes32 constant BTC = keccak256("BTCUSDT");
    bytes32 constant NONCE = keccak256("nonce");
    bytes32 constant THESIS = keccak256("thesis");

    function setUp() public {
        identity = new MockERC8004Identity();
        identity.setOwner(AGENT, agentOwner);

        riskMandate = new RiskMandate(address(identity));
        decisionLog = new DecisionLog(address(identity), address(riskMandate));
        registry = new MockRegistry();
        oracle = new MockOracle();
        monitor = new MandateMonitor(
            address(decisionLog),
            address(riskMandate),
            address(registry),
            address(oracle),
            10000
        );

        // Publish a mandate: max 3x leverage, max 50% size, BTC allowed.
        bytes32[] memory assets = new bytes32[](1);
        assets[0] = BTC;
        Mandate memory m = Mandate({
            maxLeverageX: 3,
            maxPositionSizePct: 50,
            maxDrawdownBps: 1500,
            maxDailyLossBps: 500,
            allowedAssets: assets
        });
        vm.prank(agentOwner);
        riskMandate.publishMandate(AGENT, m);
    }

    function _commitReveal(Decision memory d) internal returns (uint256 commitId) {
        bytes32 commitHash = keccak256(abi.encode(d, NONCE));
        vm.prank(agentOwner);
        commitId = decisionLog.commitDecision(AGENT, commitHash, 1);
        vm.prank(agentOwner);
        decisionLog.revealDecision(commitId, d, NONCE, THESIS);
    }

    function test_isViolation_compliantDecisionIsNotViolation() public {
        Decision memory d = Decision({assetId: BTC, side: 0, sizePct: 40, leverageX: 2});
        uint256 commitId = _commitReveal(d);

        (bool violated, bytes32 reasonHash) = monitor.isViolation(commitId);
        assertFalse(violated);
        assertEq(reasonHash, bytes32(0));
    }

    function test_isViolation_leverageBreachIsViolation() public {
        Decision memory d = Decision({assetId: BTC, side: 0, sizePct: 40, leverageX: 5});
        uint256 commitId = _commitReveal(d);

        (bool violated, bytes32 reasonHash) = monitor.isViolation(commitId);
        assertTrue(violated);
        assertEq(reasonHash, keccak256("LEVERAGE"));
    }
}
```

- [ ] **Step 2: Run the test — expect FAIL (compile error: `src/MandateMonitor.sol` does not exist yet)**

```bash
forge test --match-contract MandateMonitorTest -vvv
```

- [ ] **Step 3: Write minimal `src/MandateMonitor.sol` implementing `isViolation`, `checkAndEnforce`, idempotency guard, and ownership**

```solidity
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
```

- [ ] **Step 4: Run the test — expect PASS (`isViolation` returns false for compliant decision, true with `keccak256("LEVERAGE")` for the leverage breach)**

```bash
forge test --match-contract MandateMonitorTest -vvv
```

- [ ] **Step 5: Add failing tests for `checkAndEnforce` (slash + reputation on violation) and the idempotency no-op (second call does nothing)**

```solidity
    function test_checkAndEnforce_violationSlashesAndRecordsOutcome() public {
        registry.setBond(1000e18);
        Decision memory d = Decision({assetId: BTC, side: 0, sizePct: 40, leverageX: 5});
        uint256 commitId = _commitReveal(d);

        monitor.checkAndEnforce(commitId);

        // penaltyBps == 10000 -> full bond slashed.
        assertEq(registry.slashCount(), 1);
        assertEq(registry.lastSlashAgentId(), AGENT);
        assertEq(registry.lastSlashAmount(), 1000e18);
        assertEq(registry.lastSlashReason(), keccak256("LEVERAGE"));
        assertEq(oracle.recordCount(), 1);
        assertEq(oracle.lastPnl(), -10000);
        assertTrue(monitor.checked(commitId));
    }

    function test_checkAndEnforce_idempotentSecondCallIsNoOp() public {
        registry.setBond(1000e18);
        Decision memory d = Decision({assetId: BTC, side: 0, sizePct: 40, leverageX: 5});
        uint256 commitId = _commitReveal(d);

        monitor.checkAndEnforce(commitId);
        monitor.checkAndEnforce(commitId); // second call: silent no-op, no extra slash/record.

        assertEq(registry.slashCount(), 1);
        assertEq(oracle.recordCount(), 1);
    }
```

- [ ] **Step 6: Run the test — expect PASS (violation path slashes full bond once and records outcome once; the second `checkAndEnforce` is a silent no-op leaving counts at 1)**

```bash
forge test --match-contract MandateMonitorTest -vvv
```

- [ ] **Step 7: Commit**

```bash
git add src/MandateMonitor.sol test/MandateMonitor.t.sol
git commit -m "feat: MandateMonitor with isViolation + idempotent checkAndEnforce"
```

---

### Task 8: End-to-end integration test

**Files:**
- Test: `test/Integration.t.sol`

- [ ] **Step 1: Write the full end-to-end integration test (FAILING).** Deploys every contract + mock with the pinned constructor signatures, wires the circular deps via onlyOwner setters, seeds the pool, then walks the entire lifecycle in one test: register agent, publish mandate, deposit bond, commit/reveal a VIOLATING decision, enforce (slash + score drop + pool funded), file + resolve a victim claim (payout bounded by coverageCap & pool), amend strategy, compliant commit/reveal, record a positive outcome and assert score recovery. Calls `checkAndEnforce` twice to assert idempotent no-op.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

import {MockERC20} from "./mocks/MockERC20.sol";
import {MockERC8004Identity} from "./mocks/MockERC8004Identity.sol";

import {RiskMandate} from "../src/RiskMandate.sol";
import {DecisionLog} from "../src/DecisionLog.sol";
import {BondVault} from "../src/BondVault.sol";
import {ReputationOracle} from "../src/ReputationOracle.sol";
import {InsurancePool} from "../src/InsurancePool.sol";
import {ProofStakeRegistry} from "../src/ProofStakeRegistry.sol";
import {MandateMonitor} from "../src/MandateMonitor.sol";

import {Mandate, Decision} from "../src/interfaces/IProofStake.sol";

contract IntegrationTest is Test {
    MockERC20 internal token;
    MockERC8004Identity internal identity;

    RiskMandate internal riskMandate;
    DecisionLog internal decisionLog;
    BondVault internal bondVault;
    ReputationOracle internal reputation;
    InsurancePool internal pool;
    ProofStakeRegistry internal registry;
    MandateMonitor internal monitor;

    address internal agentOwner = makeAddr("agentOwner");
    address internal victim = makeAddr("victim");
    address internal funder = makeAddr("funder");

    uint256 internal constant AGENT_ID = 1;
    uint256 internal constant BOND_AMOUNT = 1_000e18;
    uint256 internal constant POOL_SEED = 5_000e18;
    uint256 internal constant CAP_VALUE = 2_000e18;
    uint256 internal constant PENALTY_BPS = 5_000; // 50% slash: residual bond keeps coverageCap > 0 so the victim gets a real payout (coverageCap reads current bond; see MVP note)

    function setUp() public {
        // 1) mocks
        token = new MockERC20("Bond", "BND");
        identity = new MockERC8004Identity();

        // 2) contracts (pinned signatures)
        riskMandate = new RiskMandate(address(identity));
        decisionLog = new DecisionLog(address(identity), address(riskMandate));
        bondVault = new BondVault(address(token), address(identity));
        reputation = new ReputationOracle();
        pool = new InsurancePool(address(token), address(bondVault), CAP_VALUE);
        registry = new ProofStakeRegistry(
            address(bondVault),
            address(reputation),
            address(pool),
            address(decisionLog),
            address(riskMandate),
            address(identity)
        );
        monitor = new MandateMonitor(
            address(decisionLog),
            address(riskMandate),
            address(registry),
            address(reputation),
            PENALTY_BPS
        );

        // 3) wire circular deps
        bondVault.setRegistry(address(registry));
        bondVault.setInsurancePool(address(pool));
        registry.setMandateMonitor(address(monitor));
        reputation.setAttester(address(monitor), true);

        // 4) establish agent identity
        identity.setOwner(AGENT_ID, agentOwner);

        // 5) fund + seed pool
        token.mint(address(this), POOL_SEED);
        token.approve(address(pool), POOL_SEED);
        pool.seed(POOL_SEED);

        // 6) fund agent for bond deposit
        token.mint(agentOwner, BOND_AMOUNT);
    }

    function _allowedAssets() internal pure returns (bytes32[] memory a) {
        a = new bytes32[](1);
        a[0] = keccak256("BTCUSDT");
    }

    function _conservativeMandate() internal pure returns (Mandate memory m) {
        m = Mandate({
            maxLeverageX: 3,
            maxPositionSizePct: 50,
            maxDrawdownBps: 1500,
            maxDailyLossBps: 500,
            allowedAssets: _allowedAssets()
        });
    }

    function test_FullLifecycle() public {
        // --- publish mandate + deposit bond ---
        vm.startPrank(agentOwner);
        uint256 version = riskMandate.publishMandate(AGENT_ID, _conservativeMandate());
        assertEq(version, 1, "first mandate version is 1");

        token.approve(address(bondVault), BOND_AMOUNT);
        bondVault.depositBond(AGENT_ID, BOND_AMOUNT);
        assertEq(bondVault.bondOf(AGENT_ID), BOND_AMOUNT, "bond deposited");

        // --- commit a VIOLATING decision (leverage 10 > max 3) ---
        Decision memory bad = Decision({
            assetId: keccak256("BTCUSDT"),
            side: 0,
            sizePct: 40,
            leverageX: 10
        });
        bytes32 nonce = keccak256("nonce-1");
        bytes32 commitHash = keccak256(abi.encode(bad, nonce));
        uint256 commitId = decisionLog.commitDecision(AGENT_ID, commitHash, version);

        decisionLog.revealDecision(commitId, bad, nonce, keccak256("thesis-1"));
        vm.stopPrank();

        // pre-enforcement reputation is the lazy default
        assertEq(reputation.scoreOf(AGENT_ID), 500, "default score before outcome");

        // --- enforce: expect a 50% slash; residual bond keeps coverageCap > 0 ---
        (bool violated,) = monitor.isViolation(commitId);
        assertTrue(violated, "decision violates mandate");

        uint256 expectedSlash = BOND_AMOUNT * PENALTY_BPS / 10_000;
        monitor.checkAndEnforce(commitId);

        assertEq(bondVault.bondOf(AGENT_ID), BOND_AMOUNT - expectedSlash, "bond slashed");
        assertEq(pool.poolBalance(), POOL_SEED + expectedSlash, "pool funded from slash");
        assertEq(reputation.scoreOf(AGENT_ID), 0, "score dropped to 0 on violation");

        // idempotent: second enforce is a silent no-op (no further state change)
        monitor.checkAndEnforce(commitId);
        assertEq(bondVault.bondOf(AGENT_ID), BOND_AMOUNT - expectedSlash, "bond unchanged on re-enforce");
        assertEq(pool.poolBalance(), POOL_SEED + expectedSlash, "pool unchanged on re-enforce");

        // --- victim files a claim, owner resolves it true ---
        uint256 claimAmount = 3_000e18; // larger than cap to prove bounding
        vm.prank(victim);
        uint256 claimId = pool.fileClaim(AGENT_ID, claimAmount, keccak256("evidence"));
        assertEq(pool.activeClaims(AGENT_ID), 1, "active claim recorded");
        assertTrue(bondVault.isLocked(AGENT_ID), "bond locked while claim pending");

        uint256 cap = pool.coverageCap(AGENT_ID); // min(bondOf, CAP_VALUE)
        uint256 poolBefore = pool.poolBalance();
        uint256 expectedPayout = claimAmount;
        if (cap < expectedPayout) expectedPayout = cap;
        if (poolBefore < expectedPayout) expectedPayout = poolBefore;

        uint256 victimBefore = token.balanceOf(victim);
        pool.resolveClaim(claimId, true);

        assertEq(token.balanceOf(victim) - victimBefore, expectedPayout, "victim paid bounded payout");
        assertEq(pool.poolBalance(), poolBefore - expectedPayout, "pool reduced by payout");
        assertEq(pool.activeClaims(AGENT_ID), 0, "claim cleared");
        assertFalse(bondVault.isLocked(AGENT_ID), "bond unlocked after resolve");

        // --- amend strategy: new mandate version, then compliant commit/reveal ---
        vm.startPrank(agentOwner);
        uint256 newVersion = riskMandate.amendStrategy(AGENT_ID, _conservativeMandate(), "ipfs://postmortem");
        assertEq(newVersion, 2, "amended mandate is version 2");

        Decision memory good = Decision({
            assetId: keccak256("BTCUSDT"),
            side: 1,
            sizePct: 20,
            leverageX: 2
        });
        bytes32 nonce2 = keccak256("nonce-2");
        bytes32 commitHash2 = keccak256(abi.encode(good, nonce2));
        uint256 commitId2 = decisionLog.commitDecision(AGENT_ID, commitHash2, newVersion);
        decisionLog.revealDecision(commitId2, good, nonce2, keccak256("thesis-2"));
        vm.stopPrank();

        (bool violated2,) = monitor.isViolation(commitId2);
        assertFalse(violated2, "compliant decision does not violate");

        // --- record a positive outcome: score recovers above the post-slash 0 ---
        vm.prank(address(monitor));
        reputation.recordOutcome(AGENT_ID, 5_000, 100, keccak256("good-outcome"));
        assertGt(reputation.scoreOf(AGENT_ID), 0, "score recovers after positive outcome");
    }
}
```

- [ ] **Step 2: Run the integration test, expecting FAIL.** It fails because the implementation contracts and mocks under `src/` and `test/mocks/` are wired together for the first time end to end; any single contract not matching the pinned signatures, the lazy-500 reputation default, the slash-funds-pool flow, or the coverage-cap bounding will surface here.

```bash
forge test --match-contract IntegrationTest -vvv
```

- [ ] **Step 3: No new implementation needed — this task only consumes existing contracts.** If the test fails, the fix belongs in the relevant unit-tested contract (RiskMandate, DecisionLog, BondVault, ReputationOracle, InsurancePool, ProofStakeRegistry, or MandateMonitor) or its mock, NOT in `Integration.t.sol`. Re-confirm each contract matches its pinned constructor signature and the wiring order in `setUp` (`setRegistry` -> `setInsurancePool` -> `setMandateMonitor` -> `setAttester`) before re-running. Make the minimal correction in the owning contract, then proceed.

```bash
forge build
```

- [ ] **Step 4: Run the integration test, expecting PASS.** All lifecycle assertions hold: bond slashed by `BOND_AMOUNT * PENALTY_BPS / 10000`, pool funded by the slash, score dropped to 0, re-enforce is a no-op, victim payout bounded by `min(claimAmount, coverageCap, poolBalance)`, claim cleared and bond unlocked, mandate amended to version 2, compliant decision non-violating, and score recovered after a positive outcome.

```bash
forge test --match-contract IntegrationTest -vvv
```

- [ ] **Step 5: Commit the end-to-end integration test.**

```bash
git add test/Integration.t.sol
git commit -m "test: end-to-end ProofStake lifecycle integration test"
```

---

## Known MVP Simplifications (carry to Plan 2/3 & pitch)

- **Coverage snapshot:** `coverageCap` reads *current* bond, so a 100% slash zeroes coverage. The integration test uses a partial penalty so a residual bond keeps `coverageCap > 0`; production should snapshot coverage at `fileClaim` time. (Roadmap.)
- **Claim resolution** is owner/multisig (optimistic-escrow); decentralized jurors are roadmap.
- **MandateMonitor** reads bond via `registry.getAgentProfile().bond` (== `bondVault.bondOf`); the keeper only pays gas, the check is deterministic and reconstructable on-chain.
- **ERC-8004** is mocked for MVP; swap `MockERC8004Identity` for the real Mantle registry address once verified.
- **Bybit fill proof** (off-chain) is out of scope for this plan — handled in Plan 2 (agent runtime) as a semi-trusted attestation; roadmap zkTLS.
