// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {JointlyFeeVault} from "../src/JointlyFeeVault.sol";
import {Jointly} from "../src/Jointly.sol";
import {JointWallet} from "../src/JointWallet.sol";

interface IBills {
    function create(
        address payee,
        address payer,
        address token,
        uint128 amount,
        uint40 due,
        bool parts,
        string calldata memo
    ) external returns (uint256 id);
    function pay(uint256 id, uint128 amount) external payable;
}

/// A 2-of-3 wallet on a fork of Elysium: it's paid by a live Bill, pays HYPE and $ROOM out, and pays a live Bill itself
/// through a Call proposal. Skipped unless ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract JointlyFork -vv
contract JointlyForkTest is Test {
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;
    IBills constant BILLS = IBills(0xb3eEF5a2171AD232957de8dEd39FD960CeC45e06);

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function test_sharedWallet() public {
        JointlyFeeVault vault = new JointlyFeeVault(address(this), makeAddr("treasury"));
        Jointly f = new Jointly(address(this), payable(address(vault)), 50);
        address[] memory m = new address[](3);
        (address ana, address ben, address cai) = (makeAddr("ana"), makeAddr("ben"), makeAddr("cai"));
        (m[0], m[1], m[2]) = (ana, ben, cai);
        vm.prank(ana);
        JointWallet w = JointWallet(payable(f.create("Studio", m, 2)));

        // A client pays the wallet's bill on the live Bills contract.
        address client = makeAddr("client");
        vm.deal(client, 50 ether);
        vm.prank(ana);
        uint256 bill = BILLS.create(address(w), client, address(0), 20 ether, 0, false, "Logo work");
        vm.prank(client);
        BILLS.pay{value: 20 ether}(bill, 20 ether);
        uint256 got = address(w).balance;
        assertGt(got, 19.5 ether); // after Bills' own fee
        console2.log("wallet got from the bill (HYPE e18):", got);

        // Pay a freelancer 10 HYPE: ana proposes, ben approves and sends.
        address dev = makeAddr("dev");
        vm.prank(ana);
        uint256 id = w.proposePay(address(0), dev, 10 ether, 3 days, "Design work");
        vm.prank(ben);
        w.approve(id, true);
        assertEq(dev.balance, 10 ether);
        assertEq(address(vault).balance, 0.05 ether);

        // $ROOM moves with no fee.
        deal(ROOM, address(w), 1_000_000 ether);
        vm.prank(cai);
        id = w.proposePay(ROOM, dev, 250_000 ether, 1 days, "ROOM bonus");
        vm.prank(ana);
        w.approve(id, true);
        assertEq(IERC20(ROOM).balanceOf(dev), 250_000 ether);
        assertEq(IERC20(ROOM).balanceOf(address(w)), 750_000 ether);

        // The wallet pays a live bill itself with a Call proposal.
        address host = makeAddr("host");
        vm.prank(host);
        uint256 rent = BILLS.create(host, address(w), address(0), 2 ether, 0, false, "Studio rent");
        vm.prank(ben);
        id = w.proposeCall(address(BILLS), 2 ether, abi.encodeCall(IBills.pay, (rent, 2 ether)), 1 days, "Rent");
        vm.prank(cai);
        w.approve(id, true);
        assertGt(host.balance, 1.9 ether);
        assertEq(address(vault).balance, 0.06 ether);
        assertEq(address(w).balance, got - 10.05 ether - 2.01 ether);
        console2.log("wallet left (HYPE e18):", address(w).balance);
    }
}
