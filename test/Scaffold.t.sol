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
