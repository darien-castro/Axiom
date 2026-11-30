"use client";

import { Fragment, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  DashboardSquare01Icon,
  Analytics01Icon,
  ChartHistogramIcon,
  Book02Icon,
  Task01Icon,
  Settings01Icon,
  UserCircleIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import SidebarAccount from "./sidebar-account";
import { Separator } from "@/components/ui/separator";
import { applyTheme, getSavedTheme, getSavedAppearanceMode, systemAppearanceQuery } from "@/lib/themes";

const navItems = [
  {
    name: "Dashboard",
    shortName: "Overview",
    href: "/site/dashboard",
    icon: DashboardSquare01Icon,
    dataNeeded: "Cumulative GPA, active assignments",
  },
  {
    name: "Historical Impact",
    shortName: "Historical Impact",
    href: "/site/historical-impact",
    icon: Analytics01Icon,
    dataNeeded: "Posted scores and assignment group weights",
  },
  {
    name: "Grade Outlook",
    shortName: "Grade Outlook",
    href: "/site/monte-carlo",
    icon: ChartHistogramIcon,
    dataNeeded: "Grade distributions, variance models, simulation bounds",
  },
  {
    name: "Courses",
    shortName: "Courses",
    href: "/site/courses",
    icon: Book02Icon,
    dataNeeded: "Canvas enrolled courses, syllabus weighting, professor data",
  },
  {
    name: "Assignments",
    shortName: "Assignments",
    href: "/site/assignments",
    icon: Task01Icon,
    dataNeeded: "Canvas assignment dates, scores, submission states",
  },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [canvasRevision, setCanvasRevision] = useState(0);
  const refreshPage = () => setCanvasRevision(revision => revision + 1);

  useEffect(() => {
    const systemAppearance = window.matchMedia(systemAppearanceQuery);
    const refreshAppearance = () => applyTheme(getSavedTheme(), getSavedAppearanceMode());
    refreshAppearance();
    systemAppearance.addEventListener("change", refreshAppearance);
    window.addEventListener("storage", refreshAppearance);
    return () => {
      systemAppearance.removeEventListener("change", refreshAppearance);
      window.removeEventListener("storage", refreshAppearance);
    };
  }, []);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
      <Suspense fallback={<Sidebar demo={false} showAccount={false} onReconnect={refreshPage} />}>
        <SidebarMode onReconnect={refreshPage} />
      </Suspense>
      <main className="min-w-0 flex-1 h-screen overflow-y-auto bg-background text-foreground">
        <Fragment key={canvasRevision}>{children}</Fragment>
      </main>
    </div>
  );
}

function SidebarMode({ onReconnect }: { onReconnect: () => void }) {
  return <Sidebar demo={useSearchParams().get("demo") === "1"} onReconnect={onReconnect} />;
}

function Sidebar({ demo, showAccount = !demo, onReconnect }: {
  demo: boolean;
  showAccount?: boolean;
  onReconnect: () => void;
}) {
  const pathname = usePathname();
  const activeItems = demo ? navItems.filter(({ name }) => name === "Historical Impact" || name === "Grade Outlook" || name === "Courses" || name === "Assignments") : navItems;
  const demoQuery = demo ? "?demo=1" : "";

  return (
      <aside className="w-14 shrink-0 border-r border-border bg-card/60 backdrop-blur-md flex flex-col justify-between overflow-y-auto px-2 py-4 select-none md:w-[240px] md:p-5 lg:w-[280px]">
        <div className="flex flex-col gap-6">
          {/* Brand Header matching login screen */}
          <div className="flex items-center justify-between px-2 pt-1">
            <Link
              href={demo ? "/mocksite" : "/"}
              className="flex items-baseline gap-2.5 transition-opacity hover:opacity-85"
            >
              <span className="font-sans text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
                <span className="md:hidden" aria-hidden="true">A</span><span className="sr-only md:not-sr-only">Axiom</span>
              </span>
              <span className="hidden md:inline rounded-full border border-emerald-200/60 bg-emerald-50 dark:border-emerald-900/50 dark:bg-emerald-950/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-widest">
                @UNCC
              </span>
            </Link>
          </div>

          <Separator className="bg-border/60" />

          {/* Nav List */}
          <nav className="flex flex-col gap-1.5" aria-label="Axiom">
            <p className="hidden md:block px-2 text-[0.68rem] font-semibold uppercase tracking-wider text-muted-foreground/70 mb-1">
              Navigation
            </p>
            {activeItems.map((item) => {
              const isActive =
                pathname === item.href ||
                (item.href === "/site/dashboard" && pathname === "/site");

              return (
                <Link
                  key={item.href}
                  href={item.href + demoQuery}
                  aria-current={isActive ? "page" : undefined}
                  className={`group relative flex items-center justify-center md:justify-start gap-3 rounded-xl px-2 md:px-3 py-2.5 text-xs font-medium transition-all duration-200 ${
                    isActive
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 shadow-xs font-semibold"
                      : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                  }`}
                >
                  <HugeiconsIcon
                    icon={item.icon}
                    strokeWidth={isActive ? 2.2 : 1.8}
                    className={`size-4.5 shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                      isActive
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-muted-foreground/80 group-hover:text-foreground"
                    }`}
                  />
                  <div className="sr-only md:not-sr-only md:flex md:flex-col md:truncate">
                    <span className="truncate">{item.name}</span>
                  </div>
                  {isActive && (
                    <span className="ml-auto hidden md:block size-1.5 rounded-full bg-emerald-500" />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="flex flex-col gap-3 pt-4 border-t border-border/60">
          {demo ? <Link href="/" aria-label="Sign in"
            className="flex items-center justify-center gap-3 rounded-xl px-2 py-2 text-xs font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring md:justify-start md:px-3">
            <HugeiconsIcon icon={UserCircleIcon} aria-hidden="true" className="size-8 shrink-0 text-muted-foreground" />
            <span className="sr-only md:not-sr-only">Sign in</span>
          </Link> : showAccount && <SidebarAccount onReconnect={onReconnect} />}
          <Link
            href={"/site/settings" + demoQuery}
            className={`flex items-center justify-center md:justify-start gap-3 rounded-xl px-2 md:px-3 py-2 text-xs font-medium text-muted-foreground transition-all duration-200 hover:bg-muted/40 hover:text-foreground ${
              pathname === "/site/settings"
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 font-semibold"
                : ""
            }`}
          >
            <HugeiconsIcon
              icon={Settings01Icon}
              strokeWidth={1.8}
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span className="sr-only md:not-sr-only">Settings</span>
          </Link>
        </div>
      </aside>
  );
}
