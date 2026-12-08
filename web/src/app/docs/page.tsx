import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Jointly does",
      body: (
        <p>
          A Jointly wallet is a shared wallet on Elysium (chain {ELYSIUM.id}) for a team, a club, a household or a project. It has its own address and holds HYPE and any
          coin. Nothing leaves it unless enough of its members approve: you choose how many when you make it, for example 2 of 3. Nobody has to be trusted with the money
          alone, and every proposal, approval and payment is public.
        </p>
      ),
    },
    {
      id: "make",
      title: "Making a wallet",
      body: (
        <Bullets
          items={[
            <>Name it, list 1 to 20 member wallets (0x… or name.ely), and pick how many approvals are needed to send anything.</>,
            <>A majority is the usual choice. Needing everyone means one lost wallet locks the money; needing one means any member can send everything alone.</>,
            <>Making a wallet is free apart from gas. Its address is on its page: share it like any wallet address.</>,
          ]}
        />
      ),
    },
    {
      id: "proposals",
      title: "Proposals and approvals",
      body: (
        <Bullets
          items={[
            <>
              Any member can propose a <b>payment</b> (HYPE or a coin to any address), a <b>member change</b> (a new member list and number needed) or a{" "}
              <b>contract call</b> (using another contract from the wallet, for example paying a bill or joining a circle).
            </>,
            <>The proposer&apos;s approval is included. Other members approve or not; anyone who approved can take it back while it&apos;s open.</>,
            <>Once enough current members have approved, any member can send it. The last approval can send it in the same step.</>,
            <>Each proposal is open for a time set when it&apos;s made (1 hour to 30 days). After that it can&apos;t be approved or sent. The proposer can cancel it any time before it&apos;s sent.</>,
            <>Only current members&apos; approvals count. Removing a member drops their approvals on every open proposal, and adding them back later doesn&apos;t bring the old ones back.</>,
            <>If the wallet doesn&apos;t hold enough when a proposal is sent, nothing happens and it stays open until it&apos;s funded or expires.</>,
          ]}
        />
      ),
    },
    {
      id: "safety",
      title: "Staying safe",
      body: (
        <Bullets
          items={[
            <>Read what you approve. The site shows the recipient, amount and note, and for contract calls the target and data. A contract call can do anything the wallet can, so approve only calls you can check.</>,
            <>Keep member wallets separate: a group whose members are all one person&apos;s wallets is only as safe as that person.</>,
            <>Lost a wallet? The other members can propose a member change that replaces it, as long as enough of them remain to approve it.</>,
          ]}
        />
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          The fee is charged only on HYPE sent out of a wallet, on top of the amount: 0.5% at launch, never above 2%, and fixed for each wallet when it&apos;s made. Coins move
          free, and receiving, making a wallet, proposing and approving cost nothing but gas. The fee goes to the fee vault, which sends it only to the treasury. The owner of
          the contracts can change the fee for wallets made later, and nothing else. ${t} is Jointly&apos;s token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Jointly (makes wallets)", SITE.addresses.jointly],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          <span className="num">Jointly.create(name, members, threshold)</span> returns the new wallet&apos;s address; <span className="num">walletsOf(member)</span>,{" "}
          <span className="num">createdBy</span>, <span className="num">getWallets(start, count)</span>, <span className="num">isWallet</span>. On a wallet:{" "}
          <span className="num">proposePay(token, to, amount, life, note)</span>, <span className="num">proposeMembers(members, threshold, life, note)</span>,{" "}
          <span className="num">proposeCall(to, value, data, life, note)</span>, <span className="num">approve(id, run)</span>, <span className="num">revoke(id)</span>,{" "}
          <span className="num">execute(id)</span>, <span className="num">cancel(id)</span>. Reads: <span className="num">info()</span>,{" "}
          <span className="num">getProposal(s)</span> (with current approvers and whether it&apos;s ready), <span className="num">hasApproved</span>,{" "}
          <span className="num">feeOn</span>. Events: <span className="num">Proposed</span>, <span className="num">Approved</span>, <span className="num">Revoked</span>,{" "}
          <span className="num">Executed</span>, <span className="num">Cancelled</span>, <span className="num">MembersSet</span>, <span className="num">Received</span>. HYPE
          arriving at a wallet costs it a few thousand gas, so senders that pass only 2,300 gas can&apos;t pay one.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>Shared wallets: a group holds HYPE and coins at one address, and nothing leaves it until enough members approve.</p>}
      sections={sections}
    />
  );
}
