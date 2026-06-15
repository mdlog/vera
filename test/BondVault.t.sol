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
}
