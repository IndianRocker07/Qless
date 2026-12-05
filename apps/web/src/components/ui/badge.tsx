import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold leading-none",
  {
    variants: {
      variant: {
        default: "border-line bg-cream text-muted",
        coral: "border-coral/20 bg-coral-soft text-coral-deep",
        teal: "border-teal/15 bg-teal-soft text-teal",
        blue: "border-blue/15 bg-blue-soft text-blue",
        amber: "border-amber/20 bg-amber-soft text-amber",
        green: "border-green/15 bg-green-soft text-green",
        orange: "border-orange/20 bg-orange-soft text-orange",
        outline: "border-line bg-transparent text-muted",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
