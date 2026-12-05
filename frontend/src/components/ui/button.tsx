import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'accent' | 'dark' | 'surface' | 'danger' | 'ghost' | 'cyan' | 'lime' | 'pink';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

const variants: Record<ButtonVariant, string> = {
  accent: 'brutal-btn-accent',
  dark: 'brutal-btn-dark',
  surface: 'brutal-btn',
  danger: 'brutal-btn-danger',
  ghost: 'brutal-btn-ghost',
  cyan: 'brutal-btn bg-cyan',
  lime: 'brutal-btn bg-lime',
  pink: 'brutal-btn bg-pink text-ink',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-10 px-3 py-2 text-[11px]',
  md: '',
  lg: 'min-h-14 px-7 text-sm',
  xl: 'min-h-16 px-8 text-base',
};

export function buttonClasses(opts: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(variants[opts.variant ?? 'surface'], sizes[opts.size ?? 'md'], opts.className);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'surface', size = 'md', type = 'button', ...props },
  ref,
) {
  return <button ref={ref} type={type} className={buttonClasses({ variant, size, className })} {...props} />;
});

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block size-4 animate-spin border-2 border-current border-t-transparent', className)}
    />
  );
}
