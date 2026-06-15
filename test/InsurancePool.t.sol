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
}
