import { countChecks, formatDuration, shortSha, type CheckResult } from "@pr-proof/shared";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  Terminal,
  User,
} from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useReportDetail } from "../api/queries";
import { CheckBar } from "../components/CheckBar";
import { Layout } from "../components/Layout";
import { StatusBadge } from "../components/StatusBadge";
import { buildMarkdownPreview, formatFullTimestamp } from "../utils/format";

function CheckRow({
  check,
  totalDurationMs,
}: {
  check: CheckResult;
  totalDurationMs: number;
}) {
  const defaultExpanded = check.status === "failed" || check.status === "timed_out";
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [copied, setCopied] = useState(false);

  const sharePct =
    totalDurationMs > 0
      ? Math.max(2, Math.round((check.durationMs / totalDurationMs) * 100))
      : 0;

  const handleCopyOutput = async () => {
    if (!check.outputExcerpt) {
      return;
    }
    try {
      await navigator.clipboard.writeText(check.outputExcerpt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in headless/non-HTTPS contexts.
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full flex-col gap-3 p-4 text-left transition hover:bg-slate-50/80 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-zinc-800/40"
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={check.status} />
            <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              {check.name}
            </span>
            {!check.required && (
              <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
                Optional
              </span>
            )}
          </div>
          <p className="truncate font-mono text-xs text-slate-500 dark:text-zinc-400">
            $ {check.command}
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 sm:justify-end">
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-zinc-200">
                {check.status === "skipped" ? "—" : formatDuration(check.durationMs)}
              </span>
              {check.exitCode !== null && (
                <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                  exit {check.exitCode}
                </span>
              )}
            </div>
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
              <div
                style={{ width: `${sharePct}%` }}
                className={`h-full rounded-full ${
                  check.status === "passed"
                    ? "bg-emerald-500"
                    : check.status === "failed"
                      ? "bg-rose-500"
                      : check.status === "timed_out"
                        ? "bg-amber-500"
                        : "bg-slate-400"
                }`}
              />
            </div>
          </div>

          <span className="text-slate-400 dark:text-zinc-500" aria-hidden="true">
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-slate-100 px-4 pb-4 pt-3 dark:border-zinc-800/80">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
              Command output
            </span>
            {check.outputExcerpt && (
              <button
                type="button"
                onClick={handleCopyOutput}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
            )}
          </div>
          <pre className="terminal-scroll overflow-x-auto rounded-lg bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-100 dark:bg-black/80">
            {check.outputExcerpt ?? "(No output captured for this check.)"}
          </pre>
        </div>
      )}
    </div>
  );
}

export function ReportDetailPage() {
  const { owner = "", repo = "", reportId = "" } = useParams();
  const { data: report, isLoading, isError, error } = useReportDetail(owner, repo, reportId);
  const [activeTab, setActiveTab] = useState<"checks" | "markdown">("checks");
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  const fullName = `${owner}/${repo}`;
  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const handleCopyMarkdown = async (markdown: string) => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopiedMarkdown(true);
      setTimeout(() => setCopiedMarkdown(false), 1800);
    } catch {
      // Ignore clipboard failures.
    }
  };

  return (
    <Layout
      breadcrumbs={[
        { label: "Repositories", to: "/" },
        { label: fullName, to: repoPath },
        { label: report ? `PR #${report.prNumber}` : reportId },
      ]}
    >
      <div className="space-y-6">
        <Link
          to={repoPath}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to {fullName}
        </Link>

        {isLoading && (
          <div className="space-y-4" aria-busy="true">
            <div className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
            <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
          </div>
        )}

        {isError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
          >
            Failed to load report: {error instanceof Error ? error.message : "Unknown error"}
          </div>
        )}

        {!isLoading && !isError && !report && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900/50">
            <p className="text-sm font-medium text-slate-900 dark:text-zinc-100">
              Report not found
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              No report with ID <span className="font-mono">{reportId}</span> exists for {fullName}.
            </p>
          </div>
        )}

        {!isLoading && !isError && report && (
          <>
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <StatusBadge status={report.status} size="md" />
                    <span className="font-mono text-sm font-semibold text-slate-500 dark:text-zinc-400">
                      PR #{report.prNumber}
                    </span>
                    <span className="font-mono text-xs text-slate-400 dark:text-zinc-500">
                      {report.reportId}
                    </span>
                  </div>

                  <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-zinc-50">
                    {report.prTitle ?? `Pull Request #${report.prNumber}`}
                  </h1>

                  <p className="text-sm text-slate-600 dark:text-zinc-300">{report.summary}</p>
                </div>

                <div className="flex shrink-0 flex-col items-start gap-2 rounded-lg border border-slate-200/80 bg-slate-50 p-3 text-xs sm:items-end dark:border-zinc-800 dark:bg-zinc-950/60">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-900 dark:text-zinc-100">
                      {countChecks(report.checks).passed}/{report.checks.length} checks passed
                    </span>
                  </div>
                  <CheckBar checks={report.checks} />
                  <span className="inline-flex items-center gap-1 font-mono text-slate-500 dark:text-zinc-400">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    Total {formatDuration(report.totalDurationMs)}
                  </span>
                </div>
              </div>

              <dl className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2 lg:grid-cols-4 dark:border-zinc-800/80">
                <div>
                  <dt className="text-slate-500 dark:text-zinc-400">Branch</dt>
                  <dd className="mt-1 inline-flex items-center gap-1.5 font-mono font-medium text-slate-900 dark:text-zinc-100">
                    <GitBranch className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <span className="truncate">{report.branch}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-zinc-400">Commit</dt>
                  <dd className="mt-1 inline-flex items-center gap-1.5 font-mono font-medium text-slate-900 dark:text-zinc-100">
                    <GitCommitHorizontal className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <span>{shortSha(report.commitSha)}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-zinc-400">Triggered by</dt>
                  <dd className="mt-1 inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-zinc-100">
                    <User className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <span>{report.actor}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-zinc-400">Recorded at</dt>
                  <dd className="mt-1 font-medium text-slate-900 dark:text-zinc-100">
                    {formatFullTimestamp(report.createdAt)}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="space-y-4">
              <div
                role="tablist"
                aria-label="Report views"
                className="inline-flex rounded-lg border border-slate-200 bg-white p-1 text-xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "checks"}
                  onClick={() => setActiveTab("checks")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                    activeTab === "checks"
                      ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  }`}
                >
                  <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                  Check results ({report.checks.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "markdown"}
                  onClick={() => setActiveTab("markdown")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                    activeTab === "markdown"
                      ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  }`}
                >
                  <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                  PR comment markdown
                </button>
              </div>

              {activeTab === "checks" ? (
                <div className="space-y-3" data-testid="check-results-list">
                  {report.checks.map((check, index) => (
                    <CheckRow
                      key={`${check.name}-${index}`}
                      check={check}
                      totalDurationMs={report.totalDurationMs}
                    />
                  ))}
                </div>
              ) : (
                <div
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-zinc-900/70"
                  data-testid="markdown-preview"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                      Exact sticky PR comment format posted by the pr-proof GitHub Action
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCopyMarkdown(buildMarkdownPreview(report))}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      {copiedMarkdown ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Copy markdown
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="terminal-scroll overflow-x-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 dark:bg-black/80">
                    {buildMarkdownPreview(report)}
                  </pre>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </Layout>
  );
}
