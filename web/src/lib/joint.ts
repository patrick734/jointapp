"use client";

import { formatUnits, parseUnits, type Address, type Hex } from "viem";
import { useBalance, useReadContract, useReadContracts } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { elyResolverAbi, erc20Abi, jointWalletAbi } from "./abis";
import { jointly, ZERO } from "./coins";

export const HYPE = ZERO;
export const BPS = 10_000;
export const Kind = { Pay: 0, Members: 1, Call: 2 } as const;
export const State = { Open: 0, Done: 1, Cancelled: 2 } as const;

export type Info = {
  address: Address;
  name: string;
  members: Address[];
  threshold: number;
  feeBps: number;
  proposals: number;
  balance: bigint; // HYPE
};

export type Proposal = {
  id: bigint;
  proposer: Address;
  kind: number;
  state: number;
  threshold: number; // Members: the new number needed
  created: number;
  expires: number;
  token: Address;
  to: Address;
  amount: bigint;
  data: Hex;
  members: Address[];
  note: string;
  approvers: Address[];
  ready: boolean;
  expired: boolean;
};

type RawProposal = {
  id: bigint;
  proposal: {
    proposer: Address;
    kind: number;
    state: number;
    threshold: number;
    created: number;
    expires: number;
    token: Address;
    to: Address;
    amount: bigint;
    data: Hex;
    members: readonly Address[];
    note: string;
  };
  approvers: readonly Address[];
  ready: boolean;
  expired: boolean;
};

export const toProposal = (r: RawProposal): Proposal => ({
  id: r.id,
  proposer: r.proposal.proposer,
  kind: Number(r.proposal.kind),
  state: Number(r.proposal.state),
  threshold: Number(r.proposal.threshold),
  created: Number(r.proposal.created),
  expires: Number(r.proposal.expires),
  token: r.proposal.token,
  to: r.proposal.to,
  amount: r.proposal.amount,
  data: r.proposal.data,
  members: [...r.proposal.members],
  note: r.proposal.note,
  approvers: [...r.approvers],
  ready: r.ready,
  expired: r.expired,
});

type RawInfo = readonly [string, readonly Address[], number, number, bigint, bigint];
const toInfo = (address: Address, r: RawInfo): Info => ({
  address,
  name: r[0],
  members: [...r[1]],
  threshold: Number(r[2]),
  feeBps: Number(r[3]),
  proposals: Number(r[4]),
  balance: r[5],
});

export const wallet = (address: Address) => ({ address, abi: jointWalletAbi, chainId: ELYSIUM.id }) as const;

/** The HYPE fee charged on top of sending `amount` HYPE. */
export const feeOn = (amount: bigint, feeBps: number) => (amount * BigInt(feeBps)) / BigInt(BPS);
/** What leaves the wallet for a proposal: the amount plus the fee when HYPE goes out. */
export const hypeCost = (p: Proposal, feeBps: number) =>
  p.kind === Kind.Members || (p.kind === Kind.Pay && p.token !== HYPE) ? 0n : p.amount + feeOn(p.amount, feeBps);

export const isOpen = (p: Proposal) => p.state === State.Open && !p.expired;
/** Where a proposal stands, in words and a colour. */
export function status(p: Proposal, threshold: number): { text: string; tone: "gold" | "sea" | "amber" | "dim" } {
  if (p.state === State.Done) return { text: p.kind === Kind.Members ? "Applied" : "Sent", tone: "dim" };
  if (p.state === State.Cancelled) return { text: "Cancelled", tone: "dim" };
  if (p.expired) return { text: "Expired", tone: "dim" };
  if (p.ready) return { text: "Ready to send", tone: "gold" };
  return { text: `${p.approvers.length} of ${threshold} approved`, tone: "sea" };
}

export const toneClass = { gold: "border-gold/60 text-gold", sea: "border-sea/50 text-sea", amber: "border-amber/60 text-amber", dim: "text-muted" } as const;

