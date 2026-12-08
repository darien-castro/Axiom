"use client";

import Link from "next/link";
import { useEffect } from "react";
import { applyTheme, getSavedTheme, getSavedDarkMode } from "@/lib/themes";

export default function Layout({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const savedTheme = getSavedTheme();
    const savedDark = getSavedDarkMode();
    applyTheme(savedTheme, savedDark);
  }, []);

  return (
    <div className="flex min-h-screen w-full flex-col bg-background text-foreground">
      <header className="sticky top-0 z-50 flex w-full items-center justify-between border-b border-border bg-background/95 px-4 py-3 backdrop-blur md:px-8">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex items-baseline gap-2 transition-opacity hover:opacity-80"
          >
            <span className="font-sans text-xl font-extrabold tracking-tight text-foreground">
              Axiom
            </span>
            <span className="rounded-full border border-emerald-200/60 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400">
              @UNCC
            </span>
          </Link>
          <span className="hidden rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 sm:inline-block">
            Mock Canvas Sandbox
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Link
            href="/site/dashboard"
            className="rounded-lg border border-border px-3 py-1.5 font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
          >
            Live App
          </Link>
          <Link
            href="/"
            className="rounded-lg border border-border px-3 py-1.5 font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
          >
            Sign In
          </Link>
        </div>
      </header>
      <main className="flex flex-1 w-full flex-col">{children}</main>
    </div>
  );
}
