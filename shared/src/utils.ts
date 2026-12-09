import type {
  CheckResult,
  PassRateTrendPoint,
  RepoSummary,
  StoredReport,
} from "./schemas.js";

export function formatDuration(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  if (safe < 1000) {
    return `${safe}ms`;
  }
  const totalSeconds = safe / 1000;
  if (totalSeconds < 59.95) {
    return `${(Math.round(safe / 100) / 10).toFixed(1)}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const remainingSeconds = Math.round(totalSeconds % 60);
  if (remainingSeconds === 60) {
    return `${minutes + 1}m 0s`;
  }
  return `${minutes}m ${remainingSeconds}s`;
}

export function computePassRate(passed: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.round((passed / total) * 1000) / 10;
}

export function shortSha(sha: string): string {
  return sha.slice(0, 7);
}

export function countChecks(checks: readonly CheckResult[]): {
  passed: number;
  failed: number;
  skipped: number;
  timedOut: number;
  total: number;
} {
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let timedOut = 0;

  for (const check of checks) {
    switch (check.status) {
      case "passed":
        passed += 1;
        break;
      case "failed":
        failed += 1;
        break;
      case "skipped":
        skipped += 1;
        break;
      case "timed_out":
        timedOut += 1;
        break;
    }
  }

  return { passed, failed, skipped, timedOut, total: checks.length };
}

export function buildTrendPoints(reports: readonly StoredReport[]): PassRateTrendPoint[] {
  const byDate = new Map<string, { total: number; passed: number }>();

  for (const report of reports) {
    const date = report.createdAt.slice(0, 10);
    const bucket = byDate.get(date) ?? { total: 0, passed: 0 };
    bucket.total += 1;
    if (report.status === "passed") {
      bucket.passed += 1;
    }
    byDate.set(date, bucket);
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([date, bucket]) => ({
      date,
      total: bucket.total,
      passed: bucket.passed,
      passRate: computePassRate(bucket.passed, bucket.total),
    }));
}

export function summarizeRepoReports(
  owner: string,
  repo: string,
  reports: readonly StoredReport[],
): RepoSummary | null {
  if (reports.length === 0) {
    return null;
  }

  const sortedDesc = [...reports].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const latest = sortedDesc[0];
  if (!latest) {
    return null;
  }

  let passedReports = 0;
  let totalDuration = 0;
  for (const report of sortedDesc) {
    if (report.status === "passed") {
      passedReports += 1;
    }
    totalDuration += report.totalDurationMs;
  }

  const totalReports = sortedDesc.length;
  const failedReports = totalReports - passedReports;
  const latestCounts = countChecks(latest.checks);

  return {
    owner,
    repo,
    fullName: `${owner}/${repo}`,
    totalReports,
    passedReports,
    failedReports,
    passRate: computePassRate(passedReports, totalReports),
    avgDurationMs: Math.round(totalDuration / totalReports),
    trend: buildTrendPoints(sortedDesc),
    latestReport: {
      reportId: latest.reportId,
      prNumber: latest.prNumber,
      prTitle: latest.prTitle,
      commitSha: latest.commitSha,
      branch: latest.branch,
      actor: latest.actor,
      status: latest.status,
      totalDurationMs: latest.totalDurationMs,
      createdAt: latest.createdAt,
      checksPassed: latestCounts.passed,
      checksTotal: latestCounts.total,
    },
  };
}
