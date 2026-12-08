// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {JointlyFeeVault} from "../src/JointlyFeeVault.sol";
import {Jointly} from "../src/Jointly.sol";
import {JointWallet} from "../src/JointWallet.sol";

contract Coin is ERC20 {
    constructor() ERC20("Coin", "COIN") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// Something a wallet can call: records what it got, can be told to fail.
contract Shop {
    uint256 public paid;
    address public buyer;
    string public item;

    function buy(string calldata what) external payable {
        require(bytes(what).length > 0, "nothing to buy");
        paid += msg.value;
        buyer = msg.sender;
        item = what;
    }
}

/// Tries to send a second ready proposal while the first one is being sent.
contract Reenter {
    JointWallet public w;
    uint256 public other;

    function setUp_(JointWallet w_, uint256 other_) external {
        w = w_;
        other = other_;
    }

    function poke() external payable {
        w.execute(other);
    }
}

contract Refuser {
    receive() external payable {
        revert("no");
    }
}

contract JointlyTest is Test {
    JointlyFeeVault vault;
    Jointly f;
    Coin coin;

    address owner = makeAddr("owner");
    address ana = makeAddr("ana");
    address ben = makeAddr("ben");
    address cai = makeAddr("cai");
    address dee = makeAddr("dee");
    address shopkeeper = makeAddr("shopkeeper");
    address stranger = makeAddr("stranger");

    uint256 constant DAY = 1 days;

    function setUp() public {
        vault = new JointlyFeeVault(owner, owner);
        f = new Jointly(owner, payable(address(vault)), 50);
        coin = new Coin();
    }

    function _wallet(uint8 threshold) internal returns (JointWallet w) {
        address[] memory m = new address[](3);
        (m[0], m[1], m[2]) = (ana, ben, cai);
        vm.prank(ana);
        w = JointWallet(payable(f.create("Team", m, threshold)));
    }

    function test_paysHypeOnceEnoughApprove() public {
        JointWallet w = _wallet(2);
        assertTrue(f.isWallet(address(w)));
        assertEq(w.threshold(), 2);
        assertEq(w.feeBps(), 50);
        vm.deal(dee, 100 ether);
        vm.prank(dee);
        (bool ok,) = address(w).call{value: 20 ether}("");
        assertTrue(ok);

        vm.prank(ana);
        uint256 id = w.proposePay(address(0), shopkeeper, 10 ether, 3 * DAY, "rent");
        JointWallet.ProposalView memory v = w.getProposal(id);
        assertEq(v.approvers.length, 1);
        assertFalse(v.ready);

        // One approval isn't enough.
        vm.prank(ana);
        vm.expectRevert(JointWallet.NotReady.selector);
        w.execute(id);

        vm.prank(ben);
        w.approve(id, false);
        assertTrue(w.getProposal(id).ready);
        assertEq(shopkeeper.balance, 0);

        vm.prank(cai); // any member can send it once it's ready
        w.execute(id);
        assertEq(shopkeeper.balance, 10 ether);
        assertEq(address(vault).balance, 0.05 ether);
        assertEq(address(w).balance, 20 ether - 10.05 ether);
        assertEq(uint256(w.getProposal(id).proposal.state), uint256(JointWallet.State.Done));

        vm.prank(ben);
        vm.expectRevert(JointWallet.NotOpen.selector);
        w.execute(id);
    }

    function test_approveCanSendInOneStep() public {
        JointWallet w = _wallet(2);
        vm.deal(address(w), 5 ether);
        vm.prank(ana);
        uint256 id = w.proposePay(address(0), shopkeeper, 1 ether, DAY, "");
        vm.prank(ben);
        w.approve(id, true);
        assertEq(shopkeeper.balance, 1 ether);

        // With `run` but not enough approvals it only approves.
        JointWallet w3 = _wallet(3);
        vm.deal(address(w3), 5 ether);
        vm.prank(ana);
        id = w3.proposePay(address(0), shopkeeper, 1 ether, DAY, "");
        vm.prank(ben);
        w3.approve(id, true);
        assertEq(shopkeeper.balance, 1 ether);
        vm.prank(cai);
        w3.approve(id, true);
        assertEq(shopkeeper.balance, 2 ether);
    }

    function test_notEnoughHypeWaitsUntilFunded() public {
        JointWallet w = _wallet(1);
        vm.deal(address(w), 10 ether); // 10 isn't enough: the fee comes on top
        vm.prank(ana);
        uint256 id = w.proposePay(address(0), shopkeeper, 10 ether, DAY, "");
        vm.prank(ana);
        vm.expectRevert(JointWallet.NotEnoughHype.selector);
        w.execute(id);
        assertTrue(w.getProposal(id).ready);
        vm.deal(address(w), 10.05 ether);
        vm.prank(ana);
        w.execute(id);
        assertEq(address(w).balance, 0);
        assertEq(shopkeeper.balance, 10 ether);
    }

    function test_tokensMoveWithNoFee() public {
        JointWallet w = _wallet(2);
        coin.mint(address(w), 1000e18);
        vm.prank(ben);
        uint256 id = w.proposePay(address(coin), shopkeeper, 400e18, DAY, "coins");
        vm.prank(cai);
        w.approve(id, true);
        assertEq(coin.balanceOf(shopkeeper), 400e18);
        assertEq(coin.balanceOf(address(w)), 600e18);
        assertEq(address(vault).balance, 0);

        // More than it holds fails and stays open.
        vm.prank(ben);
        id = w.proposePay(address(coin), shopkeeper, 601e18, DAY, "");
        vm.prank(cai);
        vm.expectRevert();
        w.approve(id, true);
        assertEq(uint256(w.getProposal(id).proposal.state), uint256(JointWallet.State.Open));
    }

    function test_onlyMembersAct() public {
        JointWallet w = _wallet(2);
        vm.deal(address(w), 5 ether);
        vm.startPrank(stranger);
        vm.expectRevert(JointWallet.NotMember.selector);
        w.proposePay(address(0), stranger, 1 ether, DAY, "");
        vm.stopPrank();
        vm.prank(ana);
        uint256 id = w.proposePay(address(0), stranger, 1 ether, DAY, "");
        vm.startPrank(stranger);
        vm.expectRevert(JointWallet.NotMember.selector);
        w.approve(id, true);
        vm.expectRevert(JointWallet.NotMember.selector);
        w.execute(id);
        vm.expectRevert(JointWallet.NotMember.selector);
        w.revoke(id);
        vm.expectRevert(JointWallet.NotMember.selector);
        w.cancel(id);
        vm.stopPrank();
    }

    function test_revokeExpiryAndCancel() public {
        JointWallet w = _wallet(2);
        vm.deal(address(w), 5 ether);
        vm.prank(ana);
        uint256 id = w.proposePay(address(0), shopkeeper, 1 ether, DAY, "");
        vm.prank(ben);
        w.approve(id, false);
        vm.prank(ben);
        w.revoke(id);
        assertFalse(w.getProposal(id).ready);
        vm.prank(ben);
        vm.expectRevert(JointWallet.BadProposal.selector); // nothing to revoke
        w.revoke(id);

        // Expired: can't approve or send, even with enough approvals.
        vm.prank(ben);
        w.approve(id, false);
        vm.warp(block.timestamp + DAY);
        JointWallet.ProposalView memory v = w.getProposal(id);
        assertTrue(v.expired);
        assertFalse(v.ready);
        vm.prank(cai);
        vm.expectRevert(JointWallet.NotOpen.selector);
        w.execute(id);
        vm.prank(cai);
        vm.expectRevert(JointWallet.NotOpen.selector);
        w.approve(id, false);

        // Only the proposer cancels.
        vm.prank(ana);
        id = w.proposePay(address(0), shopkeeper, 1 ether, DAY, "");
        vm.prank(ben);
        vm.expectRevert(JointWallet.NotMember.selector);
        w.cancel(id);
        vm.prank(ana);
        w.cancel(id);
        vm.prank(ben);
        vm.expectRevert(JointWallet.NotOpen.selector);
        w.approve(id, true);
        assertEq(shopkeeper.balance, 0);
    }

    function test_proposalRules() public {
        JointWallet w = _wallet(2);
        vm.startPrank(ana);
        vm.expectRevert(JointWallet.BadProposal.selector);
        w.proposePay(address(0), address(0), 1, DAY, "");
        vm.expectRevert(JointWallet.BadProposal.selector);
        w.proposePay(address(0), address(w), 1, DAY, "");
        vm.expectRevert(JointWallet.BadProposal.selector);
        w.proposePay(address(0), ben, 0, DAY, "");
        vm.expectRevert(JointWallet.BadLife.selector);
        w.proposePay(address(0), ben, 1, 59 minutes, "");
        vm.expectRevert(JointWallet.BadLife.selector);
        w.proposePay(address(0), ben, 1, 31 days, "");
        vm.expectRevert(JointWallet.BadNote.selector);
        w.proposePay(address(0), ben, 1, DAY, string(new bytes(141)));
        vm.expectRevert(JointWallet.BadProposal.selector); // calldata to a wallet with no code
        w.proposeCall(ben, 0, hex"12345678", DAY, "");
        vm.expectRevert(JointWallet.BadProposal.selector);
        w.proposeCall(address(w), 0, "", DAY, "");
        address[] memory m = new address[](2);
        (m[0], m[1]) = (ana, ana);
        vm.expectRevert(JointWallet.BadMembers.selector);
        w.proposeMembers(m, 1, DAY, "");
        (m[0], m[1]) = (ana, ben);
        vm.expectRevert(JointWallet.BadMembers.selector);
        w.proposeMembers(m, 3, DAY, "");
        vm.expectRevert(JointWallet.BadMembers.selector);
        w.proposeMembers(m, 0, DAY, "");
        vm.stopPrank();
    }

    function test_memberChanges() public {
        JointWallet w = _wallet(2);
        vm.deal(address(w), 10 ether);

        // A payment ben approved, still waiting.
        vm.prank(cai);
        uint256 pay = w.proposePay(address(0), shopkeeper, 1 ether, 7 * DAY, "");
        vm.prank(ben);
        w.approve(pay, false);
        assertTrue(w.getProposal(pay).ready);

        // Replace ben with dee and need all three.
        address[] memory m = new address[](3);
        (m[0], m[1], m[2]) = (ana, cai, dee);
        vm.prank(ana);
        uint256 id = w.proposeMembers(m, 3, DAY, "ben leaves");
        vm.prank(cai);
        w.approve(id, true);
        assertFalse(w.isMember(ben));
        assertTrue(w.isMember(dee));
        assertEq(w.threshold(), 3);
        assertEq(w.members().length, 3);

        // ben's approval no longer counts; cai's still does.
        JointWallet.ProposalView memory v = w.getProposal(pay);
        assertEq(v.approvers.length, 1);
        assertEq(v.approvers[0], cai);
        assertFalse(v.ready);
        vm.prank(ben);
        vm.expectRevert(JointWallet.NotMember.selector);
        w.approve(pay, true);

        // The factory lists dee's wallets; ben keeps it in his list but isn't a member.
        assertEq(f.walletsOf(dee).length, 1);
        assertEq(f.walletsOf(ben)[0], address(w));

        // Add ben back: his old approval stays void.
        address[] memory m2 = new address[](4);
        (m2[0], m2[1], m2[2], m2[3]) = (ana, cai, dee, ben);
        vm.prank(dee);
        id = w.proposeMembers(m2, 2, DAY, "ben's back");
        vm.prank(ana);
        w.approve(id, false);
        vm.prank(cai);
        w.approve(id, true);
        assertTrue(w.isMember(ben));
        assertFalse(w.hasApproved(pay, ben));
        assertEq(f.walletsOf(ben).length, 1); // listed once

        // With threshold 2, cai + dee send it.
        vm.prank(dee);
        w.approve(pay, true);
        assertEq(shopkeeper.balance, 1 ether);

        // Only wallets can list members.
        vm.expectRevert(Jointly.NotWallet.selector);
        f.noteMembers(m);
    }

    function test_callsOtherContracts() public {
        JointWallet w = _wallet(2);
        Shop shop = new Shop();
        vm.deal(address(w), 10 ether);
        vm.prank(ana);
        uint256 id = w.proposeCall(address(shop), 2 ether, abi.encodeCall(Shop.buy, ("desk")), DAY, "desk");
        vm.prank(ben);
        w.approve(id, true);
        assertEq(shop.paid(), 2 ether);
        assertEq(shop.buyer(), address(w));
        assertEq(shop.item(), "desk");
        assertEq(address(vault).balance, 0.01 ether);

        // A failing call reverts with its reason and stays open.
        vm.prank(ana);
        id = w.proposeCall(address(shop), 0, abi.encodeCall(Shop.buy, ("")), DAY, "");
        vm.prank(ben);
        vm.expectRevert(bytes("nothing to buy"));
        w.approve(id, true);
        assertEq(uint256(w.getProposal(id).proposal.state), uint256(JointWallet.State.Open));

        // Plain HYPE to a wallet that refuses it fails too.
        Refuser r = new Refuser();
        vm.prank(ana);
        id = w.proposePay(address(0), address(r), 1 ether, DAY, "");
        vm.prank(ben);
        vm.expectRevert(bytes("no"));
        w.approve(id, true);
    }

    function test_cantSendTwoAtOnce() public {
        JointWallet w = _wallet(1);
        Reenter r = new Reenter();
        address[] memory m = new address[](4);
        (m[0], m[1], m[2], m[3]) = (ana, ben, cai, address(r));
        vm.prank(ana);
        uint256 id = w.proposeMembers(m, 1, DAY, "");
        vm.prank(ana);
        w.execute(id);
        vm.deal(address(w), 10 ether);
        vm.prank(ana);
        uint256 other = w.proposePay(address(0), shopkeeper, 1 ether, DAY, "");
        r.setUp_(w, other);
        vm.prank(ana);
        id = w.proposeCall(address(r), 0, abi.encodeCall(Reenter.poke, ()), DAY, "");
        vm.prank(ana);
        vm.expectRevert(JointWallet.Locked.selector);
        w.execute(id);
        assertEq(shopkeeper.balance, 0);
    }

    function test_receivesWithLittleGasAndHoldsNfts() public {
        JointWallet w = _wallet(2);
        vm.deal(dee, 1 ether);
        vm.prank(dee);
        (bool ok,) = address(w).call{value: 1 ether, gas: 30_000}("");
        assertTrue(ok);
        assertEq(address(w).balance, 1 ether);
        assertEq(w.onERC721Received(address(0), address(0), 0, ""), JointWallet.onERC721Received.selector);
    }

    function test_createRulesAndInit() public {
        address[] memory m = new address[](2);
        (m[0], m[1]) = (ana, ben);
        vm.expectRevert(JointWallet.BadName.selector);
        f.create("", m, 1);
        vm.expectRevert(JointWallet.BadName.selector);
        f.create(string(new bytes(49)), m, 1);
        vm.expectRevert(JointWallet.BadMembers.selector);
        f.create("x", m, 3);
        vm.expectRevert(JointWallet.BadMembers.selector);
        f.create("x", new address[](0), 1);
        (m[0], m[1]) = (ana, address(0));
        vm.expectRevert(JointWallet.BadMembers.selector);
        f.create("x", m, 1);
        address[] memory big = new address[](21);
        for (uint256 i; i < 21; ++i) {
            big[i] = address(uint160(1000 + i));
        }
        vm.expectRevert(JointWallet.BadMembers.selector);
        f.create("x", big, 1);

        JointWallet w = _wallet(2);
        vm.expectRevert(JointWallet.AlreadyInitialized.selector);
        w.initialize("again", m, 1, payable(stranger), 0);
        JointWallet impl = JointWallet(payable(f.implementation()));
        vm.expectRevert(JointWallet.AlreadyInitialized.selector);
        impl.initialize("x", m, 1, payable(stranger), 0);

        assertEq(f.walletCount(), 1);
        assertEq(f.getWallets(0, 10)[0], address(w));
        assertEq(f.createdBy(ana)[0], address(w));
        assertEq(f.walletsOf(cai)[0], address(w));
        assertEq(f.getWallets(5, 10).length, 0);
    }

    function test_feeIsFixedPerWallet() public {
        JointWallet a = _wallet(1);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        vm.prank(stranger);
        f.setFee(0);
        vm.prank(owner);
        vm.expectRevert(Jointly.InvalidConfig.selector);
        f.setFee(201);
        vm.prank(owner);
        f.setFee(200);
        JointWallet b = _wallet(1);
        assertEq(a.feeBps(), 50);
        assertEq(b.feeBps(), 200);
        vm.deal(address(a), 2 ether);
        vm.startPrank(ana);
        a.approve(a.proposePay(address(0), shopkeeper, 1 ether, DAY, ""), true);
        vm.stopPrank();
        assertEq(address(vault).balance, 0.005 ether);

        vm.prank(stranger);
        vault.withdraw();
        assertEq(owner.balance, 0.005 ether);
    }

    function testFuzz_everythingAddsUp(uint96 funded, uint96 amount, uint16 fee, uint8 n, uint8 t) public {
        fee = uint16(bound(fee, 0, 200));
        n = uint8(bound(n, 1, 20));
        t = uint8(bound(t, 1, n));
        vm.prank(owner);
        f.setFee(fee);
        address[] memory m = new address[](n);
        for (uint256 i; i < n; ++i) {
            m[i] = address(uint160(0x1000 + i));
        }
        JointWallet w = JointWallet(payable(f.create("Fuzz", m, t)));
        vm.deal(address(w), funded);
        amount = uint96(bound(amount, 1, type(uint96).max));
        vm.prank(m[0]);
        uint256 id = w.proposePay(address(0), shopkeeper, amount, DAY, "");
        for (uint256 i = 1; i < t; ++i) {
            assertFalse(w.getProposal(id).ready);
            vm.prank(m[i]);
            w.approve(id, false);
        }
        assertTrue(w.getProposal(id).ready);
        uint256 cost = uint256(amount) + uint256(amount) * fee / 10_000;
        vm.prank(m[n - 1]);
        if (cost > funded) {
            vm.expectRevert(JointWallet.NotEnoughHype.selector);
            w.execute(id);
            return;
        }
        w.execute(id);
        assertEq(shopkeeper.balance, amount);
        assertEq(address(vault).balance, cost - amount);
        assertEq(address(w).balance, uint256(funded) - cost);
    }
}
