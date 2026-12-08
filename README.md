# Jointly ($JOINT)

Shared wallets on **Elysium mainnet** (chain 99901). A group (a team, a club, a household, a project) gets one address
that holds HYPE and any coin. Nothing leaves it unless enough of its members approve: any member proposes a payment, a
member change or a contract call, and once, say, 2 of 3 have approved, it goes out. Nobody can move the money alone.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Jointly` (makes wallets), `JointWallet` (each wallet, as a minimal clone), `JointlyFeeVault`, tests (incl. a fuzz test and a fork test), deploy and verify scripts |
| `web/` | Next.js site: make a wallet, each wallet's page (balance, members, open proposals with approve / approve & send / take back / cancel, history, propose a payment / member change / contract call, send funds in), your wallets, any address's wallets, docs |
| `brand/` | Token image, X profile picture and banner |

## The contracts

- **Making a wallet.** `Jointly.create(name, members, threshold)` deploys a clone of `JointWallet` with its own address:
  1 to 20 members, no repeats, and `threshold` (1 to the number of members) approvals needed to send anything.
- **Receiving.** Anyone can send HYPE or tokens to the wallet. It also accepts NFTs (ERC-721 and ERC-1155).
- **Proposals.** Only members can propose, and the proposer's approval is included:
  - `proposePay(token, to, amount, life, note)`: send HYPE (`token` 0) or a token to an address;
  - `proposeMembers(members, threshold, life, note)`: replace the member list and the number needed;
  - `proposeCall(to, value, data, life, note)`: call another contract, optionally with HYPE.

  Each proposal is open for `life` (1 hour to 30 days); the note is up to 140 bytes. What a proposal does can't change after
  it's made.
- **Approving and sending.** `approve(id, run)` approves; with `run`, it's also sent if that approval makes it ready.
  `revoke(id)` takes an approval back. `execute(id)` sends a ready proposal. `cancel(id)` is for the proposer. Only
  current members' approvals count: removing a member drops their approvals everywhere, and adding them back later
  doesn't revive them. If a send fails (not enough in the wallet, a recipient that refuses, a call that reverts), nothing
  changes and the proposal stays open until it expires. A proposal can't be sent from inside another one.
- **Fees.** `feeBps` (0.5% at launch, capped at 2%) is fixed per wallet when it's made and charged only on HYPE sent out
  (payments and calls with value), on top of the amount. It goes to the fee vault. Tokens move free; receiving, making a
  wallet, proposing and approving are free.
- **Reading.** Wallet: `info()`, `members()`, `getProposal(s)` (with current approvers, `ready` and `expired`),
  `hasApproved`, `feeOn`. Factory: `walletsOf(member)` (every wallet an address was ever added to; check `isMember`),
  `createdBy`, `getWallets(start, count)`, `walletCount`, `isWallet`.
- **Owner:** can change only the fee for wallets made later. It can't touch any wallet or move anyone's money.

HYPE arriving at a wallet costs it a few thousand gas (it's a clone and logs the deposit), so a sender that passes only
2,300 gas can't pay one. Contracts that send with a normal call, like Bills and Circles, can.

## Tests

```bash
cd contracts && npm install && forge test        # 14 tests incl. a fuzz test: any members, threshold, amount and fee add up
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract JointlyFork -vv
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, a 2-of-3 wallet was paid 19.9 HYPE by a live Bill, paid 10 HYPE out (0.05 to the vault) and 250,000 $ROOM
with no fee, then paid a live Bill itself through a contract call.

The site was also tested end to end on a fork with browser wallets:
- the form refused a wallet listed twice and suggested 2 of 3; making it opened the wallet's page;
- a non-member sent 20 HYPE in from the page and saw no way to propose;
- 10 HYPE to a freelancer: one member proposed, another pressed "Approve & send"; the freelancer got 10 and the vault 0.05;
- 250,000 $ROOM: proposed by one member, approved and sent by another; no fee;
- a member change added a fourth member and moved to 3 of 4; the new member's page showed they're a member;
- a 50 HYPE payment (more than it held) was flagged, approved, the approval taken back, then cancelled by its proposer;
- a 1-day proposal showed Expired two days later, with no buttons;
- a contract call paid a live Bill billed to the wallet, approved by two more members;
- the home lists and Find (a wallet's address opens it; a member's address lists its wallets) worked;
- no page errors, and no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <jointly>` (also verifies the wallet implementation).
3. **Fill in `web/src/config/site.ts`** (`jointly`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $JOINT**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $JOINT launches**: set `addresses.token`.
