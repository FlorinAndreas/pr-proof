import {
  STICKY_COMMENT_MARKER,
  countChecks,
  formatDuration,
  shortSha,
  type CheckResult,
  type ReportPayload,
  type VerificationStatus,
} from "@pr-proof/shared";
import type { RunChecksResult } from "./runner.js";

export interface ReportMetadata {
  owner: string;
  repo: string;
  prNumber: number;
  prTitle?: string;
  prUrl?: string;
  commitSha: string;
  branch: string;
  actor: string;
  createdAt?: string;
}

export function buildSummary(
  checks: readonly CheckResult[],
  overallStatus: VerificationStatus,
  totalDurationMs: number,
): string {
  const requiredChecks = checks.filter((c) => c.required);
  const optionalFailures = checks.filter(
    (c) => !c.required && (c.status === "failed" || c.status === "timed_out"),
  );
  const requiredFailures = requiredChecks.filter(
    (c) => c.status === "failed" || c.status === "timed_out",
  );
  const durationText = formatDuration(totalDurationMs);

  const slowest = [...checks].sort((a, b) => b.durationMs - a.durationMs)[0];
  const slowestClause =
    slowest && slowest.durationMs > 0
      ? ` (slowest: ${slowest.name} at ${formatDuration(slowest.durationMs)})`
      : "";

  if (overallStatus === "passed") {
    if (optionalFailures.length > 0) {
      const names = optionalFailures.map((c) => c.name).join(", ");
      return `All ${requiredChecks.length} required checks passed in ${durationText}; ${optionalFailures.length} optional check${optionalFailures.length === 1 ? "" : "s"} failed (${names}).`;
    }
    return `All ${checks.length} check${checks.length === 1 ? "" : "s"} passed in ${durationText}${slowestClause}.`;
  }

  const failedNames = requiredFailures.map((c) => c.name).join(", ");
  const skippedCount = checks.filter((c) => c.status === "skipped").length;
  const skippedClause = skippedCount > 0 ? ` (${skippedCount} skipped due to fail-fast)` : "";

  return `Verification failed: ${requiredFailures.length} of ${requiredChecks.length} required check${requiredChecks.length === 1 ? "" : "s"} failed (${failedNames}) in ${durationText}${skippedClause}.`;
}

export function buildReportPayload(
  meta: ReportMetadata,
  runResult: RunChecksResult,
): ReportPayload {
  return {
    owner: meta.owner,
    repo: meta.repo,
    prNumber: meta.prNumber,
    ...(meta.prTitle ? { prTitle: meta.prTitle } : {}),
    ...(meta.prUrl ? { prUrl: meta.prUrl } : {}),
    commitSha: meta.commitSha,
    branch: meta.branch,
    actor: meta.actor,
    status: runResult.status,
    summary: buildSummary(runResult.checks, runResult.status, runResult.totalDurationMs),
    totalDurationMs: runResult.totalDurationMs,
    checks: runResult.checks,
    createdAt: meta.createdAt ?? new Date().toISOString(),
  };
}

function escapeTableCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function formatStatusLabel(status: CheckResult["status"]): string {
  switch (status) {
    case "passed":
      return "✓ Pass";
    case "failed":
      return "✗ Fail";
    case "timed_out":
      return "⏱ Timeout";
    case "skipped":
      return "○ Skipped";
  }
}

function safeCodeFence(content: string): string {
  const longestBacktickRun = Math.max(
    0,
    ...(content.match(/`+/g) ?? []).map((match) => match.length),
  );
  const fence = "`".repeat(Math.max(3, longestBacktickRun + 1));
  return `${fence}text\n${content}\n${fence}`;
}

export interface RenderMarkdownOptions {
  dashboardUrl?: string;
  reportId?: string;
}

export function renderMarkdownReport(
  report: ReportPayload,
  options: RenderMarkdownOptions = {},
): string {
  const counts = countChecks(report.checks);
  const heading =
    report.status === "passed"
      ? "## pr-proof: Passed"
      : "## pr-proof: Verification failed";

  const lines: string[] = [
    STICKY_COMMENT_MARKER,
    heading,
    "",
    report.summary,
    "",
  ];

  const metaItems: string[] = [
    `**Commit:** \`${shortSha(report.commitSha)}\``,
    `**Branch:** \`${report.branch}\``,
    `**Checks:** ${counts.passed}/${counts.total} passed`,
    `**Duration:** ${formatDuration(report.totalDurationMs)}`,
  ];

  if (options.dashboardUrl) {
    const cleanBase = options.dashboardUrl.replace(/\/+$/, "");
    const reportPath = options.reportId
      ? `/repos/${encodeURIComponent(report.owner)}/${encodeURIComponent(report.repo)}/reports/${encodeURIComponent(options.reportId)}`
      : `/repos/${encodeURIComponent(report.owner)}/${encodeURIComponent(report.repo)}`;
    metaItems.push(`[View in dashboard](${cleanBase}${reportPath})`);
  }

  lines.push(metaItems.join(" · "));
  lines.push("");
  lines.push("| Check | Status | Duration | Command |");
  lines.push("| :--- | :--- | ---: | :--- |");

  for (const check of report.checks) {
    const nameLabel = check.required
      ? escapeTableCell(check.name)
      : `${escapeTableCell(check.name)} _(optional)_`;
    const statusLabel = formatStatusLabel(check.status);
    const durationLabel =
      check.status === "skipped" ? "—" : formatDuration(check.durationMs);
    const commandLabel = `\`${escapeTableCell(check.command)}\``;
    lines.push(`| ${nameLabel} | ${statusLabel} | ${durationLabel} | ${commandLabel} |`);
  }

  const failingChecks = report.checks.filter(
    (c) => c.status === "failed" || c.status === "timed_out",
  );

  if (failingChecks.length > 0) {
    lines.push("");
    lines.push("### Failure details");
    lines.push("");

    for (const check of failingChecks) {
      const exitLabel =
        check.status === "timed_out"
          ? "timed out"
          : `exit code ${check.exitCode ?? "unknown"}`;
      lines.push(`<details open>`);
      lines.push(
        `<summary><strong>${escapeTableCell(check.name)}</strong> (${exitLabel}, ${formatDuration(check.durationMs)})</summary>`,
      );
      lines.push("");
      lines.push(
        safeCodeFence(check.outputExcerpt ?? "(no output captured)"),
      );
      lines.push("");
      lines.push(`</details>`);
      lines.push("");
    }
  } else {
    lines.push("");
  }

  lines.push(
    `<sub>Updated ${report.createdAt} · PR #${report.prNumber} · Generated by pr-proof</sub>`,
  );

  return lines.join("\n");
}
