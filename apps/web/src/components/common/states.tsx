import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: { label: string; href: string };
}) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-line bg-paper/60 px-6 py-12 text-center">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-coral-soft text-coral-deep">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="font-display text-lg font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-xs text-sm leading-relaxed text-muted">{description}</p>
      {action && (
        <Link href={action.href} className={cn(buttonVariants({ variant: "default" }), "mt-5")}>
          {action.label}
        </Link>
      )}
    </div>
  );
}

export function ErrorState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-3xl border border-line bg-paper px-6 py-10 text-center">
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">{description}</p>
      <Link href="/" className={cn(buttonVariants({ variant: "secondary" }), "mt-5")}>
        Back home
      </Link>
    </div>
  );
}