/** One wallet's info and its newest proposals (newest first). */
export function useWallet(address: Address | undefined) {
  const on = IS_LIVE && !!address;
  const iq = useReadContract({ ...wallet(address ?? ZERO), functionName: "info", query: { enabled: on, refetchInterval: 10_000 } });
  const known = useReadContract({ ...jointly, functionName: "isWallet", args: [address ?? ZERO], query: { enabled: on, staleTime: 300_000 } });
  const info = iq.data ? toInfo(address!, iq.data as RawInfo) : undefined;
  const count = info?.proposals ?? 0;
  const start = Math.max(0, count - SITE.joint.proposalsShown);
  const pq = useReadContract({
    ...wallet(address ?? ZERO),
    functionName: "getProposals",
    args: [BigInt(start), BigInt(SITE.joint.proposalsShown)],
    query: { enabled: on && count > 0, refetchInterval: 10_000 },
  });
  const proposals = ((pq.data as readonly RawProposal[] | undefined) ?? []).map(toProposal).reverse();
  return {
    info: known.data === false ? undefined : info,
    proposals,
    notWallet: known.data === false,
    loading: (iq.isLoading || known.isLoading) && on,
    older: start,
  };
}

/** Several wallets' info, plus how many open proposals each has and which the viewer still needs to approve. */
export function useWallets(addresses: readonly Address[], me?: Address) {
  const iq = useReadContracts({
    allowFailure: true,
    contracts: addresses.map((a) => ({ ...wallet(a), functionName: "info" as const })),
    query: { enabled: IS_LIVE && addresses.length > 0, refetchInterval: 20_000 },
  });
  const infos = addresses.map((a, i) => {
    const r = iq.data?.[i]?.result as RawInfo | undefined;
    return r ? toInfo(a, r) : undefined;
  });
  const n = SITE.joint.openScan;
  const pq = useReadContracts({
    allowFailure: true,
    contracts: infos.map((x) => ({
      ...wallet(x?.address ?? ZERO),
      functionName: "getProposals" as const,
      args: [BigInt(Math.max(0, (x?.proposals ?? 0) - n)), BigInt(n)] as const,
    })),
    query: { enabled: IS_LIVE && infos.some((x) => x && x.proposals > 0), refetchInterval: 20_000 },
  });
  const list = infos.flatMap((x, i) => {
    if (!x) return [];
    const ps = ((pq.data?.[i]?.result as readonly RawProposal[] | undefined) ?? []).map(toProposal).filter(isOpen);
    const toApprove = me && x.members.some((m) => same(m, me)) ? ps.filter((p) => !p.approvers.some((a) => same(a, me))).length : 0;
    return [{ ...x, open: ps.length, toApprove }];
  });
  return { list, loading: iq.isLoading && addresses.length > 0 };
}

/** Wallets an address is a member of now, and ones it made, newest first. */
export function useWalletsOf(member?: Address) {
  const q = useReadContracts({
    contracts: [
      { ...jointly, functionName: "walletsOf", args: [member ?? ZERO] },
      { ...jointly, functionName: "createdBy", args: [member ?? ZERO] },
    ],
    query: { enabled: IS_LIVE && !!member, refetchInterval: 20_000 },
  });
  const listed = ((q.data?.[0]?.result as readonly Address[] | undefined) ?? []).slice().reverse();
  const made = ((q.data?.[1]?.result as readonly Address[] | undefined) ?? []).slice().reverse();
  return { listed, made, loading: q.isLoading && !!member };
}

/** The newest wallets anyone made, newest first. */
export function useNewest(n: number) {
  const count = Number((useReadContract({ ...jointly, functionName: "walletCount", query: { enabled: IS_LIVE, refetchInterval: 30_000 } }).data as bigint | undefined) ?? 0n);
  const start = Math.max(0, count - n);
  const q = useReadContract({ ...jointly, functionName: "getWallets", args: [BigInt(start), BigInt(n)], query: { enabled: IS_LIVE && count > 0, refetchInterval: 30_000 } });
  return { list: ((q.data as readonly Address[] | undefined) ?? []).slice().reverse(), count, loading: q.isLoading && count > 0 };
}

