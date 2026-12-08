// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {JointWallet} from "./JointWallet.sol";

/**
 * @title Jointly
 * @notice Makes shared wallets. Each wallet is its own address (a minimal clone of one JointWallet) that holds HYPE and
 *         tokens and sends them only when enough of its members approve. See JointWallet for the rules.
 *
 *         The fee (`feeBps`, 0.5% at launch, at most 2%) is fixed per wallet when it's made and charged only on HYPE
 *         sent out of it. The owner can change only the fee for wallets made afterwards; it can't touch any wallet.
 *
 *         This contract also keeps, for every address, the wallets it has been made a member of (`walletsOf`). An
 *         address stays in that list after it's removed from a wallet; check `isMember` on the wallet.
 */
contract Jointly is Ownable2Step {
    uint16 public constant MAX_FEE_BPS = 200;

    address public immutable implementation;
    address payable public immutable feeVault;
    uint16 public feeBps;

    address[] private _wallets;
    mapping(address => bool) public isWallet;
    mapping(address member => address[]) private _walletsOf;
    mapping(address member => mapping(address wallet => bool)) private _listed;
    mapping(address creator => address[]) private _createdBy;

    event WalletCreated(
        address indexed wallet, address indexed creator, string name, address[] members, uint8 threshold, uint16 feeBps
    );
    event MemberListed(address indexed wallet, address indexed member);
    event FeeSet(uint16 feeBps);

    error InvalidConfig();
    error NotWallet();

    constructor(address owner_, address payable feeVault_, uint16 feeBps_) Ownable(owner_) {
        if (feeVault_ == address(0)) revert InvalidConfig();
        feeVault = feeVault_;
        implementation = address(new JointWallet());
        _setFee(feeBps_);
    }

    /// @notice Makes a shared wallet with `members` (1 to 20, no repeats) where `threshold` of them must approve
    ///         anything that leaves it.
    function create(string calldata name, address[] calldata members, uint8 threshold)
        external
        returns (address wallet)
    {
        wallet = Clones.clone(implementation);
        isWallet[wallet] = true;
        _wallets.push(wallet);
        _createdBy[msg.sender].push(wallet);
        emit WalletCreated(wallet, msg.sender, name, members, threshold, feeBps);
        JointWallet(payable(wallet)).initialize(name, members, threshold, feeVault, feeBps);
    }

    /// @notice Called by a wallet when addresses become its members.
    function noteMembers(address[] calldata members) external {
        if (!isWallet[msg.sender]) revert NotWallet();
        for (uint256 i; i < members.length; ++i) {
            address m = members[i];
            if (!_listed[m][msg.sender]) {
                _listed[m][msg.sender] = true;
                _walletsOf[m].push(msg.sender);
                emit MemberListed(msg.sender, m);
            }
        }
    }

    function setFee(uint16 feeBps_) external onlyOwner {
        _setFee(feeBps_);
    }

    // ---------------------------------------------------------------- views

    function walletCount() external view returns (uint256) {
        return _wallets.length;
    }

    /// @notice Wallets `start` to `start + count - 1` in the order they were made (clamped to what exists).
    function getWallets(uint256 start, uint256 count) external view returns (address[] memory out) {
        uint256 total = _wallets.length;
        if (start >= total) return out;
        uint256 end = start + count > total ? total : start + count;
        out = new address[](end - start);
        for (uint256 i = start; i < end; ++i) {
            out[i - start] = _wallets[i];
        }
    }

    /// @notice Every wallet `member` has been made a member of, including ones it was later removed from.
    function walletsOf(address member) external view returns (address[] memory) {
        return _walletsOf[member];
    }

    function createdBy(address creator) external view returns (address[] memory) {
        return _createdBy[creator];
    }

    function _setFee(uint16 feeBps_) private {
        if (feeBps_ > MAX_FEE_BPS) revert InvalidConfig();
        feeBps = feeBps_;
        emit FeeSet(feeBps_);
    }
}
