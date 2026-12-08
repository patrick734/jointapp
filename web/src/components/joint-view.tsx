"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { isAddress, type Address, type Hex } from "viem";
import { useAccount, useSendTransaction } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi } from "@/lib/abis";
import { useNames } from "@/lib/coins";
import { short } from "@/lib/format";
import { useMounted, useNow } from "@/lib/hooks";
import {
  HYPE,
  Kind,
  State,
  amountText,
  feeOn,
  hypeCost,
  isOpen,
  lifeText,
  same,
  status,
  textBytes,
  toUnits,
  toneClass,
  useHoldings,
  useTokenMeta,
  useWallet,
  useWalletInput,
  useWalletsInput,
  wallet,
  type Info,
  type Proposal,
  type TokenMeta,
} from "@/lib/joint";
import { MembersInput, ThresholdInput, input } from "./members-input";
import { Note, chip, dateText, until, useSend } from "./send";

type Send = ReturnType<typeof useSend>;
type Who = (w: Address) => string;
type Meta = (t: Address) => TokenMeta;
type Held = (t: Address) => bigint | undefined;

const WATCH_KEY = (a: Address) => `jointly:coins:${a.toLowerCase()}`;

/** Coins the viewer asked this page to watch, kept in this browser only. */
function useWatched(address: Address) {
  const [list, setList] = useState<Address[]>([]);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(WATCH_KEY(address)) ?? "[]") as string[];
      setList(v.filter((x) => isAddress(x)) as Address[]);
    } catch {
      setList([]);
    }
  }, [address]);
  const add = (t: Address) => {
    const next = [...list.filter((x) => !same(x, t)), t];
    setList(next);
    try {
      localStorage.setItem(WATCH_KEY(address), JSON.stringify(next));
    } catch {
      /* private window: it just won't be remembered */
    }
  };
  return { list, add };
}

