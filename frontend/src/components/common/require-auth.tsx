'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LockKeyhole } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { Skeleton } from '@/components/ui/skeleton';
import { buttonClasses } from '@/components/ui/button';
import { NeoLogo } from './neo-logo';

function AuthLoading() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <NeoLogo />
      <div className="mt-8 space-y-3">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-12 w-1/2" />
      </div>
    </div>
  );
}

function SignInPrompt() {
  const pathname = usePathname();
  const [search, setSearch] = useState('');
  useEffect(() => setSearch(window.location.search), []);
  const next = `${pathname}${search}`;
  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-md flex-col justify-center px-4">
      <div className="brutal-card bg-surface p-6">
        <div className="mb-3 grid size-12 place-items-center border-[3px] border-ink bg-yellow shadow-brutal-sm">
          <LockKeyhole className="size-6" />
        </div>
        <h1 className="brutal-h2 text-2xl">Sign in to continue</h1>
        <p className="mt-2 text-sm font-medium leading-snug text-ink/60">
          Your ticket is tied to your phone number, so we need to confirm it’s you.
        </p>
        <Link href={routes.login(next)} className={buttonClasses({ variant: 'accent', className: 'mt-5 w-full' })}>
          Sign in with OTP
        </Link>
        <Link href={routes.home} className={buttonClasses({ variant: 'ghost', size: 'sm', className: 'mt-1 w-full' })}>
          Back to home
        </Link>
      </div>
    </div>
  );
}

/** Client-side auth gate. In demo mode it silently creates a demo session. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, demo, demoSignIn } = useAuth();
  const [autoTried, setAutoTried] = useState(false);

  useEffect(() => {
    if (demo && !loading && !user && !autoTried) {
      setAutoTried(true);
      void demoSignIn();
    }
  }, [demo, loading, user, autoTried, demoSignIn]);

  if (loading || (demo && !user)) return <AuthLoading />;
  if (!user) return <SignInPrompt />;
  return <>{children}</>;
}
