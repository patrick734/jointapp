"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { parseEventLogs, type Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { jointlyAbi } from "@/lib/abis";
import { jointly } from "@/lib/coins";
import { same, textBytes, useWalletsInput } from "@/lib/joint";
import { MembersInput, ThresholdInput, input, majority } from "./members-input";
import { Note, useSend } from "./send";

/** Make a shared wallet: name, members, approvals needed. */
export function JointForm() {
  const router = useRouter();
  const { address } = useAccount();
  const [name, setName] = useState("");
  const [rows, setRows] = useState<string[]>(Array(SITE.joint.startRows).fill(""));
  const [picked, setPicked] = useState<number | null>(null);
  const feeBps = Number((useReadContract({ ...jointly, functionName: "feeBps", query: { enabled: IS_LIVE } }).data as number | undefined) ?? 0);
  const { busy, msg, run } = useSend();
  const { addresses, looking } = useWalletsInput(rows);
  const n = rows.length;
  const threshold = Math.min(picked ?? majority(n), n);
  const dupe = addresses.some((a, i) => a && addresses.findIndex((b) => same(a, b)) !== i);

  const problem = !IS_LIVE
    ? "Jointly isn't live yet."
    : !name.trim()
      ? "Give the wallet a name."
      : textBytes(name.trim()) > SITE.joint.maxName
        ? `Keep the name to ${SITE.joint.maxName} characters.`
        : looking
          ? "Looking up names…"
          : addresses.some((a) => !a)
            ? `Fill in every member (row ${addresses.findIndex((a) => !a) + 1} isn't a wallet).`
            : dupe
              ? "A wallet is listed twice."
              : null;

  const make = () =>
    run((w) => w({ ...jointly, functionName: "create", args: [name.trim(), addresses as Address[], threshold] }), "Your wallet is made. Opening it…").then((r) => {
      if (!r) return;
      const ev = parseEventLogs({ abi: jointlyAbi, logs: r.logs, eventName: "WalletCreated" })[0];
      if (ev) router.push(`/w/${ev.args.wallet}`);
    });

  return (
    <div className="space-y-4">
      <div>
        <span className="label block">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Studio, House fund, DAO treasury" aria-label="name" className={`mt-1.5 ${input}`} />
      </div>
      <MembersInput rows={rows} setRows={setRows} me={address} />
      <ThresholdInput n={n} value={threshold} setValue={setPicked} />

      {!problem && (
        <div className="border border-line bg-panel-2 px-3.5 py-3 text-[13px] leading-relaxed text-soft">
          A wallet with its own address that holds HYPE and any coin. Anyone can send to it. To send anything out, a member proposes it and{" "}
          <b className="text-gold">
            {threshold} of the {n} members
          </b>{" "}
          must approve. Changing the members or the number needed takes the same vote. HYPE sent out carries a {feeBps / 100}% fee on top; coins move free.
        </div>
      )}

      <button type="button" onClick={() => void make()} disabled={!!problem || !!busy} className="btn btn-gold h-11 w-full">
        {busy ?? "Make the wallet"}
      </button>
      {problem && !busy && <p className="text-[12px] text-muted">{problem}</p>}
      <Note msg={msg} />
    </div>
  );
}