/** One shared wallet: its balance, members, proposals, and what the viewer can do. */
export function JointView({ address }: { address: Address }) {
  const { address: me } = useAccount();
  const now = useNow();
  const mounted = useMounted();
  const t = mounted ? now : 0;
  const { info, proposals, notWallet, loading, older } = useWallet(address);
  const watched = useWatched(address);
  const tokens = [
    HYPE,
    ...(SITE.addresses.token ? [SITE.addresses.token as Address] : []),
    ...SITE.joint.watchCoins,
    ...proposals.filter((p) => p.kind === Kind.Pay && p.token !== HYPE).map((p) => p.token),
    ...watched.list,
  ].filter((x, i, a) => a.findIndex((y) => same(x, y)) === i);
  const meta = useTokenMeta(tokens);
  const held = useHoldings(address, tokens);
  const names = useNames(info ? [...info.members, ...proposals.flatMap((p) => [p.proposer, p.to])] : []);
  // Live here so their messages stay on screen when the card or form they came from changes or goes away.
  const act = useSend();
  const prop = useSend();
  const fund = useSend();

  if (!IS_LIVE) return <p className="panel p-5 text-[14px] text-soft">Wallets appear here once Jointly is live.</p>;
  if (notWallet) return <p className="panel p-5 text-[14px] text-soft">{address} isn&apos;t a Jointly wallet.</p>;
  if (loading || !info) return <p className="panel p-5 text-[14px] text-muted">Loading wallet…</p>;
  const who: Who = (w) => (same(w, address) ? "this wallet" : (names(w) ?? short(w)) + (same(w, me) ? " (you)" : ""));
  const isMember = info.members.some((m) => same(m, me));
  const open = proposals.filter(isOpen);
  const past = proposals.filter((p) => !isOpen(p));

  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="label">Shared wallet</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[32px]">{info.name}</h1>
            <Copy text={address} />
          </div>
          <span className="flex flex-wrap gap-2">
            {isMember && <span className="chip border-sea/50 text-sea">You&apos;re a member</span>}
            <span className="chip border-gold/60 text-gold">
              <span className="dot !h-1.5 !w-1.5" />
              {info.threshold} of {info.members.length} to send
            </span>
          </span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-4">
          <Fact label="HYPE" value={amountText(info.balance)} accent />
          <Fact label="Members" value={String(info.members.length)} />
          <Fact label="Approvals needed" value={String(info.threshold)} />
          <Fact label="Open proposals" value={String(open.length)} />
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-muted">
          Anyone can send HYPE or coins to this address. Nothing leaves it unless {info.threshold} of its members approve. HYPE sent out carries a {info.feeBps / 100}% fee on
          top; coins move free.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-4">
          <div className="panel space-y-3 p-4 sm:p-5">
            <span className="label block">Open proposals</span>
            <Note msg={act.msg} />
            {open.length ? (
              open.map((p) => <ProposalCard key={p.id.toString()} p={p} info={info} me={me} who={who} meta={meta} held={held} t={t} mounted={mounted} act={act} />)
            ) : (
              <p className="text-[13px] text-muted">{isMember ? "Nothing waiting. Propose a payment on the right." : "Nothing waiting."}</p>
            )}
          </div>
          {past.length > 0 && (
            <div className="panel space-y-3 p-4 sm:p-5">
              <span className="label block">History</span>
              {past.map((p) => (
                <ProposalCard key={p.id.toString()} p={p} info={info} me={me} who={who} meta={meta} held={held} t={t} mounted={mounted} act={act} />
              ))}
              {older > 0 && <p className="text-[12px] text-muted">Showing the newest {SITE.joint.proposalsShown}. Older ones are on the explorer.</p>}
            </div>
          )}
        </div>
        <div className="space-y-4">
          {isMember && <ProposeBox info={info} me={me!} who={who} meta={meta} held={held} prop={prop} />}
          {!isMember && prop.msg && (
            <div className="panel p-4 sm:p-5">
              <Note msg={prop.msg} />
            </div>
          )}
          <Holdings address={address} tokens={tokens} meta={meta} held={held} add={watched.add} />
          <FundBox address={address} fund={fund} />
          <Members info={info} who={who} />
        </div>
      </div>
    </div>
  );
}

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
      className="num mt-1 block max-w-full break-all text-left text-[12px] text-muted hover:text-sea"
      title="Copy address"
    >
      {text} {done ? "· copied" : "⧉"}
    </button>
  );
}

function Fact({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="min-w-0 border border-line bg-panel-2 px-3 py-2.5">
      <span className="label block truncate">{label}</span>
      <span className={`num mt-1 block truncate text-[14px] ${accent ? "text-gold" : "text-soft"}`}>{value}</span>
    </div>
  );
}

/** What a proposal does, in one line. */
function title(p: Proposal, info: Info, who: Who, meta: Meta) {
  if (p.kind === Kind.Pay) {
    const m = meta(p.token);
    return `Send ${amountText(p.amount, m.decimals)} ${m.symbol} to ${who(p.to)}`;
  }
  if (p.kind === Kind.Members) return `Change members: ${p.threshold} of ${p.members.length} to send`;
  return `Call ${who(p.to)}${p.amount > 0n ? ` with ${amountText(p.amount)} HYPE` : ""}`;
}

