"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BellRing,
  MapPin,
  QrCode,
  ScanLine,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";
import { Logo } from "@/components/common/logo";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

export default function LandingPage() {
  const [code, setCode] = React.useState("");
  const router = useRouter();
  const { session } = useAuth();

  function openBranch(event: React.FormEvent) {
    event.preventDefault();
    const slug = code.trim().toLowerCase() || "demo";
    router.push(`/b/${slug}`);
  }

  return (
    <div className="min-h-screen overflow-hidden">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <div className="flex items-center gap-2">
          {session ? (
            <Link
              href="/me"
              className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "hidden sm:inline-flex")}
            >
              My tickets
            </Link>
          ) : (
            <Link
              href="/login"
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "hidden sm:inline-flex")}
            >
              Sign in
            </Link>
          )}
          <Link href="/minion" className={buttonVariants({ variant: "default", size: "sm" })}>
            Staff console
          </Link>
        </div>
      </header>

      <main className="relative mx-auto w-full max-w-6xl px-5">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-40 -top-24 h-96 w-96 rounded-full bg-coral/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -left-48 top-72 h-80 w-80 rounded-full bg-teal/10 blur-3xl"
        />

        <section className="grid items-center gap-12 pb-20 pt-10 lg:grid-cols-[1.15fr_0.85fr] lg:pb-28 lg:pt-20">
          <div className="relative">
            <Badge variant="coral" className="mb-5 px-3 py-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Queue & appointment intelligence
            </Badge>

            <h1 className="font-display text-5xl font-semibold leading-[1.02] tracking-tight text-ink sm:text-6xl lg:text-7xl">
              Skip the line.
              <br />
              <span className="text-coral">Keep your place.</span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              Scan a QR code or open a link, get in line from wherever you are, and get called when
              it&apos;s your turn. Built for busy public service centres — and any walk-in business.
            </p>

            <form onSubmit={openBranch} className="mt-8 flex max-w-md items-center gap-2">
              <div className="relative flex-1">
                <QrCode className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="Enter a branch code"
                  aria-label="Branch code"
                  className="pl-10"
                />
              </div>
              <Button type="submit" size="lg" className="shrink-0">
                Open
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
              <span className="inline-flex items-center gap-1.5">
                <ScanLine className="h-4 w-4 text-teal" />
                Try the code <button type="button" onClick={() => setCode("demo")} className="font-semibold text-ink underline decoration-coral/40 underline-offset-4">demo</button>
              </span>
              <Link href="/b/demo" className="font-semibold text-ink underline decoration-coral/40 underline-offset-4">
                Visit the demo branch
              </Link>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-sm">
            <div
              aria-hidden
              className="absolute -inset-4 rotate-3 rounded-[2.5rem] border border-line bg-coral-soft/60"
            />
            <div className="relative rounded-[2rem] border border-line bg-paper p-6 shadow-lift">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-widest text-muted">
                  Your ticket
                </span>
                <Badge variant="blue">
                  <Timer className="h-3.5 w-3.5" />
                  In line
                </Badge>
              </div>
              <div className="mt-5">
                <p className="font-display text-2xl text-muted">Aadhaar – Update</p>
                <p className="mt-1 text-sm text-muted">Citizen Service Centre</p>
                <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">
                  Token
                </p>
                <p className="font-display text-6xl font-semibold leading-none tracking-tight tabular-nums">
                  U<span className="text-coral">-</span>042
                </p>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-cream p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-muted">
                    Position
                  </p>
                  <p className="mt-1 font-display text-2xl font-semibold">#3</p>
                </div>
                <div className="rounded-2xl bg-cream p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-muted">
                    Est. wait
                  </p>
                  <p className="mt-1 font-display text-2xl font-semibold">24 min</p>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-3 rounded-2xl border border-teal/15 bg-teal-soft px-3.5 py-3">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-paper text-teal">
                  <BellRing className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-teal">You&apos;re close — head over soon</p>
                  <p className="truncate text-xs text-teal/80">U-041 is now at Counter 1</p>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2 text-xs text-muted">
                <MapPin className="h-3.5 w-3.5" />
                You&apos;re 240 m from the centre
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 pb-20 sm:grid-cols-3">
          {[
            {
              Icon: Users,
              title: "Join from anywhere",
              body: "Scan the QR or open a link. No app install, no physical line until you're close.",
            },
            {
              Icon: Timer,
              title: "Watch it live",
              body: "Position, estimated wait and the counter to go to — always up to date.",
            },
            {
              Icon: BellRing,
              title: "One tap at the counter",
              body: "Staff press Next. The next person is called, notified and shown on screen.",
            },
          ].map(({ Icon, title, body }) => (
            <div
              key={title}
              className="rounded-3xl border border-line bg-paper p-6 shadow-soft transition-transform hover:-translate-y-0.5"
            >
              <div className="mb-4 grid h-11 w-11 place-items-center rounded-2xl bg-coral-soft text-coral-deep">
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{body}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-line/70">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-5 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <Logo className="text-xl" />
          <p>Phase 1 demo · everything runs in your browser.</p>
          <div className="flex gap-4">
            <Link href="/b/demo" className="hover:text-ink">
              Demo branch
            </Link>
            <Link href="/minion" className="hover:text-ink">
              Minion
            </Link>
            <Link href="/login" className="hover:text-ink">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
