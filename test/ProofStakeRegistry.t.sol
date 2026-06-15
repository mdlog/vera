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
