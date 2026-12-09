import { ChevronRight, FlaskConical, Moon, ShieldCheck, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { isDemoMode } from "../api/client";
import { useTheme } from "../context/theme";

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

interface LayoutProps {
  breadcrumbs?: BreadcrumbItem[];
  children: ReactNode;
}

export function Layout({ breadcrumbs = [], children }: LayoutProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-emerald-600 focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/90">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              to="/"
              className="flex shrink-0 items-center gap-2 rounded-md py-1 text-sm font-semibold tracking-tight text-slate-900 transition hover:opacity-80 dark:text-zinc-50"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-sm">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-mono text-base font-bold tracking-tight">pr-proof</span>
            </Link>

            {breadcrumbs.length > 0 && (
              <nav
                aria-label="Breadcrumb"
                className="flex min-w-0 items-center gap-1 text-sm text-slate-500 dark:text-zinc-400"
              >
                {breadcrumbs.map((crumb, index) => (
                  <span key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-1">
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
                    {crumb.to ? (
                      <Link
                        to={crumb.to}
                        className="truncate rounded px-1 py-0.5 hover:text-slate-900 dark:hover:text-zinc-100"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      <span
                        className="truncate font-medium text-slate-900 dark:text-zinc-100"
                        aria-current="page"
                      >
                        {crumb.label}
                      </span>
                    )}
                  </span>
                ))}
              </nav>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isDemoMode && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/80 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-300"
                data-testid="demo-mode-badge"
              >
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Demo data</span>
              </span>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {isDemoMode && (
        <div
          role="status"
          className="border-b border-amber-200/80 bg-amber-50/70 dark:border-amber-900/40 dark:bg-amber-950/25"
          data-testid="demo-mode-banner"
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-amber-900 sm:px-6 dark:text-amber-200/90">
            <p>
              <strong className="font-semibold">Demo mode active:</strong> displaying realistic
              seeded sample verification data with no live backend required.
            </p>
            <span className="font-mono text-[11px] text-amber-800/80 dark:text-amber-300/75">
              Set VITE_API_URL to connect a live API
            </span>
          </div>
        </div>
      )}

      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>

      <footer className="border-t border-slate-200/80 bg-white/60 dark:border-zinc-800/80 dark:bg-zinc-950/60">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6 dark:text-zinc-400">
          <p>
            <span className="font-mono font-medium text-slate-700 dark:text-zinc-300">
              pr-proof
            </span>{" "}
            — Pull request verification bot and reporting dashboard.
          </p>
          <p>Open source · MIT License · Built by Florin Andreas</p>
        </div>
      </footer>
    </div>
  );
}