function ProposalCard({ p, info, me, who, meta, held, t, mounted, act }: { p: Proposal; info: Info; me?: Address; who: Who; meta: Meta; held: Held; t: number; mounted: boolean; act: Send }) {
  const st = status(p, info.threshold);
  const isMember = info.members.some((m) => same(m, me));
  const mine = p.approvers.some((a) => same(a, me));
  const open = isOpen(p);
  const fee = p.kind !== Kind.Members && (p.kind === Kind.Call || p.token === HYPE) ? feeOn(p.amount, info.feeBps) : 0n;
  const needHype = hypeCost(p, info.feeBps);
  const needCoin = p.kind === Kind.Pay && p.token !== HYPE ? p.amount : 0n;
  const haveCoin = needCoin ? held(p.token) : undefined;
  const short_ = needHype > info.balance ? `The wallet holds ${amountText(info.balance)} HYPE; this needs ${amountText(needHype)}.` : needCoin && haveCoin !== undefined && haveCoin < needCoin ? `The wallet holds ${amountText(haveCoin, meta(p.token).decimals)} ${meta(p.token).symbol}; this needs ${amountText(needCoin, meta(p.token).decimals)}.` : null;
  const lastOne = !mine && p.approvers.length + 1 >= info.threshold;
  const w = wallet(info.address);
  const added = p.kind === Kind.Members ? p.members.filter((m) => !info.members.some((x) => same(x, m))) : [];
  const removed = p.kind === Kind.Members ? info.members.filter((m) => !p.members.some((x) => same(x, m))) : [];

  return (
    <div className={`border px-3.5 py-3 ${open ? "border-line-2 bg-panel-2" : "border-line"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[14px] text-text">{title(p, info, who, meta)}</span>
          {p.note && <span className="mt-0.5 block break-words text-[13px] text-soft">“{p.note}”</span>}
        </span>
        <span className={`chip ${toneClass[st.tone]}`}>{st.text}</span>
      </div>
      <div className="num mt-2 space-y-0.5 text-[11.5px] text-muted">
        {fee > 0n && (open || p.state === State.Done) && <p>+ {amountText(fee)} HYPE fee to the vault</p>}
        {p.kind === Kind.Members && (
          <p>
            {added.length > 0 && <>adds {added.map(who).join(", ")} · </>}
            {removed.length > 0 && <>removes {removed.map(who).join(", ")} · </>}
            members: {p.members.map(who).join(", ")}
          </p>
        )}
        {p.kind === Kind.Call && (
          <p className="break-all">
            data {p.data === "0x" ? "none" : `${p.data.slice(0, 10)}… (${(p.data.length - 2) / 2} bytes)`}
          </p>
        )}
        <p>
          #{p.id.toString()} · by {who(p.proposer)}
          {mounted && (open ? ` · expires ${until(p.expires, t)}` : p.expired && p.state === 0 ? ` · expired ${dateText(p.expires)}` : ` · ${dateText(p.created)}`)}
        </p>
        <p>
          approved by {p.approvers.length ? p.approvers.map(who).join(", ") : "nobody yet"}
          {open && ` · needs ${info.threshold}`}
        </p>
      </div>
      {open && short_ && <p className="mt-2 text-[12px] text-amber">{short_}</p>}
      {open && isMember && (
        <div className="mt-3 flex flex-wrap gap-2">
          {!mine && (
            <button
              type="button"
              disabled={!!act.busy || (lastOne && !!short_)}
              onClick={() => void act.run((x) => x({ ...w, functionName: "approve", args: [p.id, lastOne] }), lastOne ? `Approved and sent #${p.id}.` : `Approved #${p.id}.`)}
              className="btn btn-gold h-9"
            >
              {act.busy ?? (lastOne ? "Approve & send" : "Approve")}
            </button>
          )}
          {mine && p.ready && (
            <button
              type="button"
              disabled={!!act.busy || !!short_}
              onClick={() => void act.run((x) => x({ ...w, functionName: "execute", args: [p.id] }), `Sent #${p.id}.`)}
              className="btn btn-gold h-9"
            >
              {act.busy ?? "Send it"}
            </button>
          )}
          {mine && (
            <button type="button" disabled={!!act.busy} onClick={() => void act.run((x) => x({ ...w, functionName: "revoke", args: [p.id] }), `Took back your approval of #${p.id}.`)} className="btn h-9">
              Take back approval
            </button>
          )}
          {same(p.proposer, me) && (
            <button type="button" disabled={!!act.busy} onClick={() => void act.run((x) => x({ ...w, functionName: "cancel", args: [p.id] }), `Cancelled #${p.id}.`)} className="btn h-9">
              Cancel
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function LifeInput({ days, setDays }: { days: number; setDays: (d: number) => void }) {
  return (
    <div className="space-y-1.5">
      <span className="label block">Open for</span>
      <div className="flex flex-wrap gap-2">
        {SITE.joint.lifeDays.map((d) => (
          <button key={d} type="button" onClick={() => setDays(d)} className={chip(days === d)}>
            {lifeText(d)}
          </button>
        ))}
      </div>
    </div>
  );
}

function NoteInput({ note, setNote }: { note: string; setNote: (s: string) => void }) {
  return (
    <div>
      <span className="label block">Note (public)</span>
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What it's for" aria-label="note" className={`mt-1.5 ${input}`} />
    </div>
  );
}

const done = (info: Info) =>
  info.threshold === 1 ? "Proposed. It's ready: send it from the list." : `Proposed, with your approval. It needs ${info.threshold - 1} more.`;

/** Propose a payment, a member change, or a contract call. */
function ProposeBox({ info, me, who, meta, held, prop }: { info: Info; me: Address; who: Who; meta: Meta; held: Held; prop: Send }) {
  const [tab, setTab] = useState<"pay" | "members" | "call">("pay");
  return (
    <div className="panel space-y-4 p-4 sm:p-5">
      <span className="label block">Propose</span>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setTab("pay")} className={chip(tab === "pay")}>
          Payment
        </button>
        <button type="button" onClick={() => setTab("members")} className={chip(tab === "members")}>
          Members
        </button>
        <button type="button" onClick={() => setTab("call")} className={chip(tab === "call")}>
          Contract call
        </button>
      </div>
      {tab === "pay" && <PayForm info={info} who={who} meta={meta} held={held} prop={prop} />}
      {tab === "members" && <MembersForm info={info} me={me} prop={prop} />}
      {tab === "call" && <CallForm info={info} prop={prop} />}
      <Note msg={prop.msg} />
    </div>
  );
}

function PayForm({ info, who, meta, held, prop }: { info: Info; who: Who; meta: Meta; held: Held; prop: Send }) {
  const [coinMode, setCoinMode] = useState<"hype" | "coin">("hype");
  const [coinIn, setCoinIn] = useState("");
  const [toIn, setToIn] = useState("");
  const [amountIn, setAmountIn] = useState("");
  const [note, setNote] = useState("");
  const [days, setDays] = useState<number>(SITE.joint.defaultLifeDays);
  const token: Address | undefined = coinMode === "hype" ? HYPE : isAddress(coinIn.trim()) ? (coinIn.trim() as Address) : undefined;
  const more = useTokenMeta(token && token !== HYPE ? [token] : []);
  const m = token ? (token === HYPE ? meta(HYPE) : more(token)) : undefined;
  const amount = m?.ok ? toUnits(amountIn, m.decimals) : undefined;
  const to = useWalletInput(toIn);
  const fee = token === HYPE && amount ? feeOn(amount, info.feeBps) : 0n;
  const have = token === HYPE ? info.balance : token ? held(token) : undefined;

  const problem =
    coinMode === "coin" && !token
      ? "Paste the coin's address."
      : !m?.ok
        ? "That address isn't a coin on Elysium."
        : to.looking
          ? "Looking up the name…"
          : !to.address
            ? "Enter who gets it: a 0x… wallet or name.ely."
            : same(to.address, info.address)
              ? "That's this wallet."
              : !amount
                ? "Enter an amount."
                : textBytes(note) > SITE.joint.maxNote
                  ? `Keep the note to ${SITE.joint.maxNote} characters.`
                  : null;

  const send = () =>
    prop
      .run((x) => x({ ...wallet(info.address), functionName: "proposePay", args: [token!, to.address!, amount!, BigInt(days * 86_400), note.trim()] }), done(info))
      .then((r) => {
        if (!r) return;
        setAmountIn("");
        setNote("");
        setToIn("");
      });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setCoinMode("hype")} className={chip(coinMode === "hype")}>
          HYPE
        </button>
        <button type="button" onClick={() => setCoinMode("coin")} className={chip(coinMode === "coin")}>
          A coin
        </button>
      </div>
      {coinMode === "coin" && <input value={coinIn} onChange={(e) => setCoinIn(e.target.value.trim())} placeholder="0x… coin address" aria-label="coin" spellCheck={false} className={`num ${input}`} />}
      <div>
        <span className="label block">To</span>
        <input value={toIn} onChange={(e) => setToIn(e.target.value.trim())} placeholder="0x… or name.ely" aria-label="to" spellCheck={false} className={`num mt-1.5 ${input}`} />
      </div>
      <div className="flex items-center gap-2">
        <input value={amountIn} onChange={(e) => setAmountIn(e.target.value)} placeholder="0.0" inputMode="decimal" aria-label="amount" className={`num ${input}`} />
        <span className="num w-24 flex-none truncate text-[13px] text-soft">{m?.ok ? m.symbol : "—"}</span>
      </div>
      <NoteInput note={note} setNote={setNote} />
      <LifeInput days={days} setDays={setDays} />
      {!problem && amount && m && (
        <p className="text-[12.5px] leading-relaxed text-soft">
          {to.address && who(to.address)} gets {amountText(amount, m.decimals)} {m.symbol}
          {fee > 0n ? `; ${amountText(fee)} HYPE fee on top` : token === HYPE ? "" : "; no fee on coins"}.{" "}
          {have !== undefined && have < amount + fee && <span className="text-amber">The wallet holds {amountText(have, m.decimals)} {m.symbol} now, so it needs topping up before it can be sent.</span>}
        </p>
      )}
      <button type="button" onClick={() => void send()} disabled={!!problem || !!prop.busy} className="btn btn-gold h-10 w-full">
        {prop.busy ?? "Propose payment"}
      </button>
      {problem && !prop.busy && <p className="text-[12px] text-muted">{problem}</p>}
    </div>
  );
}

