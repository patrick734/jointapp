import { JointForm } from "@/components/joint-form";
import { Mine, Newest } from "@/components/joint-list";
import { Contracts } from "@/components/contracts";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Lookup } from "@/components/lookup";
import { Section } from "@/components/ui";

const STEPS = [
  ["Make a wallet", "Name it, list the members (1 to 20 wallets) and choose how many must approve anything that leaves it."],
  ["Fill it", "It has its own address. Anyone can send HYPE or coins in: members, clients, a Bill or a Split."],
  ["Propose and approve", "Any member proposes a payment, a member change or a contract call. Once enough members approve, it goes out. Nobody can move the money alone."],
] as const;

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Shared wallets on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Money held together. <span className="text-gold">Nothing moves without the group.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            One address for a team, a club, a household or a project. It holds HYPE and any coin, and sends only what enough of its members approve. Every
            proposal, approval and payment is public on-chain.
          </p>
        </div>
        <Section id="make" index="01" title="Make a shared wallet">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <JointForm />
            <ol className="space-y-4 self-start border border-line bg-panel-2 p-4">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="flex gap-3">
                  <span className="num text-[12px] text-sea">{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <span className="block text-[14px] font-semibold text-text">{t}</span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-soft">{d}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </Section>
        <Mine index="02" />
        <Newest index="03" />
        <Lookup index="04" />
        <Contracts index="05" />
      </main>
      <Footer />
    </div>
  );
}
