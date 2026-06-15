// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";

import {MockERC20} from "../test/mocks/MockERC20.sol";
import {RiskMandate} from "../src/RiskMandate.sol";
import {DecisionLog} from "../src/DecisionLog.sol";
import {BondVault} from "../src/BondVault.sol";
import {ReputationOracle} from "../src/ReputationOracle.sol";
import {InsurancePool} from "../src/InsurancePool.sol";
import {MandateMonitor} from "../src/MandateMonitor.sol";
import {Mandate, Decision} from "../src/interfaces/IProofStake.sol";

/// @notice SINGLE-ACTOR lifecycle driver for the LIVE Mantle Sepolia deployment.
///         The deployer plays every role (owner / agent / keeper / victim /
///         attester) since it is the only funded account on testnet. Emits the
///         full commit -> slash -> claim -> payout -> amend -> recover trail so
///         the public explorer and the live dashboard show REAL VERA activity.
///
/// Run:
///   forge script script/DemoSepolia.s.sol:DemoSepoliaScript \
///     --broadcast --rpc-url $MANTLE_SEPOLIA_RPC_URL -vv
///   (reads DEPLOYER_PRIVATE_KEY from .env)
contract DemoSepoliaScript is Script {
    // ---- live deployed addresses (Mantle Sepolia, chain id 5003) ----
    address internal constant TOKEN = 0xE7522912b29b507683D5b7b465aCE93617772741;
    address internal constant REGISTRY = 0x6Ca1d8c52b7233c16b8121c2AC5eB6df4aB2D8a6;
    address internal constant REPUTATION = 0xfbd012f7967e323B93000a14eF7E3483bf08cF0e;
    address internal constant BONDVAULT = 0x34180359962793c312AaEC5627369995B1a87EC7;
    address internal constant INSURANCE = 0x3d0ECfDf0a315a7D38036406a3e837f2453962a8;
    address internal constant DECISIONLOG = 0xeD9788788928B00fb1303F6161301b6B30aBdc87;
    address internal constant RISKMANDATE = 0x48f87956781fC62AAe6743E7202005bA9D74311b;
    address internal constant MANDATEMONITOR = 0x30A2da5CB63487e07694cC3579d84d54d4Eb08fF;

    uint256 internal constant AGENT_ID = 1;
    uint256 internal constant BOND_AMOUNT = 1_000e18;

    uint256 internal key; // deployer key (set in run())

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

    function run() external {
        key = vm.envUint("DEPLOYER_PRIVATE_KEY");
        uint256 commitId = _publishBondViolate();
        _enforce(commitId);
        uint256 claimId = _fileClaim();
        _resolveClaim(claimId);
        _amendAndComply();
        _recordOutcome();
        _logFinalState();
    }

    // mandate v1 + bond + violating decision (leverage 10 > max 3)
    function _publishBondViolate() internal returns (uint256 commitId) {
        address me = vm.addr(key);
        vm.startBroadcast(key);
        uint256 version = RiskMandate(RISKMANDATE).publishMandate(AGENT_ID, _conservativeMandate());
        console2.log("publishMandate version:", version);

        MockERC20(TOKEN).mint(me, BOND_AMOUNT);
        MockERC20(TOKEN).approve(BONDVAULT, BOND_AMOUNT);
        BondVault(BONDVAULT).depositBond(AGENT_ID, BOND_AMOUNT);

        Decision memory bad = Decision({assetId: keccak256("BTCUSDT"), side: 0, sizePct: 40, leverageX: 10});
        bytes32 nonce = keccak256("nonce-1");
        bytes32 commitHash = keccak256(abi.encode(bad, nonce));
        commitId = DecisionLog(DECISIONLOG).commitDecision(AGENT_ID, commitHash, version);
        DecisionLog(DECISIONLOG).revealDecision(commitId, bad, nonce, keccak256("thesis-1"));
        console2.log("violating commitId:", commitId);
        vm.stopBroadcast();
    }

    // keeper: enforce -> auto-slash + score drop
    function _enforce(uint256 commitId) internal {
        vm.startBroadcast(key);
        MandateMonitor(MANDATEMONITOR).checkAndEnforce(commitId);
        vm.stopBroadcast();
    }

    // victim (same deployer here): file a claim
    function _fileClaim() internal returns (uint256 claimId) {
        vm.startBroadcast(key);
        claimId = InsurancePool(INSURANCE).fileClaim(AGENT_ID, 3_000e18, keccak256("evidence"));
        console2.log("claimId filed:", claimId);
        vm.stopBroadcast();
    }

    // resolver/owner: approve -> payout
    function _resolveClaim(uint256 claimId) internal {
        address me = vm.addr(key);
        vm.startBroadcast(key);
        uint256 before = MockERC20(TOKEN).balanceOf(me);
        InsurancePool(INSURANCE).resolveClaim(claimId, true);
        console2.log("payout received:", MockERC20(TOKEN).balanceOf(me) - before);
        vm.stopBroadcast();
    }

    // amend strategy v2 + compliant decision
    function _amendAndComply() internal {
        vm.startBroadcast(key);
        uint256 newVersion =
            RiskMandate(RISKMANDATE).amendStrategy(AGENT_ID, _conservativeMandate(), "ipfs://postmortem-1");
        console2.log("amendStrategy newVersion:", newVersion);

        Decision memory good = Decision({assetId: keccak256("BTCUSDT"), side: 1, sizePct: 20, leverageX: 2});
        bytes32 nonce2 = keccak256("nonce-2");
        bytes32 commitHash2 = keccak256(abi.encode(good, nonce2));
        uint256 commitId2 = DecisionLog(DECISIONLOG).commitDecision(AGENT_ID, commitHash2, newVersion);
        DecisionLog(DECISIONLOG).revealDecision(commitId2, good, nonce2, keccak256("thesis-2"));
        console2.log("compliant commitId:", commitId2);
        vm.stopBroadcast();
    }

    // attester (deployer owns the oracle): record positive outcome -> score recovers
    function _recordOutcome() internal {
        address me = vm.addr(key);
        vm.startBroadcast(key);
        ReputationOracle(REPUTATION).setAttester(me, true);
        ReputationOracle(REPUTATION).recordOutcome(AGENT_ID, 5_000, 100, keccak256("good-outcome"));
        vm.stopBroadcast();
    }

    function _logFinalState() internal view {
        console2.log("=== FINAL ON-CHAIN STATE (Sepolia, agent 1) ===");
        console2.log("scoreOf:", ReputationOracle(REPUTATION).scoreOf(AGENT_ID));
        console2.log("bondOf:", BondVault(BONDVAULT).bondOf(AGENT_ID));
        console2.log("poolBalance:", InsurancePool(INSURANCE).poolBalance());
        console2.log("currentVersion:", RiskMandate(RISKMANDATE).currentVersion(AGENT_ID));
    }
}
