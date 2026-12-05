'use client';

import Link from 'next/link';
import { Fingerprint, LockKeyhole } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { buttonClasses } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { m } from '@/messages/en';

/**
 * Explicit sign-in gate for staff surfaces. Unlike RequireAuth we do not
 * auto-sign-in during demo — the operator taps "Enter demo console".
 */
export function SignInGate({ next = routes.minion }: { next?: string }) {
  const { demo, demoSignIn } = useAuth();

  async function enterDemo() {
    await demoSignIn('+919845012345', 'Suresh Nair');
  }

  return (
    <div className="brutal-card mx-auto max-w-md bg-surface p-6">
      <div className="mb-4 grid size-12 place-items-center border-[3px] border-ink bg-yellow shadow-brutal-sm">
        <LockKeyhole className="size-6" aria-hidden />
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h1 className="brutal-h2 text-2xl">Staff sign-in</h1>
        <Badge tone={demo ? 'yellow' : 'cyan'}>{demo ? m.common.demoMode : 'OTP'}</Badge>
      </div>
      <p className="text-sm font-medium leading-snug text-ink/60">
        The counter console is only for staff numbers added by a branch admin.
      </p>

      {demo ? (
        <>
          <p className="mt-4 border-[3px] border-ink bg-cyan px-3 py-2 text-xs font-bold leading-snug">
            {m.minion.demoHint}
          </p>
          <button type="button" onClick={() => void enterDemo()} className={buttonClasses({ variant: 'accent', size: 'xl', className: 'mt-4 w-full' })}>
            <Fingerprint className="size-5" aria-hidden />
            {m.minion.continueDemo}
          </button>
        </>
      ) : (
        <Link href={routes.login(next)} className={buttonClasses({ variant: 'accent', size: 'xl', className: 'mt-4 w-full' })}>
          Sign in with OTP
        </Link>
      )}

      <Link href={routes.home} className={buttonClasses({ variant: 'ghost', size: 'sm', className: 'mt-2 w-full' })}>
        Back to home
      </Link>
    </div>
  );
}
