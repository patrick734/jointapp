"use client";

import Link from "next/link";
import type { Address } from "viem";
import { useAccount } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { short } from "@/lib/format";
import { amountText, same, useNewest, useWallets, useWalletsOf } from "@/lib/joint";
import { Section } from "./ui";

type Row = ReturnType<typeof useWallets>["list"][number];

/** Wallets as rows: name, members, balance, what's open, and what the viewer needs to approve. */
function Rows({ list, empty }: { list: Row[]; empty: string }) {
  if (!list.length) return <p className="text-[13px] text-muted">{empty}</p>;
  return (
    <div className="divide-y divide-line border border-line">
      {list.map((w) => (
        <Link key={w.address} href={`/w/${w.address}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-3 hover:bg-panel-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] text-text">{w.name}</span>
            <span className="num block text-[11.5px] text-muted">
              {short(w.address)} · {w.threshold} of {w.members.length} · {amountText(w.balance)} HYPE
            </span>
          </span>
          <span className="flex items-center gap-2">
            {w.toApprove > 0 && <span className="chip border-amber/60 text-amber">approve {w.toApprove}</span>}
            <span className={`chip ${w.open ? "border-sea/50 text-sea" : "text-muted"}`}>{w.open ? `${w.open} open` : "nothing open"}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

/** The newest wallets anyone made. */
export function Newest({ index }: { index: string }) {
  const { list: addrs, loading } = useNewest(SITE.walletsShown);
  const { list } = useWallets(addrs);
  return (
    <Section id="wallets" index={index} title="Newest wallets">
      {!IS_LIVE ? (
        <p className="text-[13px] text-muted">Wallets appear here once Jointly is live.</p>
      ) : loading ? (
        <p className="text-[13px] text-muted">Loading…</p>
      ) : (
        <Rows list={list} empty="No wallets yet. Make the first one." />
      )}
      <p className="mt-2 text-[12px] text-muted">Every wallet is public on-chain: its balance, members and proposals.</p>
    </Section>
  );
}

/** The connected wallet's shared wallets. */
export function Mine({ index }: { index: string }) {
  const { address } = useAccount();
  const off = !IS_LIVE ? "This fills in once Jointly is live." : !address ? "Connect your wallet to see the shared wallets you're in." : null;
  return (
    <Section id="mine" index={index} title="Your wallets">
      {off ? <p className="text-[13px] text-muted">{off}</p> : <MemberWallets member={address!} you />}
    </Section>
  );
}

/** The shared wallets an address is a member of now, and ones it made without being in. */
export function MemberWallets({ member, you = false }: { member: Address; you?: boolean }) {
  const ids = useWalletsOf(member);
  const all = [...ids.listed, ...ids.made].filter((x, i, a) => a.findIndex((y) => same(x, y)) === i);
  const { list, loading } = useWallets(all, member);
  if (!IS_LIVE) return <p className="text-[13px] text-muted">Wallets appear here once Jointly is live.</p>;
  if (ids.loading || loading) return <p className="text-[13px] text-muted">Loading…</p>;
  const inIt = list.filter((w) => w.members.some((m) => same(m, member)));
  const madeOnly = list.filter((w) => ids.made.some((x) => same(x, w.address)) && !inIt.includes(w));
  const left = list.filter((w) => !inIt.includes(w) && !madeOnly.includes(w));
  return (
    <div className="space-y-5">
      <div>
        <span className="label mb-2 block">{you ? "Wallets you're in" : "Wallets it's in"}</span>
        <Rows list={inIt} empty={you ? "You're not in a shared wallet yet. Make one, or ask a group to add you." : "None."} />
      </div>
      {madeOnly.length > 0 && (
        <div>
          <span className="label mb-2 block">{you ? "Made by you (you're not a member)" : "Made by it (not a member)"}</span>
          <Rows list={madeOnly} empty="None." />
        </div>
      )}
      {left.length > 0 && (
        <div>
          <span className="label mb-2 block">{you ? "Wallets you were removed from" : "Wallets it was removed from"}</span>
          <Rows list={left} empty="None." />
        </div>
      )}
    </div>
  );
}
