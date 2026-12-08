// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {JointlyFeeVault} from "../src/JointlyFeeVault.sol";
import {Jointly} from "../src/Jointly.sol";

/**
 * Deploys Jointly on Elysium mainnet: the fee vault and the wallet factory (which deploys the wallet implementation).
 * The fee on HYPE sent out of wallets is FEE_BPS (0.5%).
 *
 *   forge script script/Deploy.s.sol --rpc-url <elysium rpc> --broadcast --account <keystore>
 */
contract Deploy is Script {
    function run() external returns (JointlyFeeVault vault, Jointly jointly) {
        if (block.chainid != 99901 && !vm.envOr("ALLOW_OTHER_CHAIN", false)) {
            revert("Not Elysium mainnet (chain 99901)");
        }
        vm.startBroadcast();
        address owner = vm.envOr("OWNER", msg.sender);
        address treasury = vm.envOr("TREASURY", owner);
        vault = new JointlyFeeVault(owner, treasury);
        jointly = new Jointly(owner, payable(address(vault)), uint16(vm.envOr("FEE_BPS", uint256(50))));
        vm.stopBroadcast();
        console2.log("JointlyFeeVault:", address(vault));
        console2.log("Jointly:        ", address(jointly));
        console2.log("JointWallet:    ", jointly.implementation());
        console2.log("Owner:", owner, "Treasury:", treasury);
        console2.log("Deployed at block (approx):", block.number);
    }
}
