import { Logo } from "@/components/common/logo";
import Link from "next/link";
import { BriefcaseBusiness } from "lucide-react";

export default function MinionLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-cream">
      <header className="border-b border-line/70 bg-cream/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-4xl items-center justify-between px-4">
          <Logo />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-teal/15 bg-teal-soft px-3 py-1.5 text-[11px] font-semibold text-teal">
            <BriefcaseBusiness className="h-3.5 w-3.5" />
            Minion console
          </span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 sm:pt-8">{children}</main>
    </div>
  );
}