function MembersForm({ info, me, prop }: { info: Info; me: Address; prop: Send }) {
  const [rows, setRows] = useState<string[]>(info.members);
  const [threshold, setThreshold] = useState(info.threshold);
  const [note, setNote] = useState("");
  const [days, setDays] = useState<number>(SITE.joint.defaultLifeDays);
  const { addresses, looking } = useWalletsInput(rows);
  const n = rows.length;
  const th = Math.min(threshold, n);
  const dupe = addresses.some((a, i) => a && addresses.findIndex((b) => same(a, b)) !== i);
  const unchanged = th === info.threshold && n === info.members.length && addresses.every((a) => a && info.members.some((m) => same(m, a)));
  const problem = looking
    ? "Looking up names…"
    : addresses.some((a) => !a)
      ? `Fill in every member (row ${addresses.findIndex((a) => !a) + 1} isn't a wallet).`
      : dupe
        ? "A wallet is listed twice."
        : addresses.some((a) => same(a, info.address))
          ? "The wallet can't be its own member."
          : unchanged
            ? "Change a member or the number needed."
            : textBytes(note) > SITE.joint.maxNote
              ? `Keep the note to ${SITE.joint.maxNote} characters.`
              : null;
  const send = () =>
    prop.run((x) => x({ ...wallet(info.address), functionName: "proposeMembers", args: [addresses as Address[], th, BigInt(days * 86_400), note.trim()] }), done(info)).then((r) => {
      if (r) setNote("");
    });
  return (
    <div className="space-y-3">
      <MembersInput rows={rows} setRows={setRows} me={me} />
      <ThresholdInput n={n} value={th} setValue={setThreshold} />
      <NoteInput note={note} setNote={setNote} />
      <LifeInput days={days} setDays={setDays} />
      <p className="text-[12px] leading-relaxed text-muted">
        Once sent, this list replaces the current one. Approvals from removed members stop counting on every open proposal, and the new number needed applies to them too.
      </p>
      <button type="button" onClick={() => void send()} disabled={!!problem || !!prop.busy} className="btn btn-gold h-10 w-full">
        {prop.busy ?? "Propose member change"}
      </button>
      {problem && !prop.busy && <p className="text-[12px] text-muted">{problem}</p>}
    </div>
  );
}

