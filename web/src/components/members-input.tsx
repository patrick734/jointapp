"use client";

import type { Address } from "viem";
import { SITE } from "@/config/site";
import { same } from "@/lib/joint";
import { chip } from "./send";

export const input = "h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60";

/** A list of member wallets (0x… or name.ely): add, remove, add me. */
export function MembersInput({ rows, setRows, me }: { rows: string[]; setRows: (r: string[]) => void; me?: Address }) {
  const set = (i: number, v: string) => setRows(rows.map((r, k) => (k === i ? v : r)));
  const hasMe = !!me && rows.some((r) => same(r.trim(), me));
  const addMe = () => {
    const empty = rows.findIndex((x) => !x.trim());
    setRows(empty >= 0 ? rows.map((x, k) => (k === empty ? me! : x)) : [...rows, me!]);
  };
  return (
    <div className="space-y-2">
      <span className="label block">Members</span>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <span className="num w-6 flex-none text-[11.5px] text-muted">{i + 1}</span>
          <input
            value={r}
            onChange={(e) => set(i, e.target.value.trim())}
            placeholder="0x… or name.ely"
            aria-label={`member ${i + 1}`}
            spellCheck={false}
            className={`num min-w-0 ${input} !text-[12.5px]`}
          />
          <button type="button" onClick={() => setRows(rows.filter((_, k) => k !== i))} disabled={rows.length <= 1} className="btn h-10 !px-2" aria-label={`remove ${i + 1}`}>
            ×
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setRows([...rows, ""])} disabled={rows.length >= SITE.joint.maxMembers} className="btn h-9">
          + Add member
        </button>
        {me && !hasMe && (
          <button type="button" onClick={addMe} className="btn h-9">
            Add me
          </button>
        )}
      </div>
    </div>
  );
}

/** How many approvals are needed: 1 to the number of members. */
export function ThresholdInput({ n, value, setValue }: { n: number; value: number; setValue: (v: number) => void }) {
  return (
    <div className="space-y-1.5">
      <span className="label block">Approvals needed to send</span>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: Math.max(1, n) }, (_, i) => i + 1).map((k) => (
          <button key={k} type="button" onClick={() => setValue(k)} className={chip(Math.min(value, n) === k)} aria-label={`${k} of ${n}`}>
            {k} of {n}
          </button>
        ))}
      </div>
      <p className="text-[12px] leading-relaxed text-muted">
        {n > 1 && Math.min(value, n) === 1
          ? "Any one member could send everything alone. Pick 2 or more unless that's what you want."
          : Math.min(value, n) === n && n > 1
            ? "Everyone must approve. If one member loses their wallet, nothing can leave, so most groups pick one fewer."
            : "A majority is the usual choice: no one can act alone, and one lost wallet doesn't lock the money."}
      </p>
    </div>
  );
}

/** A suggested default: a majority. */
export const majority = (n: number) => Math.max(1, Math.floor(n / 2) + 1);