/** Balances a wallet holds of the given coins (HYPE for the zero address). */
export function useHoldings(holder: Address | undefined, tokens: readonly Address[]) {
  const coins = tokens.filter((t) => t !== HYPE);
  const hype = useBalance({ address: holder, chainId: ELYSIUM.id, query: { enabled: !!holder, refetchInterval: 10_000 } });
  const q = useReadContracts({
    allowFailure: true,
    contracts: coins.map((address) => ({ address, abi: erc20Abi, functionName: "balanceOf" as const, args: [holder ?? ZERO] as const, chainId: ELYSIUM.id })),
    query: { enabled: !!holder && coins.length > 0, refetchInterval: 10_000 },
  });
  return (t: Address): bigint | undefined => (t === HYPE ? hype.data?.value : (q.data?.[coins.indexOf(t)]?.result as bigint | undefined));
}

/** An amount in a coin's own decimals, kept short. */
export function amountText(v: bigint, decimals = 18) {
  const x = Number(formatUnits(v, decimals));
  return x.toLocaleString("en-US", { maximumFractionDigits: x >= 1000 ? 2 : x >= 1 ? 4 : 6 });
}

/** Parses a typed amount in a coin's decimals; undefined if it isn't a positive number that fits. */
export function toUnits(text: string, decimals: number) {
  const t = text.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  try {
    const v = parseUnits(t, decimals);
    return v > 0n && v < 2n ** 200n ? v : undefined;
  } catch {
    return undefined;
  }
}

export type TokenMeta = { symbol: string; decimals: number; ok: boolean };

/** Ticker and decimals for each coin (HYPE for the zero address). `ok` is false until the coin answers as a token. */
export function useTokenMeta(tokens: readonly Address[]) {
  const list = [...new Set(tokens.map((t) => t.toLowerCase()))].filter((t) => t !== HYPE) as Address[];
  const q = useReadContracts({
    allowFailure: true,
    contracts: list.flatMap((address) => [
      { address, abi: erc20Abi, functionName: "symbol" as const, chainId: ELYSIUM.id },
      { address, abi: erc20Abi, functionName: "decimals" as const, chainId: ELYSIUM.id },
    ]),
    query: { enabled: list.length > 0, staleTime: 300_000 },
  });
  return (t: Address): TokenMeta => {
    if (t === HYPE) return { symbol: "HYPE", decimals: 18, ok: true };
    const i = list.indexOf(t.toLowerCase() as Address);
    const sym = q.data?.[2 * i]?.result as string | undefined;
    const dec = q.data?.[2 * i + 1]?.result as number | undefined;
    return { symbol: sym ? `$${sym}` : `${t.slice(0, 6)}…`, decimals: dec ?? 18, ok: sym != null && dec != null };
  };
}

const ELY = /^[a-z0-9-]+\.ely$/i;
const HEX = /^0x[0-9a-fA-F]{40}$/;

/** Several wallets typed as 0x… or name.ely, resolved in one read. Undefined where it's neither (yet). */
export function useWalletsInput(texts: readonly string[]): { addresses: (Address | undefined)[]; looking: boolean } {
  const labels = texts.map((t) => (ELY.test(t.trim()) ? t.trim().slice(0, -4).toLowerCase() : null));
  const asks = labels.filter((l): l is string => !!l);
  const q = useReadContracts({
    allowFailure: true,
    contracts: asks.map((label) => ({ address: SITE.elyNames.resolver, abi: elyResolverAbi, functionName: "resolve" as const, args: [label] as const, chainId: ELYSIUM.id })),
    query: { enabled: asks.length > 0, staleTime: 60_000 },
  });
  let k = 0;
  const addresses = texts.map((t, i) => {
    if (HEX.test(t.trim())) return t.trim() as Address;
    if (!labels[i]) return undefined;
    const r = q.data?.[k++]?.result as Address | undefined;
    return r && r !== ZERO ? r : undefined;
  });
  return { addresses, looking: q.isLoading && asks.length > 0 };
}

export function useWalletInput(text: string) {
  const { addresses, looking } = useWalletsInput([text]);
  return { address: addresses[0], looking, unknown: !!text.trim() && !looking && !addresses[0] };
}

export const textBytes = (s: string) => new TextEncoder().encode(s).length;
export const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const lifeText = (d: number) => (d === 1 ? "1 day" : d === 30 ? "30 days" : `${d} days`);