const HEXDATA = /^0x([0-9a-fA-F]{2})*$/;

function CallForm({ info, prop }: { info: Info; prop: Send }) {
  const [toIn, setToIn] = useState("");
  const [valueIn, setValueIn] = useState("");
  const [data, setData] = useState("");
  const [note, setNote] = useState("");
  const [days, setDays] = useState<number>(SITE.joint.defaultLifeDays);
  const to = isAddress(toIn) ? (toIn as Address) : undefined;
  const value = valueIn.trim() ? toUnits(valueIn, 18) : 0n;
  const d = (data.trim() || "0x") as Hex;
  const problem = !to
    ? "Paste the contract's 0x… address."
    : same(to, info.address)
      ? "That's this wallet."
      : value === undefined
        ? "Enter the HYPE to send with it, or leave it empty."
        : !HEXDATA.test(d)
          ? "The data must be hex starting with 0x."
          : (d.length - 2) / 2 > 10_000
            ? "That's more data than a proposal can hold."
            : textBytes(note) > SITE.joint.maxNote
              ? `Keep the note to ${SITE.joint.maxNote} characters.`
              : null;
  const send = () =>
    prop.run((x) => x({ ...wallet(info.address), functionName: "proposeCall", args: [to!, value!, d, BigInt(days * 86_400), note.trim()] }), done(info)).then((r) => {
      if (r) {
        setData("");
        setNote("");
      }
    });
  return (
    <div className="space-y-3">
      <p className="text-[12px] leading-relaxed text-amber">
        For using other contracts from this wallet: paying a bill, joining a circle, swapping. Only propose or approve a call you can check, because a call can do anything this
        wallet can.
      </p>
      <div>
        <span className="label block">Contract</span>
        <input value={toIn} onChange={(e) => setToIn(e.target.value.trim())} placeholder="0x… contract address" aria-label="contract" spellCheck={false} className={`num mt-1.5 ${input}`} />
      </div>
      <div className="flex items-center gap-2">
        <input value={valueIn} onChange={(e) => setValueIn(e.target.value)} placeholder="0" inputMode="decimal" aria-label="value" className={`num ${input}`} />
        <span className="num w-24 flex-none text-[13px] text-soft">HYPE</span>
      </div>
      <div>
        <span className="label block">Data</span>
        <textarea value={data} onChange={(e) => setData(e.target.value.trim())} placeholder="0x…" aria-label="data" spellCheck={false} rows={3} className="num mt-1.5 w-full border border-line bg-panel-2 px-3 py-2 text-[12px] outline-none focus:border-gold/60" />
      </div>
      <NoteInput note={note} setNote={setNote} />
      <LifeInput days={days} setDays={setDays} />
      <button type="button" onClick={() => void send()} disabled={!!problem || !!prop.busy} className="btn btn-gold h-10 w-full">
        {prop.busy ?? "Propose call"}
      </button>
      {problem && !prop.busy && <p className="text-[12px] text-muted">{problem}</p>}
    </div>
  );
}

