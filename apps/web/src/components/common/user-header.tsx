"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ticket, BriefcaseBusiness } from "lucide-react";
import { Logo } from "@/components/common/logo";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

export function UserHeader() {
  const { session } = useAuth();
  const pathname = usePathname();
  const onTickets = pathname === "/me";

  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-cream/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-xl items-center justify-between px-4">
        <Logo />
        <nav className="flex items-center gap-1">
          {session && (
            <Link
              href="/me"
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors",
                onTickets ? "bg-coral-soft text-coral-deep" : "text-muted hover:bg-ink/5 hover:text-ink"
              )}
            >
              <Ticket className="h-3.5 w-3.5" />
              My tickets
            </Link>
          )}
          <Link
            href="/minion"
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted transition-colors hover:bg-ink/5 hover:text-ink"
          >
            <BriefcaseBusiness className="h-3.5 w-3.5" />
            Staff
          </Link>
        </nav>
      </div>
    </header>
  );
}
