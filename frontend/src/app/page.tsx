'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ArrowUpRight, BellRing, MapPin, QrCode, ScanLine, Ticket } from 'lucide-react';
import { buttonClasses } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { NeoLogo } from '@/components/common/neo-logo';
import { routes } from '@/lib/routes';
import { m } from '@/messages/en';

const steps = [
  { n: '01', t: 'Scan or open a link', d: 'No app store. No account needed just to browse.', icon: ScanLine },
  { n: '02', t: 'Join or book a slot', d: 'Phone OTP takes seconds. Your place is held for you.', icon: Ticket },
  { n: '03', t: 'Get called when close', d: 'Watch the line live, then walk in when it’s nearly your turn.', icon: BellRing },
];

export default function HomePage() {
  const router = useRouter();
  const [slug, setSlug] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const clean = slug.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
    router.push(routes.branch(clean || 'csc-demo'));
  }

  return (
    <div className="min-h-dvh bg-paper">
      <header className="border-b-[3px] border-ink bg-paper">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <NeoLogo />
          <nav className="flex items-center gap-2">
            <Link href={routes.display('csc-demo')} className={buttonClasses({ variant: 'ghost', size: 'sm', className: 'hidden sm:inline-flex' })}>
              Display board
            </Link>
            <Link href={routes.minion} className={buttonClasses({ variant: 'dark', size: 'sm' })}>
              Staff login
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="paper-grid relative overflow-hidden border-b-[3px] border-ink">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-12 lg:py-20">
            <div>
              <div className="mb-5 flex flex-wrap items-center gap-2">
                <Badge tone="ink">Live queues</Badge>
                <Badge tone="yellow">Walk-ins</Badge>
                <Badge tone="cyan">Slot booking</Badge>
              </div>
              <h1 className="max-w-xl font-display text-[13vw] font-black uppercase leading-[0.84] tracking-[-0.06em] sm:text-7xl lg:text-[5.4rem]">
                No more
                <span className="relative mx-1 inline-block">
                  <span className="relative z-10">waiting</span>
                  <span aria-hidden className="absolute inset-x-[-4px] bottom-1 z-0 h-[38%] bg-yellow" />
                </span>
                <br />
                in the dark.
              </h1>
              <p className="mt-5 max-w-md text-base font-semibold leading-relaxed text-ink/70 sm:text-lg">
                Qless turns any branch into a remotely joinable queue. Scan, join, and get a loud nudge when
                it’s actually your turn — not three hours early.
              </p>

              <form onSubmit={submit} className="mt-7 max-w-md">
                <label htmlFor="branch-code" className="brutal-label mb-2 block">
                  Enter a branch code
                </label>
                <div className="flex border-[3px] border-ink bg-surface shadow-brutal focus-within:ring-4 focus-within:ring-blue/25">
                  <input
                    id="branch-code"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="csc-demo"
                    autoComplete="off"
                    spellCheck={false}
                    className="min-h-14 w-full min-w-0 bg-transparent px-4 font-mono text-base font-bold uppercase placeholder:font-normal placeholder:normal-case placeholder:text-ink/30 focus:outline-none"
                  />
                  <button type="submit" className="flex min-h-14 shrink-0 items-center gap-2 border-l-[3px] border-ink bg-yellow px-5 text-xs font-black uppercase tracking-wide">
                    Open <ArrowRight className="size-4" />
                  </button>
                </div>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold text-ink/55">
                  Try the demo:
                  <Link href={routes.branch('csc-demo')} className="border-b-2 border-ink font-black text-ink hover:bg-yellow">
                    csc-demo
                  </Link>
                </p>
              </form>
            </div>

            <div className="relative mx-auto w-full max-w-sm lg:max-w-none">
              <div aria-hidden className="absolute -left-3 top-3 size-full border-[3px] border-ink bg-cyan" />
              <div className="relative -rotate-1 border-[3px] border-ink bg-surface shadow-brutal-lg">
                <div className="flex items-center justify-between border-b-[3px] border-ink bg-ink px-4 py-2.5 text-surface">
                  <span className="text-[10px] font-black uppercase tracking-[0.2em]">Citizen Service Centre</span>
                  <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wide text-lime">
                    <span className="size-1.5 animate-pulse rounded-full bg-lime" /> Live
                  </span>
                </div>
                <div className="p-5">
                  <p className="brutal-label">Now serving</p>
                  <p className="token-type mt-1 text-6xl font-black leading-none">A-042</p>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <div className="border-[3px] border-ink bg-yellow p-3">
                      <p className="brutal-label">Your token</p>
                      <p className="token-type mt-1 text-2xl font-black">U-007</p>
                    </div>
                    <div className="border-[3px] border-ink bg-paper p-3">
                      <p className="brutal-label">Position</p>
                      <p className="token-type mt-1 text-2xl font-black">#4</p>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-[3px] border-ink bg-surface px-3 py-2.5">
                    <span className="text-[11px] font-black uppercase tracking-wide text-ink/60">ETA</span>
                    <span className="text-sm font-black">~32 min</span>
                  </div>
                  <div className="mt-3 flex items-center gap-2 border-[3px] border-ink bg-lime px-3 py-2.5 text-[11px] font-black uppercase tracking-wide">
                    <BellRing className="size-4 shrink-0" />
                    We’ll call you when you’re close
                  </div>
                </div>
                <div className="flex items-center gap-2 border-t-[3px] border-ink bg-paper px-4 py-3 text-[11px] font-bold text-ink/60">
                  <MapPin className="size-3.5 shrink-0" /> BMS College of Engineering, Bengaluru
                  <QrCode className="ml-auto size-4" />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-b-[3px] border-ink bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
              <h2 className="brutal-h1 text-3xl sm:text-4xl">Three steps. Zero guesswork.</h2>
              <span className="brutal-chip bg-orange">Under 60 seconds</span>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {steps.map((step, i) => (
                <div key={step.n} className="group relative border-[3px] border-ink bg-paper p-5 shadow-brutal transition-transform hover:-translate-y-1">
                  <span className="absolute right-4 top-3 font-display text-4xl font-black text-ink/10">{step.n}</span>
                  <div className="grid size-12 place-items-center border-[3px] border-ink bg-yellow shadow-brutal-sm">
                    <step.icon className="size-6" />
                  </div>
                  <h3 className="mt-5 text-lg font-black uppercase leading-tight tracking-tight">{step.t}</h3>
                  <p className="mt-2 text-sm font-medium leading-relaxed text-ink/60">{step.d}</p>
                  {i < 2 ? <ArrowUpRight className="absolute bottom-4 right-4 size-5 text-ink/25" /> : null}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-paper">
          <div className="mx-auto grid max-w-6xl gap-4 px-4 py-12 sm:px-6 sm:py-16 md:grid-cols-2">
            <Link
              href={routes.branch('csc-demo')}
              className="brutal-card-hover flex items-center justify-between gap-4 bg-yellow p-5"
            >
              <div>
                <p className="brutal-label text-ink/60">For citizens & customers</p>
                <p className="mt-1 font-display text-2xl font-black uppercase leading-none tracking-tight">Open the demo branch</p>
              </div>
              <ArrowRight className="size-7 shrink-0" />
            </Link>
            <Link href={routes.minion} className="brutal-card-hover flex items-center justify-between gap-4 bg-cyan p-5">
              <div>
                <p className="brutal-label text-ink/60">For guards & counter staff</p>
                <p className="mt-1 font-display text-2xl font-black uppercase leading-none tracking-tight">Minion console</p>
              </div>
              <ArrowRight className="size-7 shrink-0" />
            </Link>
            <Link href={routes.display('csc-demo')} className="brutal-card-hover flex items-center justify-between gap-4 bg-surface p-5 md:col-span-2">
              <div>
                <p className="brutal-label">For the waiting hall TV</p>
                <p className="mt-1 font-display text-2xl font-black uppercase leading-none tracking-tight">Display board</p>
              </div>
              <ArrowRight className="size-7 shrink-0" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t-[3px] border-ink bg-ink text-surface">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs font-bold uppercase tracking-wide sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Qless — queue intelligence for public services</span>
          <span className="text-surface/45">{m.tagline}</span>
        </div>
      </footer>
    </div>
  );
}
