"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, ShieldCheck, Sparkles, UserRound, BriefcaseBusiness } from "lucide-react";
import { Logo } from "@/components/common/logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DEMO_MINION_NAME,
  DEMO_MINION_PHONE,
  DEMO_USER_NAME,
  DEMO_USER_PHONE,
  getProfileName,
  useAuth,
} from "@/lib/auth";
import { cn } from "@/lib/utils";

type Step = "phone" | "otp" | "name";

function OtpBoxes({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const refs = React.useRef<(HTMLInputElement | null)[]>([]);

  function setDigit(index: number, digit: string) {
    const digits = value.padEnd(6, " ").split("");
    digits[index] = digit;
    onChange(digits.join("").replace(/\s/g, "").slice(0, 6));
    if (digit && index < 5) refs.current[index + 1]?.focus();
  }

  return (
    <div className="flex gap-2">
      {Array.from({ length: 6 }).map((_, index) => (
        <input
          key={index}
          ref={(element) => {
            refs.current[index] = element;
          }}
          value={value[index] ?? ""}
          onChange={(event) => {
            const digit = event.target.value.replace(/\D/g, "").slice(-1);
            setDigit(index, digit);
          }}
          onKeyDown={(event) => {
            if (event.key === "Backspace" && !value[index] && index > 0) {
              refs.current[index - 1]?.focus();
            }
          }}
          onPaste={(event) => {
            event.preventDefault();
            const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
            if (pasted) {
              onChange(pasted);
              refs.current[Math.min(pasted.length, 5)]?.focus();
            }
          }}
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          autoFocus={index === 0}
          aria-label={`Digit ${index + 1}`}
          className="h-14 w-full rounded-xl border border-line bg-paper text-center font-display text-2xl font-semibold tabular-nums shadow-sm focus:border-coral/50 focus:outline-none focus:ring-2 focus:ring-coral/20"
        />
      ))}
    </div>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { login, session } = useAuth();
  const requestedNext = params.get("next") ?? "/me";
  const next =
    requestedNext.startsWith("/") && !requestedNext.startsWith("//") ? requestedNext : "/me";
  const wantsStaff = params.get("role") === "staff";
  const quickUserTarget = params.get("next") && !wantsStaff ? next : "/b/demo";

  const [step, setStep] = React.useState<Step>("phone");
  const [phone, setPhone] = React.useState("");
  const [otp, setOtp] = React.useState("");
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [resendIn, setResendIn] = React.useState(30);

  React.useEffect(() => {
    if (step !== "otp") return;
    setResendIn(30);
    const timer = setInterval(() => setResendIn((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(timer);
  }, [step]);

  function submitPhone(event: React.FormEvent) {
    event.preventDefault();
    const digits = phone.replace(/\D/g, "");
    if (digits.length !== 10) {
      setError("Enter a 10-digit mobile number.");
      return;
    }
    setError(null);
    setPhone(digits);
    setStep("otp");
  }

  function submitOtp(event: React.FormEvent) {
    event.preventDefault();
    if (otp.length !== 6) {
      setError("Enter all six digits.");
      return;
    }
    setError(null);
    const existing = getProfileName(phone);
    if (existing) {
      login(phone, existing);
      router.replace(next);
    } else {
      setStep("name");
    }
  }

  function submitName(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("Please tell us your name.");
      return;
    }
    login(phone, trimmed);
    router.replace(next);
  }

  function quickLogin(demoPhone: string, demoName: string, target: string) {
    login(demoPhone, demoName);
    router.replace(target);
  }

  const stepTitle =
    step === "phone" ? "Sign in to Qless" : step === "otp" ? "Check your phone" : "Almost there";
  const stepBody =
    step === "phone"
      ? "We'll text you a one-time code. No password to remember."
      : step === "otp"
        ? `We sent a 6-digit code to +91 ${phone}.`
        : "This is the name the counter will see.";

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-32 -top-24 h-80 w-80 rounded-full bg-coral/10 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -left-40 bottom-0 h-72 w-72 rounded-full bg-teal/10 blur-3xl"
      />

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <Button variant="ghost" size="sm" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-16 pt-4">
        {session && (
          <div className="mb-4 flex items-center justify-between rounded-2xl border border-teal/15 bg-teal-soft px-4 py-3 text-sm text-teal">
            <span>
              Signed in as <strong>{session.name}</strong>
            </span>
            <button
              type="button"
              onClick={() => router.push(next)}
              className="font-semibold underline underline-offset-4"
            >
              Continue
            </button>
          </div>
        )}

        <div className="rounded-3xl border border-line bg-paper p-6 shadow-lift sm:p-8">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <span className={cn("h-1.5 w-6 rounded-full", step === "phone" ? "bg-coral" : "bg-coral/30")} />
            <span className={cn("h-1.5 w-6 rounded-full", step === "otp" ? "bg-coral" : "bg-coral/30")} />
            <span className={cn("h-1.5 w-6 rounded-full", step === "name" ? "bg-coral" : "bg-coral/30")} />
          </div>

          <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight text-ink">
            {stepTitle}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">{stepBody}</p>

          {step === "phone" && (
            <form onSubmit={submitPhone} className="mt-6 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="phone">Mobile number</Label>
                <div className="flex items-center gap-2">
                  <span className="flex h-12 items-center rounded-xl border border-line bg-cream px-3 text-sm font-semibold text-muted">
                    +91
                  </span>
                  <Input
                    id="phone"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={10}
                    placeholder="98765 43210"
                    value={phone}
                    autoFocus
                    onChange={(event) => {
                      setPhone(event.target.value.replace(/\D/g, "").slice(0, 10));
                      setError(null);
                    }}
                    className="tracking-wide"
                  />
                </div>
              </div>

              {error && <p className="text-sm font-medium text-red-600">{error}</p>}

              <Button type="submit" size="lg" className="w-full">
                Send code
                <ArrowRight className="h-4 w-4" />
              </Button>

              <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
                <ShieldCheck className="h-3.5 w-3.5" />
                Demo build — no real SMS is sent.
              </p>
            </form>
          )}

          {step === "otp" && (
            <form onSubmit={submitOtp} className="mt-6 space-y-4">
              <OtpBoxes value={otp} onChange={(value) => { setOtp(value); setError(null); }} />

              <div className="flex items-center justify-between rounded-xl border border-dashed border-coral/30 bg-coral-soft/50 px-3 py-2 text-xs text-coral-deep">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  Demo code: <strong className="tracking-widest">123456</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setOtp("123456")}
                  className="font-semibold underline underline-offset-4"
                >
                  Use it
                </button>
              </div>

              {error && <p className="text-sm font-medium text-red-600">{error}</p>}

              <Button type="submit" size="lg" className="w-full">
                Verify
                <Check className="h-4 w-4" />
              </Button>

              <div className="flex items-center justify-between text-xs text-muted">
                <button type="button" onClick={() => setStep("phone")} className="hover:text-ink">
                  Change number
                </button>
                <span>
                  {resendIn > 0 ? `Resend in ${resendIn}s` : "You can resend now"}
                </span>
              </div>
            </form>
          )}

          {step === "name" && (
            <form onSubmit={submitName} className="mt-6 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Your name</Label>
                <Input
                  id="name"
                  autoComplete="name"
                  placeholder="e.g. Ravi Kumar"
                  value={name}
                  autoFocus
                  onChange={(event) => {
                    setName(event.target.value);
                    setError(null);
                  }}
                />
              </div>

              {error && <p className="text-sm font-medium text-red-600">{error}</p>}

              <Button type="submit" size="lg" className="w-full">
                Continue
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          )}
        </div>

        <div className="mt-6 rounded-3xl border border-line bg-paper/70 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-ink">Demo shortcuts</p>
              <p className="text-xs text-muted">Jump straight in with a seeded account.</p>
            </div>
            <Badge variant="outline">for the walkthrough</Badge>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Button
              variant="secondary"
              className="justify-start"
              onClick={() => quickLogin(DEMO_USER_PHONE, DEMO_USER_NAME, quickUserTarget)}
            >
              <UserRound className="h-4 w-4 text-coral" />
              Visitor · Ravi
            </Button>
            <Button
              variant="secondary"
              className="justify-start"
              onClick={() => quickLogin(DEMO_MINION_PHONE, DEMO_MINION_NAME, "/minion")}
            >
              <BriefcaseBusiness className="h-4 w-4 text-teal" />
              Minion · Suresh
            </Button>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-muted">
          By continuing you agree to the demo&apos;s terms.{" "}
          <Link href="/b/demo" className="underline underline-offset-4 hover:text-ink">
            Browse without signing in
          </Link>
        </p>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-cream" />}>
      <LoginForm />
    </React.Suspense>
  );
}
