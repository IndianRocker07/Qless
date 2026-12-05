import Link from "next/link";
import { cn } from "@/lib/utils";

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "font-display text-2xl font-semibold tracking-tight text-ink transition-opacity hover:opacity-80",
        className
      )}
    >
      qless<span className="text-coral">.</span>
    </Link>
  );
}
