import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/40 focus-visible:ring-offset-2 focus-visible:ring-offset-cream disabled:pointer-events-none disabled:opacity-45 active:scale-[0.99]",
  {
    variants: {
      variant: {
        default: "bg-coral text-white shadow-soft hover:bg-coral-deep",
        secondary: "bg-paper text-ink border border-line shadow-soft hover:bg-cream",
        outline: "border border-line bg-transparent text-ink hover:bg-coral-soft/60",
        ghost: "text-ink hover:bg-ink/5",
        soft: "bg-coral-soft text-coral-deep hover:bg-coral-soft/70",
        teal: "bg-teal text-white shadow-soft hover:bg-teal/90",
        destructive: "bg-white text-red-700 border border-red-200 hover:bg-red-50",
        success: "bg-green text-white shadow-soft hover:bg-green/90",
      },
      size: {
        sm: "h-9 px-3 text-xs",
        default: "h-11 px-4",
        lg: "h-12 px-6 text-base",
        xl: "h-14 px-8 text-base",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
);
Button.displayName = "Button";

export { Button };
