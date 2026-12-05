'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, LockKeyhole, ShieldCheck, Sparkles } from 'lucide-react';
import { AppHeader, PageShell } from '@/components/common/page-shell';
import { OtpInput } from '@/components/common/otp-input';
import { PhoneInput } from '@/components/common/phone-input';
import { NeoLogo } from '@/components/common/neo-logo';
import { Button, Spinner } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { routes } from '@/lib/routes';
import { useParam } from '@/lib/useParam';
import { cn } from '@/lib/utils';
import { m } from '@/messages/en';

type Step = 'phone' | 'otp' | 'name';

const STEPS: Array<{ n: string; key: Step; label: string }> = [
  { n: '01', key: 'phone', label: 'Phone' },
  { n: '02', key: 'otp', label: 'Code' },
  { n: '03', key: 'name', label: 'Name' },
];

const RESEND_SECONDS = 30;

function LoginFallback() {
  return (
    <PageShell
      header={<AppHeader backHref={routes.home} backLabel="Home" right={<span className="brutal-chip bg-yellow">OTP</span>} />}
      className="max-w-md pb-16"
    >
      <Skeleton className="mb-3 h-4 w-28" />
      <Skeleton className="mb-2 h-12 w-full" />
      <Skeleton className="mb-6 h-12 w-3/4" />
      <div className="brutal-card space-y-3 p-5">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    </PageShell>
  );
}

