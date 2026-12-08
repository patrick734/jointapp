"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useReadContract } from "wagmi";
import { IS_LIVE } from "@/config/site";
import { jointly, ZERO } from "@/lib/coins";
import { useWalletInput } from "@/lib/joint";
import { Section } from "./ui";

/** Open a shared wallet by its address, or any address's shared wallets by its address or .ely name. */
export function Lookup({ index }: { index: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const w = useWalletInput(q);
  const isWallet = useReadContract({ ...jointly, functionName: "isWallet", args: [w.address ?? ZERO], query: { enabled: IS_LIVE && !!w.address } });
  const go = () => {
    if (!w.address) return;
    router.push(isWallet.data ? `/w/${w.address}` : `/wallet/${w.address}`);
  };
  const ok = !!w.address && !isWallet.isLoading;
  return (
    <Section id="find" index={index} title="Find a wallet">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value.trim())}
          onKeyDown={(e) => e.key === "Enter" && ok && go()}
          placeholder="0x… shared wallet, member wallet, or name.ely"
          aria-label="find"
          spellCheck={false}
          className="num h-12 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
        />
        <button onClick={go} disabled={!ok} className="btn btn-gold h-12 sm:w-48">
          {w.looking ? "Looking up…" : "Open"}
        </button>
      </div>
      <p className="mt-1.5 text-[12.5px] text-muted">A shared wallet opens its page. Any other wallet lists the shared wallets it&apos;s in. Everything here is public on-chain.</p>
    </Section>
  );
}
