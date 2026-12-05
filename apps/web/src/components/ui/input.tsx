import * as React from "react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        "flex h-12 w-full rounded-xl border border-line bg-paper px-3.5 text-base text-ink shadow-sm transition-colors placeholder:text-muted/60 focus-visible:border-coral/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/20 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";

export { Input };
