import { describe, expect, it } from "vitest";
import type { StoredReport } from "./schemas.js";
import { computePassRate, formatDuration, summarizeRepoReports } from "./utils.js";

describe("formatDuration", () => {
  it("formats milliseconds below one second", () => {
    expect(formatDuration(0)).toBe("0ms");
    expect(formatDuration(420)).toBe("420ms");
    expect(formatDuration(999)).toBe("999ms");
  });

  it("formats seconds below one minute with one decimal", () => {
    expect(formatDuration(1000)).toBe("1.0s");
    expect(formatDuration(1450)).toBe("1.5s");
    expect(formatDuration(59_400)).toBe("59.4s");
  });

  it("formats minutes and handles 60s rounding rollover", () => {
    expect(formatDuration(60_000)).toBe("1m 0s");
    expect(formatDuration(134_000)).toBe("2m 14s");
    expect(formatDuration(119_600)).toBe("2m 0s");
  });

  it("clamps negative durations to zero", () => {
    expect(formatDuration(-50)).toBe("0ms");
  });
});

describe("computePassRate", () => {
  it("returns 0 when total is zero", () => {
    expect(computePassRate(0, 0)).toBe(0);
  });

  it("rounds to one decimal place", () => {
    expect(computePassRate(2, 3)).toBe(66.7);
    expect(computePassRate(5, 5)).toBe(100);
    expect(computePassRate(5, 7)).toBe(71.4);
  });
});

describe("summarizeRepoReports", () => {
  const sampleReport = (overrides: Partial<StoredReport>): StoredReport => ({
    reportId: "rpt_1",
    owner: "florinandreas",
    repo: "pr-proof",
    prNumber: 1,
    commitSha: "abcdef1234567890",
    branch: "main",
    actor: "florinandreas",
    status: "passed",
    summary: "All 1 checks passed.",
    totalDurationMs: 5000,
    createdAt: "2026-12-01T10:00:00.000Z",
    checks: [
      {
        name: "Lint",
        command: "pnpm lint",
        status: "passed",
        exitCode: 0,
        durationMs: 5000,
        required: true,
      },
    ],
    ...overrides,
  });

  it("returns null for an empty list", () => {
    expect(summarizeRepoReports("florinandreas", "pr-proof", [])).toBeNull();
  });

  it("aggregates pass rate, average duration, latest report, and daily trend", () => {
    const reports = [
      sampleReport({
        reportId: "rpt_1",
        prNumber: 10,
        status: "failed",
        totalDurationMs: 4000,
        createdAt: "2026-12-01T10:00:00.000Z",
      }),
      sampleReport({
        reportId: "rpt_2",
        prNumber: 11,
        status: "passed",
        totalDurationMs: 6000,
        createdAt: "2026-12-01T15:00:00.000Z",
      }),
      sampleReport({
        reportId: "rpt_3",
        prNumber: 12,
        status: "passed",
        totalDurationMs: 8000,
        createdAt: "2026-12-03T09:00:00.000Z",
      }),
    ];

    const summary = summarizeRepoReports("florinandreas", "pr-proof", reports);
    expect(summary).not.toBeNull();
    expect(summary?.totalReports).toBe(3);
    expect(summary?.passedReports).toBe(2);
    expect(summary?.failedReports).toBe(1);
    expect(summary?.passRate).toBe(66.7);
    expect(summary?.avgDurationMs).toBe(6000);
    expect(summary?.latestReport.reportId).toBe("rpt_3");
    expect(summary?.trend).toEqual([
      { date: "2026-12-01", total: 2, passed: 1, passRate: 50 },
      { date: "2026-12-03", total: 1, passed: 1, passRate: 100 },
    ]);
  });
});
