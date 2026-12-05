'use client';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export function PhoneInput({
  value,
  onChange,
  disabled,
  autoFocus,
  className,
  id,
}: {
  value: string;
  onChange: (digits: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
  id?: string;
}) {
  return (
    <div className={cn('flex border-[3px] border-ink bg-surface focus-within:ring-4 focus-within:ring-blue/25', className)}>
      <span className="grid w-16 shrink-0 place-items-center border-r-[3px] border-ink bg-yellow font-mono text-base font-black">
        +91
      </span>
      <Input
        id={id}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        autoFocus={autoFocus}
        disabled={disabled}
        placeholder="98765 43210"
        value={value}
        maxLength={10}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 10))}
        className="border-0 bg-transparent shadow-none focus:ring-0"
      />
    </div>
  );
}