function LoginScreen() {
  const next = useParam('next');
  const router = useRouter();
  const { toast } = useToast();
  const { user, loading, demo, sendOtp, verifyOtp, saveName, demoSignIn, signOut } = useAuth();

  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : routes.home;
  const activeIndex = STEPS.findIndex((item) => item.key === step);

  // Signed in (e.g. closed the tab mid-signup) but never saved a name: go straight to that step.
  useEffect(() => {
    if (!demo && !loading && user && !user.name) setStep((current) => (current === 'phone' ? 'name' : current));
  }, [demo, loading, user]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = window.setInterval(() => setResendIn((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearInterval(id);
  }, [resendIn]);

  function goToOtp(message: string | null) {
    setStep('otp');
    setOtp('');
    setError(null);
    setNote(message);
    setResendIn(RESEND_SECONDS);
  }

  async function submitPhone(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{10}$/.test(phone)) {
      setError(m.login.invalidPhone);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (demo) {
        goToOtp('Demo mode — no SMS is sent. Enter any 6-digit code to continue.');
        return;
      }
      await sendOtp(phone);
      goToOtp(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (resendIn > 0 || busy) return;
    setError(null);
    if (demo) {
      setResendIn(RESEND_SECONDS);
      toast({ title: 'Demo code reset', description: 'Any 6 digits will work.', tone: 'default' });
      return;
    }
    setBusy(true);
    try {
      await sendOtp(phone);
      setResendIn(RESEND_SECONDS);
      toast({ title: 'Code sent again', description: `Check +91 ${phone}.`, tone: 'success' });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitOtp(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(otp)) {
      setError(m.login.invalidOtp);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await verifyOtp(phone, otp);
      if (result.needsName) {
        setStep('name');
        setName('');
        setNote(null);
        return;
      }
      router.replace(target);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitName(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setError('Enter your name (up to 80 characters).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveName(trimmed);
      router.replace(target);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function demoLogin() {
    setDemoBusy(true);
    setError(null);
    try {
      await demoSignIn();
      router.replace(target);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDemoBusy(false);
    }
  }

  async function switchAccount() {
    await signOut();
    setStep('phone');
    setPhone('');
    setOtp('');
    setName('');
    setError(null);
    setNote(null);
    setResendIn(0);
    toast({ title: 'Signed out', tone: 'default' });
  }

  function changeNumber() {
    setStep('phone');
    setOtp('');
    setError(null);
    setNote(null);
    setResendIn(0);
  }

  return (
    <PageShell
      header={
        <AppHeader
          backHref={routes.home}
          backLabel="Home"
          right={
            <span className={cn('brutal-chip', demo ? 'bg-yellow' : 'bg-cyan')}>
              {demo ? m.common.demoMode : 'Secure OTP'}
            </span>
          }
        />
      }
      className="max-w-md pb-16"
    >
      <div className="mb-6">
        <p className="brutal-label">Account · under 60 seconds</p>
        <h1 className="brutal-h1 mt-2 text-[2.7rem] sm:text-5xl">Save your spot.</h1>
        <p className="mt-3 text-sm font-semibold leading-relaxed text-ink/60">
          No passwords, no forms. One phone number and a 6-digit code keeps your place in line.
        </p>
      </div>

      {user && step === 'phone' ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-[3px] border-ink bg-cyan px-3 py-2.5">
          <p className="text-xs font-bold">
            Signed in as <span className="font-black">{user.name ?? user.phone}</span>
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => router.replace(target)}
              className="inline-flex min-h-8 items-center gap-1 border-2 border-ink bg-ink px-2 py-1 text-[10px] font-black uppercase tracking-wide text-surface"
            >
              Continue <ArrowRight className="size-3" />
            </button>
            <button
              type="button"
              onClick={() => void switchAccount()}
              className="text-[10px] font-black uppercase tracking-wide underline decoration-2 underline-offset-2"
            >
              Switch
            </button>
          </div>
        </div>
      ) : null}

      {demo ? (
        <section className="relative mb-4" aria-labelledby="demo-title">
          <span aria-hidden className="absolute inset-0 translate-x-1.5 translate-y-1.5 border-[3px] border-ink bg-cyan" />
          <div className="relative border-[3px] border-ink bg-yellow p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="brutal-label text-ink/60">{m.login.demoTitle}</p>
                <h2 id="demo-title" className="mt-1 font-display text-2xl font-black uppercase leading-none tracking-tight">
                  Continue as Ravi
                </h2>
              </div>
              <span className="grid size-10 shrink-0 place-items-center border-[3px] border-ink bg-surface">
                <Sparkles className="size-5" aria-hidden />
              </span>
            </div>
            <p className="mt-2 text-xs font-semibold leading-snug text-ink/75">{m.login.demoBody}</p>
            <Button
              variant="dark"
              size="lg"
              className="mt-3 w-full"
              disabled={demoBusy || loading}
              onClick={() => void demoLogin()}
            >
              {demoBusy ? <Spinner /> : null}
              {demoBusy ? 'Signing in…' : m.login.demoButton}
              <ArrowRight className="size-4" />
            </Button>
          </div>
        </section>
      ) : null}

      <section className="brutal-card overflow-hidden" aria-labelledby="login-card-title">
        <div className="flex items-center justify-between gap-3 border-b-[3px] border-ink bg-ink px-4 py-2.5 text-surface">
          <span id="login-card-title" className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em]">
            <LockKeyhole className="size-3.5" aria-hidden />
            {demo ? 'OTP · simulated' : 'OTP · +91'}
          </span>
          <ShieldCheck className="size-4 text-lime" aria-hidden />
        </div>

        <div className="p-5">
          <ol className="mb-5 grid grid-cols-3 gap-2">
            {STEPS.map((item, index) => {
              const current = step === item.key;
              const done = index < activeIndex;
              return (
                <li
                  key={item.n}
                  aria-current={current ? 'step' : undefined}
                  className={cn(
                    'border-[3px] border-ink px-2 py-2',
                    current ? 'bg-yellow shadow-brutal-sm' : done ? 'bg-lime' : 'bg-surface',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-black">{item.n}</span>
                    {done ? <Check className="size-3" aria-hidden /> : null}
                  </div>
                  <span className="mt-1 block text-[9px] font-black uppercase tracking-[0.12em] text-ink/65">
                    {item.label}
                  </span>
                </li>
              );
            })}
          </ol>

          {note ? (
            <p role="status" className="mb-4 border-[2px] border-ink bg-cyan px-3 py-2 text-xs font-bold leading-snug">
              {note}
            </p>
          ) : null}

          {step === 'phone' ? (
            <form onSubmit={submitPhone} noValidate>
              <Field label={m.login.phoneLabel} hint={m.login.phoneHint} error={error} htmlFor="login-phone">
                <PhoneInput
                  id="login-phone"
                  value={phone}
                  autoFocus
                  disabled={busy}
                  onChange={(digits) => {
                    setPhone(digits);
                    setError(null);
                  }}
                />
              </Field>
              <Button type="submit" variant="accent" size="lg" className="mt-4 w-full" disabled={busy}>
                {busy ? <Spinner /> : null}
                {busy ? 'Sending…' : m.login.sendOtp}
                <ArrowRight className="size-4" />
              </Button>
              <p className="mt-3 text-center text-[10px] font-semibold uppercase tracking-wide text-ink/40">
                Standard SMS rates may apply
              </p>
            </form>
          ) : null}

          {step === 'otp' ? (
            <form onSubmit={submitOtp} noValidate>
              <div className="mb-4">
                <p className="brutal-label">{m.login.otpTitle}</p>
                <p className="mt-1 text-xs font-semibold text-ink/55">{m.login.otpHint.replace('{phone}', phone)}</p>
              </div>
              <OtpInput value={otp} onChange={(value) => { setOtp(value); setError(null); }} autoFocus disabled={busy} />
              {error ? (
                <p role="alert" className="mt-2 text-xs font-bold text-red">
                  {error}
                </p>
              ) : null}
              <Button type="submit" variant="accent" size="lg" className="mt-4 w-full" disabled={busy}>
                {busy ? <Spinner /> : null}
                {busy ? 'Verifying…' : m.login.verify}
                <ArrowRight className="size-4" />
              </Button>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={resendIn > 0 || busy}
                  onClick={() => void resend()}
                  className="text-[11px] font-black uppercase tracking-wide underline decoration-2 underline-offset-2 disabled:no-underline disabled:opacity-45"
                >
                  {resendIn > 0 ? m.login.resendIn.replace('{s}', String(resendIn)) : m.login.resend}
                </button>
                <button
                  type="button"
                  onClick={changeNumber}
                  className="text-[11px] font-black uppercase tracking-wide text-ink/55 underline decoration-2 underline-offset-2"
                >
                  Change number
                </button>
              </div>
            </form>
          ) : null}

          {step === 'name' ? (
            <form onSubmit={submitName} noValidate>
              <Field label={m.login.nameLabel} hint={m.login.nameHint} error={error} htmlFor="login-name">
                <Input
                  id="login-name"
                  autoFocus
                  autoComplete="name"
                  maxLength={80}
                  placeholder="Ravi Kumar"
                  value={name}
                  disabled={busy}
                  onChange={(event) => {
                    setName(event.target.value);
                    setError(null);
                  }}
                />
              </Field>
              <Button type="submit" variant="accent" size="lg" className="mt-4 w-full" disabled={busy || !name.trim()}>
                {busy ? <Spinner /> : null}
                {busy ? 'Saving…' : m.login.finish}
                <ArrowRight className="size-4" />
              </Button>
              <button
                type="button"
                onClick={() => void switchAccount()}
                className="mt-3 w-full text-center text-[10px] font-black uppercase tracking-wide text-ink/45 underline decoration-2 underline-offset-2"
              >
                Start over with a different number
              </button>
            </form>
          ) : null}
        </div>
      </section>

      <div className="mt-5 flex items-center justify-between gap-3 text-[10px] font-black uppercase tracking-wide text-ink/40">
        <span className="inline-flex items-center gap-1.5">
          <NeoLogo compact />
          Qless keeps your number private
        </span>
        <Link href={routes.home} className="underline decoration-2 underline-offset-2 hover:text-ink">
          Back home
        </Link>
      </div>
    </PageShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginScreen />
    </Suspense>
  );
}
