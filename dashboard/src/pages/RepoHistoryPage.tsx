import { countChecks, formatDuration, shortSha } from "@pr-proof/shared";
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  GitBranch,
  GitCommitHorizontal,
  Search,
  User,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useRepoReports } from "../api/queries";
import { CheckBar } from "../components/CheckBar";
import { Layout } from "../components/Layout";
import { StatusBadge } from "../components/StatusBadge";
import { TrendChart } from "../components/TrendChart";
import { formatRelativeTime } from "../utils/format";

type StatusFilter = "all" | "passed" | "failed";

export function RepoHistoryPage() {
  const { owner = "", repo = "" } = useParams();
  const { data, isLoading, isError, error } = useRepoReports(owner, repo);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");

  const filteredReports = useMemo(() => {
    const reports = data?.reports ?? [];
    const q = search.trim().toLowerCase();

    return reports.filter((report) => {
      if (statusFilter !== "all" && report.status !== statusFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      const haystack = [
        `#${report.prNumber}`,
        report.prTitle ?? "",
        report.branch,
        report.actor,
        report.commitSha,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [data?.reports, statusFilter, search]);

  const fullName = `${owner}/${repo}`;

  return (
    <Layout breadcrumbs={[{ label: "Repositories", to: "/" }, { label: fullName }]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to repositories
            </Link>
            <h1 className="mt-2 font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-zinc-50">
              {owner}/<span>{repo}</span>
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
              Pull request verification history and check breakdown.
            </p>
          </div>

          {data?.summary && (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                <span className="text-slate-500 dark:text-zinc-400">Pass rate </span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {data.summary.passRate}%
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                <span className="text-slate-500 dark:text-zinc-400">Runs </span>
                <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100">
                  {data.summary.passedReports}/{data.summary.totalReports}
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                <span className="text-slate-500 dark:text-zinc-400">Avg duration </span>
                <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100">
                  {formatDuration(data.summary.avgDurationMs)}
                </span>
              </div>
            </div>
          )}
        </div>

        {isLoading && (
          <div className="space-y-4" aria-busy="true">
            <div className="h-52 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
            <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
          </div>
        )}

        {isError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
          >
            Failed to load reports: {error instanceof Error ? error.message : "Unknown error"}
          </div>
        )}

        {!isLoading && !isError && data && (
          <>
            {data.summary && <TrendChart points={data.summary.trend} repoName={fullName} />}

            <section className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative w-full sm:max-w-sm">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-zinc-500"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by PR #, title, branch, or author..."
                    aria-label="Search reports"
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>

                <div
                  role="group"
                  aria-label="Filter reports by status"
                  className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-900"
                >
                  {(
                    [
                      { id: "all", label: `All (${data.reports.length})` },
                      {
                        id: "passed",
                        label: `Passed (${data.reports.filter((r) => r.status === "passed").length})`,
                      },
                      {
                        id: "failed",
                        label: `Failed (${data.reports.filter((r) => r.status === "failed").length})`,
                      },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setStatusFilter(item.id)}
                      aria-pressed={statusFilter === item.id}
                      className={`rounded-md px-2.5 py-1 font-medium transition ${
                        statusFilter === item.id
                          ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                          : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredReports.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900/50">
                  <p className="text-sm font-medium text-slate-900 dark:text-zinc-100">
                    No verification reports found
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                    Adjust your filters or run pr-proof on a pull request to populate history.
                  </p>
                </div>
              ) : (
                <div
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70"
                  data-testid="report-history-list"
                >
                  <ul className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                    {filteredReports.map((report) => {
                      const counts = countChecks(report.checks);
                      return (
                        <li key={report.reportId}>
                          <Link
                            to={`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/reports/${encodeURIComponent(report.reportId)}`}
                            className="group flex flex-col gap-3 px-4 py-4 transition hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:hover:bg-zinc-800/40"
                          >
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <StatusBadge status={report.status} />
                                <span className="font-mono text-xs font-semibold text-slate-500 dark:text-zinc-400">
                                  PR #{report.prNumber}
                                </span>
                                <span className="truncate text-sm font-semibold text-slate-900 group-hover:text-emerald-700 dark:text-zinc-100 dark:group-hover:text-emerald-400">
                                  {report.prTitle ?? report.branch}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
                                <span className="inline-flex items-center gap-1 font-mono">
                                  <GitBranch className="h-3 w-3" aria-hidden="true" />
                                  <span className="max-w-[160px] truncate">{report.branch}</span>
                                </span>
                                <span className="inline-flex items-center gap-1 font-mono">
                                  <GitCommitHorizontal className="h-3 w-3" aria-hidden="true" />
                                  {shortSha(report.commitSha)}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <User className="h-3 w-3" aria-hidden="true" />
                                  {report.actor}
                                </span>
                                <span>{formatRelativeTime(report.createdAt)}</span>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-4 sm:justify-end">
                              <div className="flex flex-col items-start gap-1 sm:items-end">
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="font-mono font-medium tabular-nums text-slate-700 dark:text-zinc-200">
                                    {counts.passed}/{counts.total} passed
                                  </span>
                                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                                    <Clock className="h-3 w-3" aria-hidden="true" />
                                    {formatDuration(report.totalDurationMs)}
                                  </span>
                                </div>
                                <CheckBar checks={report.checks} />
                              </div>

                              <ChevronRight
                                className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-600 dark:text-zinc-500 dark:group-hover:text-emerald-400"
                                aria-hidden="true"
                              />
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </Layout>
  );
}
