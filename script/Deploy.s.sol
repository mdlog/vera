// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";

import {MockERC20} from "../test/mocks/MockERC20.sol";
import {MockERC8004Identity} from "../test/mocks/MockERC8004Identity.sol";

import {RiskMandate} from "../src/RiskMandate.sol";
import {DecisionLog} from "../src/DecisionLog.sol";
import {BondVault} from "../src/BondVault.sol";
import {ReputationOracle} from "../src/ReputationOracle.sol";
import {InsurancePool} from "../src/InsurancePool.sol";
import {ProofStakeRegistry} from "../src/ProofStakeRegistry.sol";
import {MandateMonitor} from "../src/MandateMonitor.sol";

/// @notice Deploys + wires the full ProofStake / AgentBond stack, mirroring
///         test/Integration.t.sol setUp. Mocks are deployed only when no real
///         ERC-8004 identity / bond token address is provided via env.
contract DeployScript is Script {
    // Config resolved from env, kept in storage to keep run() under the stack limit.
    uint256 internal capValue;
    uint256 internal penaltyBps;
    uint256 internal poolSeed;
    uint256 internal demoAgentId;
    address internal identityAddr;
    address internal tokenAddr;
    bool internal deployedMockToken;

    function run() external {
        uint256 deployerPrivateKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer = vm.addr(deployerPrivateKey);
        _loadConfig();

        vm.startBroadcast(deployerPrivateKey);

        _deployMocks(deployer);

        // ---- core contracts (pinned signatures, mirror Integration.t.sol setUp) ----
        RiskMandate riskMandate = new RiskMandate(identityAddr);
        DecisionLog decisionLog = new DecisionLog(identityAddr, address(riskMandate));
        BondVault bondVault = new BondVault(tokenAddr, identityAddr);
        ReputationOracle reputation = new ReputationOracle();
        InsurancePool pool = new InsurancePool(tokenAddr, address(bondVault), capValue);
        ProofStakeRegistry registry = new ProofStakeRegistry(
            address(bondVault),
            address(reputation),
            address(pool),
            address(decisionLog),
            address(riskMandate),
            identityAddr
        );
        MandateMonitor monitor = new MandateMonitor(
            address(decisionLog),
            address(riskMandate),
            address(registry),
            address(reputation),
            penaltyBps
        );

        // ---- wire circular deps ----
        bondVault.setRegistry(address(registry));
        bondVault.setInsurancePool(address(pool));
        registry.setMandateMonitor(address(monitor));
        reputation.setAttester(address(monitor), true);

        // ---- seed the insurance pool (only when we deployed a mintable mock token) ----
        if (deployedMockToken) {
            MockERC20(tokenAddr).mint(deployer, poolSeed);
            MockERC20(tokenAddr).approve(address(pool), poolSeed);
            pool.seed(poolSeed);
            console2.log("Pool seeded with:", poolSeed);
        } else {
            console2.log("Skipping pool.seed: BOND_TOKEN override set, fund + seed manually.");
        }

        vm.stopBroadcast();

        _logDeployment(riskMandate, decisionLog, bondVault, reputation, pool, registry, monitor);
    }

    function _loadConfig() internal {
        capValue = vm.envOr("CAP_VALUE", uint256(2_000e18));
        penaltyBps = vm.envOr("PENALTY_BPS", uint256(5_000));
        poolSeed = vm.envOr("POOL_SEED", uint256(5_000e18));
        demoAgentId = vm.envOr("DEMO_AGENT_ID", uint256(1));
    }

    function _deployMocks(address deployer) internal {
        // ---- identity (deploy mock if no override) ----
        identityAddr = vm.envOr("ERC8004_ADDRESS", address(0));
        if (identityAddr == address(0)) {
            MockERC8004Identity identity = new MockERC8004Identity();
            identity.setOwner(demoAgentId, deployer);
            identityAddr = address(identity);
            console2.log("MockERC8004Identity:", identityAddr);
            console2.log("  demo agentId:", demoAgentId);
            console2.log("  demo agent owner:", deployer);
        } else {
            console2.log("ERC8004Identity (override):", identityAddr);
        }

        // ---- bond token (deploy mock if no override) ----
        tokenAddr = vm.envOr("BOND_TOKEN", address(0));
        if (tokenAddr == address(0)) {
            tokenAddr = address(new MockERC20("Bond", "BND"));
            deployedMockToken = true;
            console2.log("MockERC20 (bond token):", tokenAddr);
        } else {
            console2.log("BondToken (override):", tokenAddr);
        }
    }

    function _logDeployment(
        RiskMandate riskMandate,
        DecisionLog decisionLog,
        BondVault bondVault,
        ReputationOracle reputation,
        InsurancePool pool,
        ProofStakeRegistry registry,
        MandateMonitor monitor
    ) internal view {
        console2.log("=== ProofStake / AgentBond deployment ===");
        console2.log("RiskMandate:", address(riskMandate));
        console2.log("DecisionLog:", address(decisionLog));
        console2.log("BondVault:", address(bondVault));
        console2.log("ReputationOracle:", address(reputation));
        console2.log("InsurancePool:", address(pool));
        console2.log("ProofStakeRegistry:", address(registry));
        console2.log("MandateMonitor:", address(monitor));
        console2.log("Identity:", identityAddr);
        console2.log("BondToken:", tokenAddr);
        console2.log("capValue:", capValue);
        console2.log("penaltyBps:", penaltyBps);
    }
}
