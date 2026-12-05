import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { NeoLogo } from '@/components/common/neo-logo';

export default function NotFound() {
  return (
    <div className="paper-grid flex min-h-dvh flex-col items-center justify-center px-4 py-16">
      <div className="w-full max-w-md border-[3px] border-ink bg-surface p-6 shadow-brutal-lg">
        <NeoLogo />
        <p className="mt-8 font-display text-7xl font-black leading-none tracking-tighter">404</p>
        <h1 className="mt-2 font-display text-2xl font-black uppercase tracking-tight">This page has left the queue</h1>
        <p className="mt-2 text-sm font-medium leading-snug text-ink/60">
          Check the QR code or link again. Branch codes look like <span className="font-mono font-bold">csc-demo</span>.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/" className={buttonClasses({ variant: 'accent' })}>
            Go home
          </Link>
          <Link href="/branch/?s=csc-demo" className={buttonClasses({ variant: 'surface' })}>
            Demo branch
          </Link>
        </div>
      </div>
    </div>
  );
}
