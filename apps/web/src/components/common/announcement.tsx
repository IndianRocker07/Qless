import { Megaphone } from "lucide-react";
import { cn } from "@/lib/utils";

export function AnnouncementBanner({
  message,
  className,
}: {
  message: string | null;
  className?: string;
}) {
  if (!message) return null;
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-2xl border border-amber/20 bg-amber-soft px-4 py-3 text-sm leading-relaxed text-amber",
        className
      )}
      role="status"
    >
      <Megaphone className="mt-0.5 h-4 w-4 shrink-0" />
      <p>{message}</p>
    </div>
  );
}
