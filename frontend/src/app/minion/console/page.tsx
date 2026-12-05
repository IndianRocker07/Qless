'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { ScanLine } from 'lucide-react';
import { useParam } from '@/lib/useParam';
import { routes } from '@/lib/routes';
import { AppHeader, PageShell } from '@/components/common/page-shell';
import { EmptyState } from '@/components/common/states';
import { buttonClasses } from '@/components/ui/button';
import { ConsoleSkeleton } from '@/components/minion/skeletons';
import { MinionConsoleView } from '@/components/minion/console-view';

function ConsoleFallback() {
  return (
    <PageShell header={<AppHeader backHref={routes.minion} />}>
      <ConsoleSkeleton />
    </PageShell>
  );
}

function ConsoleInner() {
  const counterId = useParam('counter');

  if (!counterId) {
    return (
      <PageShell header={<AppHeader backHref={routes.minion} />}>
        <EmptyState
          icon={<ScanLine className="size-6" aria-hidden />}
          title="No counter selected"
          description="Pick one of your counters to open the console."
          action={
            <Link href={routes.minion} className={buttonClasses({ variant: 'accent' })}>
              Pick a counter
            </Link>
          }
        />
      </PageShell>
    );
  }

  return <MinionConsoleView counterId={counterId} />;
}

export default function MinionConsolePage() {
  return (
    <Suspense fallback={<ConsoleFallback />}>
      <ConsoleInner />
    </Suspense>
  );
}
