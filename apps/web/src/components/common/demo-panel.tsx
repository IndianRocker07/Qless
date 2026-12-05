"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FlaskConical, RotateCcw, Users, LogOut, ArrowRight } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function DemoPanel() {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<"crowd" | "reset" | null>(null);
  const { session, logout, isMinion } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  async function simulate() {
    setBusy("crowd");
    try {
      const n = await api.simulateCrowd();
      await queryClient.invalidateQueries();
      toast.success(`Added ${n} walk-ins to Aadhaar – Update.`);
      setOpen(false);
    } catch {
      toast.error("Couldn't simulate a crowd.");
    } finally {
      setBusy(null);
    }
  }

  async function reset() {
    setBusy("reset");
    try {
      await api.resetDemo();
      await queryClient.invalidateQueries();
      toast.success("Demo data reset.");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Couldn't reset the demo.");
    } finally {
      setBusy(null);
    }
  }

  if (pathname === "/" || pathname.startsWith("/login")) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-4 left-4 z-40 grid h-10 w-10 place-items-center rounded-full border border-line bg-paper/95 text-muted shadow-soft backdrop-blur transition-colors hover:text-ink"
        aria-label="Open demo controls"
        title="Demo controls"
      >
        <FlaskConical className="h-4 w-4" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Demo controls</DialogTitle>
            <DialogDescription>
              This build runs entirely in your browser. Use two tabs — one as the visitor, one as
              the minion — to watch the queue update live.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Button
              variant="secondary"
              className="w-full justify-start"
              onClick={simulate}
              disabled={busy !== null}
            >
              <Users className="h-4 w-4" />
              {busy === "crowd" ? "Adding people…" : "Simulate a crowd (+6)"}
            </Button>

            <Button
              variant="secondary"
              className="w-full justify-start"
              onClick={reset}
              disabled={busy !== null}
            >
              <RotateCcw className="h-4 w-4" />
              {busy === "reset" ? "Resetting…" : "Reset demo data"}
            </Button>
          </div>

          <div className="my-4 h-px bg-line" />

          <div className="space-y-1">
            <Link
              href="/b/demo"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm text-ink transition-colors hover:bg-cream"
            >
              <span>Visitor demo · branch page</span>
              <ArrowRight className="h-4 w-4 text-muted" />
            </Link>
            <Link
              href="/minion"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm text-ink transition-colors hover:bg-cream"
            >
              <span>Minion demo · counter</span>
              <ArrowRight className="h-4 w-4 text-muted" />
            </Link>
            {session && (
              <Link
                href="/me"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm text-ink transition-colors hover:bg-cream"
              >
                <span>My tickets · {session.name}</span>
                <ArrowRight className="h-4 w-4 text-muted" />
              </Link>
            )}
          </div>

          {session && (
            <Button
              variant="ghost"
              className="mt-3 w-full justify-start text-muted hover:text-ink"
              onClick={() => {
                logout();
                setOpen(false);
                router.push("/");
              }}
            >
              <LogOut className="h-4 w-4" />
              {isMinion ? "Sign out of minion demo" : "Sign out"}
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
