import { computePassRate, formatDuration } from "@pr-proof/shared";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderGit2,
  GitBranch,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useRepos } from "../api/queries";
import { Layout } from "../components/Layout";
import { Sparkline } from "../components/Sparkline";
import { StatusBadge } from "../components/StatusBadge";
import { formatRelativeTime } from "../utils/format";

type HealthFilter = "all" | "healthy" | "attention";
type SortOption = "recent" | "passRateAsc" | "passRateDesc" | "name";

export function ReposPage() {
  const { data: repos = [], isLoading, isError, error } = useRepos();
  const [search, setSearch] = useState("");
  const [healthFilter, setHealthFilter] = useState<HealthFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("recent");

  const stats = useMemo(() => {
    const totalReports = repos.reduce((sum, r) => sum + r.totalReports, 0);
    const passedReports = repos.reduce((sum, r) => sum + r.passedReports, 0);
    const avgDurationMs =
      repos.length > 0
        ? Math.round(repos.reduce((sum, r) => sum + r.avgDurationMs, 0) / repos.length)
        : 0;

    return {
      repoCount: repos.length,
      totalReports,
      overallPassRate: computePassRate(passedReports, totalReports),
      avgDurationMs,
    };
  }, [repos]);

  const filteredRepos = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = repos.filter((repo) => {
      if (q && !repo.fullName.toLowerCase().includes(q)) {
        return false;
      }
      if (healthFilter === "healthy" && repo.passRate < 85) {
        return false;
      }
      if (healthFilter === "attention" && repo.passRate >= 85) {
        return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "passRateAsc":
          return a.passRate - b.passRate;
        case "passRateDesc":
          return b.passRate - a.passRate;
        case "name":
          return a.fullName.localeCompare(b.fullName);
        case "recent":
        default:
          return b.latestReport.createdAt.localeCompare(a.latestReport.createdAt);
      }
    });
  }, [repos, search, healthFilter, sortBy]);

  return (
    <Layout>
      <div className="space-y-6">
        <section className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-zinc-50">
              Verified Repositories
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
              Track pull request verification outcomes, pass-rate trends, and check runtimes across
              your repositories.
            </p>
          </div>
        </section>

        <section
          aria-label="Overview metrics"
          className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
        >
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-zinc-400">
              <span>Repositories</span>
              <FolderGit2 className="h-4 w-4 text-slate-400 dark:text-zinc-500" aria-hidden="true" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-zinc-50">
              {stats.repoCount}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Active with pr-proof</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-zinc-400">
              <span>Verifications</span>
              <Activity className="h-4 w-4 text-slate-400 dark:text-zinc-500" aria-hidden="true" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-zinc-50">
              {stats.totalReports}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Recorded PR runs</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-zinc-400">
              <span>Overall pass rate</span>
              <CheckCircle2
                className="h-4 w-4 text-emerald-500 dark:text-emerald-400"
                aria-hidden="true"
              />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {stats.overallPassRate}%
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Across all tracked PRs</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-zinc-400">
              <span>Avg check time</span>
              <Clock className="h-4 w-4 text-slate-400 dark:text-zinc-500" aria-hidden="true" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-zinc-50">
              {formatDuration(stats.avgDurationMs)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Mean run duration</p>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-zinc-500"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter repositories..."
                aria-label="Filter repositories"
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filter by pass rate health"
                className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "healthy", label: "Healthy ≥85%" },
                    { id: "attention", label: "Needs attention" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHealthFilter(tab.id)}
                    aria-pressed={healthFilter === tab.id}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      healthFilter === tab.id
                        ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <label className="sr-only" htmlFor="repo-sort">
                Sort repositories
              </label>
              <select
                id="repo-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
              >
                <option value="recent">Sort: Recent activity</option>
                <option value="passRateAsc">Sort: Lowest pass rate</option>
                <option value="passRateDesc">Sort: Highest pass rate</option>
                <option value="name">Sort: Name</option>
              </select>
            </div>
          </div>

          {isLoading && (
            <div className="space-y-3" aria-busy="true" aria-label="Loading repositories">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                />
              ))}
            </div>
          )}

          {isError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
            >
              Failed to load repositories:{" "}
              {error instanceof Error ? error.message : "Unknown error"}
            </div>
          )}

          {!isLoading && !isError && filteredRepos.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900/50">
              <p className="text-sm font-medium text-slate-900 dark:text-zinc-100">
                No matching repositories
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                Try clearing your search query or switching the health filter.
              </p>
            </div>
          )}

          {!isLoading && !isError && filteredRepos.length > 0 && (
            <ul className="space-y-3" data-testid="repo-list">
              {filteredRepos.map((repo) => {
                const passRateTone =
                  repo.passRate >= 85
                    ? "text-emerald-600 dark:text-emerald-400"
                    : repo.passRate >= 70
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-rose-600 dark:text-rose-400";

                return (
                  <li key={repo.fullName}>
                    <Link
                      to={`/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`}
                      className="group block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-emerald-500/50 hover:shadow-md sm:p-5 dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-emerald-500/40"
                    >
                      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-mono text-base font-semibold text-slate-900 group-hover:text-emerald-700 dark:text-zinc-50 dark:group-hover:text-emerald-400">
                              {repo.owner}/<span className="font-bold">{repo.repo}</span>
                            </span>
                            <StatusBadge status={repo.latestReport.status} />
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
                            <span>
                              Latest:{" "}
                              <span className="font-medium text-slate-700 dark:text-zinc-200">
                                PR #{repo.latestReport.prNumber}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono">
                              <GitBranch className="h-3 w-3" aria-hidden="true" />
                              <span className="max-w-[180px] truncate">
                                {repo.latestReport.branch}
                              </span>
                            </span>
                            <span>{formatRelativeTime(repo.latestReport.createdAt)}</span>
                            <span className="tabular-nums">
                              {repo.latestReport.checksPassed}/{repo.latestReport.checksTotal}{" "}
                              checks
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-5 border-t border-slate-100 pt-3 md:border-t-0 md:pt-0 dark:border-zinc-800/80">
                          <div className="flex items-center gap-4">
                            <div className="text-left md:text-right">
                              <p
                                className={`font-mono text-xl font-bold tabular-nums ${passRateTone}`}
                              >
                                {repo.passRate}%
                              </p>
                              <p className="text-[11px] tabular-nums text-slate-500 dark:text-zinc-400">
                                {repo.passedReports}/{repo.totalReports} passed · avg{" "}
                                {formatDuration(repo.avgDurationMs)}
                              </p>
                            </div>

                            <Sparkline
                              points={repo.trend}
                              passRate={repo.passRate}
                              label={`Pass-rate trend for ${repo.fullName}: ${repo.passRate}% overall`}
                            />
                          </div>

                          <ArrowRight
                            className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-600 dark:text-zinc-500 dark:group-hover:text-emerald-400"
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Layout>
  );
}
