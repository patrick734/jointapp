// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface IJointly {
    function noteMembers(address[] calldata members) external;
}

/**
 * @title JointWallet
 * @notice A shared wallet. It holds HYPE and tokens at its own address, and nothing leaves it unless enough of its
 *         members agree: any member proposes, members approve, and once `threshold` current members have approved a
 *         member sends it. A proposal is one of:
 *           - Pay: send HYPE or a token to an address;
 *           - Members: replace the member list and the number of approvals needed;
 *           - Call: call another contract, optionally with HYPE (for example, pay a bill or join a circle).
 *         Every proposal expires at a time set when it's made. Only current members' approvals count, so removing a
 *         member drops their approvals, and adding them back later doesn't bring the old ones back.
 *
 *         The fee (`feeBps`, fixed when the wallet is made, at most 2%) is charged on HYPE sent out, on top of the
 *         amount, and goes to the fee vault. Tokens move with no fee, and receiving anything is free.
 *
 *         Each wallet is a minimal clone made by the Jointly factory, which keeps the index of wallets per member.
 */
contract JointWallet {
    using SafeERC20 for IERC20;

    enum Kind {
        Pay,
        Members,
        Call
    }

    enum State {
        Open,
        Done,
        Cancelled
    }

    struct Proposal {
        address proposer;
        Kind kind;
        State state;
        uint8 threshold; // Members: the new number of approvals needed
        uint40 created;
        uint40 expires;
        address token; // Pay: address(0) = HYPE
        address to; // Pay: recipient; Call: target
        uint256 amount; // Pay: amount; Call: HYPE sent with the call
        bytes data; // Call: calldata
        address[] members; // Members: the new member list
        string note;
    }

    struct ProposalView {
        uint256 id;
        Proposal proposal;
        address[] approvers; // current members whose approval counts
        bool ready; // open, not expired and approved by enough current members
        bool expired;
    }

    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_MEMBERS = 20;
    uint256 public constant MAX_NAME = 48;
    uint256 public constant MAX_NOTE = 140;
    uint256 public constant MAX_DATA = 10_000;
    uint256 public constant MIN_LIFE = 1 hours;
    uint256 public constant MAX_LIFE = 30 days;

    address public factory;
    address payable public feeVault;
    uint16 public feeBps;
    uint8 public threshold;
    bool private _locked;
    string public name;

    address[] private _members;
    mapping(address => bool) public isMember;
    /// Bumped each time an address becomes a member, so approvals from an earlier membership don't count.
    mapping(address => uint32) private _since;
    uint32 private _generation;

    Proposal[] private _proposals;
    mapping(uint256 id => mapping(address member => uint32 since)) private _approval;

    event Proposed(
        uint256 indexed id,
        address indexed proposer,
        Kind kind,
        address token,
        address to,
        uint256 amount,
        uint256 expires,
        string note
    );
    event Approved(uint256 indexed id, address indexed member);
    event Revoked(uint256 indexed id, address indexed member);
    event Executed(uint256 indexed id, address indexed by, uint256 fee);
    event Cancelled(uint256 indexed id);
    event MembersSet(address[] members, uint8 threshold);
    event Received(address indexed from, uint256 amount);

    error AlreadyInitialized();
    error BadMembers();
    error BadName();
    error BadNote();
    error BadLife();
    error BadProposal();
    error NotMember();
    error NotOpen();
    error NotReady();
    error NotEnoughHype();
    error Locked();
    error TransferFailed();

    constructor() {
        // The implementation itself is never used as a wallet.
        factory = address(this);
    }

    modifier onlyMember() {
        if (!isMember[msg.sender]) revert NotMember();
        _;
    }

    modifier lock() {
        if (_locked) revert Locked();
        _locked = true;
        _;
        _locked = false;
    }

    /// @notice Called once by the factory right after cloning.
    function initialize(
        string calldata name_,
        address[] calldata members_,
        uint8 threshold_,
        address payable feeVault_,
        uint16 feeBps_
    ) external {
        if (factory != address(0)) revert AlreadyInitialized();
        uint256 len = bytes(name_).length;
        if (len == 0 || len > MAX_NAME) revert BadName();
        factory = msg.sender;
        feeVault = feeVault_;
        feeBps = feeBps_;
        name = name_;
        _setMembers(members_, threshold_);
    }

    receive() external payable {
        emit Received(msg.sender, msg.value);
    }

    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC721Received.selector;
    }

    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC1155Received.selector;
    }

    function onERC1155BatchReceived(address, address, uint256[] calldata, uint256[] calldata, bytes calldata)
        external
        pure
        returns (bytes4)
    {
        return this.onERC1155BatchReceived.selector;
    }

    // ---------------------------------------------------------------- proposing

    /// @notice Proposes sending `amount` of `token` (address(0) = HYPE) to `to`. The proposer's approval is included.
    function proposePay(address token, address to, uint256 amount, uint256 life, string calldata note)
        external
        onlyMember
        returns (uint256 id)
    {
        if (to == address(0) || to == address(this) || amount == 0) revert BadProposal();
        Proposal storage p = _new(Kind.Pay, life, note);
        p.token = token;
        p.to = to;
        p.amount = amount;
        id = _announce();
    }

    /// @notice Proposes replacing the member list with `newMembers` and the approvals needed with `threshold_`.
    function proposeMembers(address[] calldata newMembers, uint8 threshold_, uint256 life, string calldata note)
        external
        onlyMember
        returns (uint256 id)
    {
        _checkMembers(newMembers, threshold_);
        Proposal storage p = _new(Kind.Members, life, note);
        p.members = newMembers;
        p.threshold = threshold_;
        id = _announce();
    }

    /// @notice Proposes calling `to` with `data`, sending `value` HYPE along with it.
    function proposeCall(address to, uint256 value, bytes calldata data, uint256 life, string calldata note)
        external
        onlyMember
        returns (uint256 id)
    {
        if (to == address(0) || to == address(this) || data.length > MAX_DATA) revert BadProposal();
        if (to.code.length == 0 && data.length > 0) revert BadProposal();
        Proposal storage p = _new(Kind.Call, life, note);
        p.to = to;
        p.amount = value;
        p.data = data;
        id = _announce();
    }

    // ---------------------------------------------------------------- deciding

    /// @notice Approves an open proposal. With `run`, it's also sent if this approval makes it ready.
    function approve(uint256 id, bool run) external onlyMember {
        _open(id);
        if (_approval[id][msg.sender] != _since[msg.sender]) {
            _approval[id][msg.sender] = _since[msg.sender];
            emit Approved(id, msg.sender);
        }
        if (run && _count(id) >= threshold) _execute(id);
    }

    /// @notice Takes back your approval of an open proposal.
    function revoke(uint256 id) external onlyMember {
        _open(id);
        if (_approval[id][msg.sender] == 0) revert BadProposal();
        delete _approval[id][msg.sender];
        emit Revoked(id, msg.sender);
    }

    /// @notice Sends a proposal that enough current members have approved.
    function execute(uint256 id) external onlyMember {
        _open(id);
        if (_count(id) < threshold) revert NotReady();
        _execute(id);
    }

    /// @notice The proposer can cancel their own open proposal.
    function cancel(uint256 id) external {
        if (id >= _proposals.length) revert BadProposal();
        Proposal storage p = _proposals[id];
        if (p.state != State.Open) revert NotOpen();
        if (msg.sender != p.proposer) revert NotMember();
        p.state = State.Cancelled;
        emit Cancelled(id);
    }

    // ---------------------------------------------------------------- views

    function members() external view returns (address[] memory) {
        return _members;
    }

    function proposalCount() external view returns (uint256) {
        return _proposals.length;
    }

    /// @notice Everything the site needs about the wallet in one call.
    function info()
        external
        view
        returns (
            string memory name_,
            address[] memory members_,
            uint8 threshold_,
            uint16 feeBps_,
            uint256 proposals,
            uint256 balance
        )
    {
        return (name, _members, threshold, feeBps, _proposals.length, address(this).balance);
    }

    function hasApproved(uint256 id, address member) public view returns (bool) {
        return isMember[member] && _approval[id][member] != 0 && _approval[id][member] == _since[member];
    }

    /// @notice The HYPE fee charged on top of sending `amount` HYPE.
    function feeOn(uint256 amount) public view returns (uint256) {
        return amount * feeBps / BPS;
    }

    function getProposal(uint256 id) public view returns (ProposalView memory v) {
        if (id >= _proposals.length) revert BadProposal();
        Proposal storage p = _proposals[id];
        address[] memory approvers = new address[](_members.length);
        uint256 n;
        for (uint256 i; i < _members.length; ++i) {
            if (hasApproved(id, _members[i])) approvers[n++] = _members[i];
        }
        assembly {
            mstore(approvers, n)
        }
        bool expired = block.timestamp >= p.expires;
        v = ProposalView({
            id: id,
            proposal: p,
            approvers: approvers,
            ready: p.state == State.Open && !expired && n >= threshold,
            expired: expired
        });
    }

    /// @notice Proposals `start` to `start + count - 1` (clamped to what exists).
    function getProposals(uint256 start, uint256 count) external view returns (ProposalView[] memory out) {
        uint256 total = _proposals.length;
        if (start >= total) return out;
        uint256 end = start + count > total ? total : start + count;
        out = new ProposalView[](end - start);
        for (uint256 i = start; i < end; ++i) {
            out[i - start] = getProposal(i);
        }
    }

    // ---------------------------------------------------------------- internals

    function _new(Kind kind, uint256 life, string calldata note) private returns (Proposal storage p) {
        if (life < MIN_LIFE || life > MAX_LIFE) revert BadLife();
        if (bytes(note).length > MAX_NOTE) revert BadNote();
        p = _proposals.push();
        p.proposer = msg.sender;
        p.kind = kind;
        p.created = uint40(block.timestamp);
        p.expires = uint40(block.timestamp + life);
        p.note = note;
        uint256 id = _proposals.length - 1;
        _approval[id][msg.sender] = _since[msg.sender];
    }

    function _announce() private returns (uint256 id) {
        id = _proposals.length - 1;
        Proposal storage p = _proposals[id];
        emit Proposed(id, p.proposer, p.kind, p.token, p.to, p.amount, p.expires, p.note);
        emit Approved(id, p.proposer);
    }

    function _open(uint256 id) private view returns (Proposal storage p) {
        if (id >= _proposals.length) revert BadProposal();
        p = _proposals[id];
        if (p.state != State.Open || block.timestamp >= p.expires) revert NotOpen();
    }

    function _count(uint256 id) private view returns (uint256 n) {
        for (uint256 i; i < _members.length; ++i) {
            if (hasApproved(id, _members[i])) ++n;
        }
    }

    function _execute(uint256 id) private lock {
        Proposal storage p = _proposals[id];
        p.state = State.Done;
        uint256 fee;
        if (p.kind == Kind.Members) {
            _setMembers(p.members, p.threshold);
        } else if (p.kind == Kind.Pay && p.token != address(0)) {
            IERC20(p.token).safeTransfer(p.to, p.amount);
        } else {
            fee = feeOn(p.amount);
            if (address(this).balance < p.amount + fee) revert NotEnoughHype();
            (bool ok, bytes memory ret) = p.to.call{value: p.amount}(p.kind == Kind.Call ? p.data : bytes(""));
            if (!ok) {
                if (ret.length == 0) revert TransferFailed();
                assembly {
                    revert(add(ret, 32), mload(ret))
                }
            }
            if (fee > 0) {
                (ok,) = feeVault.call{value: fee}("");
                if (!ok) revert TransferFailed();
            }
        }
        emit Executed(id, msg.sender, fee);
    }

    function _checkMembers(address[] calldata list, uint8 threshold_) private view {
        uint256 n = list.length;
        if (n == 0 || n > MAX_MEMBERS || threshold_ == 0 || threshold_ > n) revert BadMembers();
        for (uint256 i; i < n; ++i) {
            address a = list[i];
            if (a == address(0) || a == address(this)) revert BadMembers();
            for (uint256 j; j < i; ++j) {
                if (list[j] == a) revert BadMembers();
            }
        }
    }

    function _setMembers(address[] memory list, uint8 threshold_) private {
        uint256 n = list.length;
        if (n == 0 || n > MAX_MEMBERS || threshold_ == 0 || threshold_ > n) revert BadMembers();
        for (uint256 i; i < _members.length; ++i) {
            isMember[_members[i]] = false;
        }
        address[] memory added = new address[](n);
        uint256 a;
        for (uint256 i; i < n; ++i) {
            address m = list[i];
            if (m == address(0) || m == address(this) || isMember[m]) revert BadMembers();
            isMember[m] = true;
            if (!_wasMember(m)) {
                _since[m] = ++_generation;
                added[a++] = m;
            }
        }
        // Anyone no longer listed loses their membership generation, so a later re-add starts fresh.
        for (uint256 i; i < _members.length; ++i) {
            address old = _members[i];
            if (!isMember[old]) _since[old] = 0;
        }
        _members = list;
        threshold = threshold_;
        assembly {
            mstore(added, a)
        }
        emit MembersSet(list, threshold_);
        if (a > 0) IJointly(factory).noteMembers(added);
    }

    /// True if `m` was a member before this change (and so keeps their generation).
    function _wasMember(address m) private view returns (bool) {
        return _since[m] != 0;
    }
}