/** What the wallet holds: HYPE, $JOINT, coins its proposals used, and coins the viewer added. */
function Holdings({ address, tokens, meta, held, add }: { address: Address; tokens: Address[]; meta: Meta; held: Held; add: (t: Address) => void }) {
  const [coinIn, setCoinIn] = useState("");
  const shown = tokens.filter((x) => x === HYPE || (held(x) ?? 0n) > 0n);
  return (
    <div className="panel space-y-3 p-4 sm:p-5">
      <span className="label block">Holds</span>
      <div className="divide-y divide-line border border-line">
        {shown.map((x) => {
          const m = meta(x);
          const v = held(x);
          return (
            <div key={x} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="num text-[12.5px] text-soft">{m.symbol}</span>
              <span className="num text-[12.5px] text-text">{v === undefined ? "…" : amountText(v, m.decimals)}</span>
            </div>
          );
        })}
      </div>
      <div className="flex gap-2">
        <input value={coinIn} onChange={(e) => setCoinIn(e.target.value.trim())} placeholder="0x… show another coin" aria-label="watch coin" spellCheck={false} className={`num min-w-0 ${input} !h-9 !text-[12px]`} />
        <button
          type="button"
          disabled={!isAddress(coinIn)}
          onClick={() => {
            add(coinIn as Address);
            setCoinIn("");
          }}
          className="btn h-9 flex-none"
        >
          Show
        </button>
      </div>
      <p className="text-[11.5px] text-muted">
        Coins with a balance show here. Every coin it holds is on the{" "}
        <a href={`${ELYSIUM.explorer}/address/${address}`} target="_blank" rel="noreferrer" className="text-sea hover:underline">
          explorer ↗
        </a>
      </p>
    </div>
  );
}

/** Send HYPE or a coin into the wallet from the connected one. */
function FundBox({ address, fund }: { address: Address; fund: Send }) {
  const [coinMode, setCoinMode] = useState<"hype" | "coin">("hype");
  const [coinIn, setCoinIn] = useState("");
  const [amountIn, setAmountIn] = useState("");
  const { sendTransactionAsync } = useSendTransaction();
  const token: Address | undefined = coinMode === "hype" ? HYPE : isAddress(coinIn) ? (coinIn as Address) : undefined;
  const meta = useTokenMeta(token && token !== HYPE ? [token] : []);
  const m = token ? meta(token) : undefined;
  const amount = m?.ok ? toUnits(amountIn, m.decimals) : undefined;
  const go = () =>
    fund
      .run(
        (w) =>
          token === HYPE
            ? sendTransactionAsync({ to: address, value: amount!, chainId: ELYSIUM.id })
            : w({ address: token!, abi: erc20Abi, functionName: "transfer", args: [address, amount!], chainId: ELYSIUM.id }),
        `Sent ${amountIn.trim()} ${m!.symbol} to the wallet.`,
      )
      .then((r) => {
        if (r) setAmountIn("");
      });
  return (
    <div className="panel space-y-3 p-4 sm:p-5">
      <span className="label block">Send in</span>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setCoinMode("hype")} className={chip(coinMode === "hype")}>
          HYPE
        </button>
        <button type="button" onClick={() => setCoinMode("coin")} className={chip(coinMode === "coin")}>
          A coin
        </button>
      </div>
      {coinMode === "coin" && <input value={coinIn} onChange={(e) => setCoinIn(e.target.value.trim())} placeholder="0x… coin address" aria-label="fund coin" spellCheck={false} className={`num ${input}`} />}
      <div className="flex gap-2">
        <input value={amountIn} onChange={(e) => setAmountIn(e.target.value)} placeholder="0.0" inputMode="decimal" aria-label="fund amount" className={`num min-w-0 ${input}`} />
        <button type="button" onClick={() => void go()} disabled={!amount || !!fund.busy} className="btn btn-sea h-10 flex-none">
          {fund.busy ?? `Send ${m?.ok ? m.symbol : ""}`}
        </button>
      </div>
      <p className="text-[11.5px] text-muted">From your connected wallet. Receiving is free; anyone can send in.</p>
      <Note msg={fund.msg} />
    </div>
  );
}

function Members({ info, who }: { info: Info; who: Who }) {
  return (
    <div className="panel space-y-3 p-4 sm:p-5">
      <span className="label block">
        Members · {info.threshold} of {info.members.length} to send
      </span>
      <div className="divide-y divide-line border border-line">
        {info.members.map((m) => (
          <Link key={m} href={`/wallet/${m}`} className="num block truncate px-3 py-2 text-[12.5px] text-soft hover:bg-panel-2 hover:text-sea">
            {who(m)}
          </Link>
        ))}
      </div>
    </div>
  );
}
