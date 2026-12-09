import { STICKY_COMMENT_MARKER } from "@pr-proof/shared";
import { describe, expect, it } from "vitest";
import { buildReportPayload, buildSummary, renderMarkdownReport } from "./report.js";
import type { RunChecksResult } from "./runner.js";

const meta = {
  owner: "florinandreas",
  repo: "pr-proof",
  prNumber: 42,
  prTitle: "Add DynamoDB pagination",
  commitSha: "9f4c2a1b8e3d7061a24e91f5c3082d4a7e1b6c09",
  branch: "feat/dynamo-pagination",
  actor: "florinandreas",
  createdAt: "2026-12-08T18:00:00.000Z",
};

describe("buildSummary", () => {
  it("describes all passed checks with slowest check", () => {
    const summary = buildSummary(
      [
        { name: "Lint", command: "pnpm lint", status: "passed", exitCode: 0, durationMs: 2100, required: true },
        { name: "Unit Tests", command: "pnpm test", status: "passed", exitCode: 0, durationMs: 8400, required: true },
      ],
      "passed",
      10500,
    );
    expect(summary).toBe("All 2 checks passed in 10.5s (slowest: Unit Tests at 8.4s).");
  });

  it("mentions optional failures when required checks pass", () => {
    const summary = buildSummary(
      [
        { name: "Lint", command: "pnpm lint", status: "passed", exitCode: 0, durationMs: 1000, required: true },
        { name: "Size", command: "pnpm size", status: "failed", exitCode: 1, durationMs: 500, required: false },
      ],
      "passed",
      1500,
    );
    expect(summary).toContain("All 1 required checks passed");
    expect(summary).toContain("1 optional check failed (Size)");
  });

  it("lists failed required checks and fail-fast skipped count", () => {
    const summary = buildSummary(
      [
        { name: "Lint", command: "pnpm lint", status: "failed", exitCode: 1, durationMs: 1200, required: true },
        { name: "Tests", command: "pnpm test", status: "skipped", exitCode: null, durationMs: 0, required: true },
      ],
      "failed",
      1200,
    );
    expect(summary).toBe(
      "Verification failed: 1 of 2 required checks failed (Lint) in 1.2s (1 skipped due to fail-fast).",
    );
  });
});

describe("renderMarkdownReport", () => {
  it("renders a sticky markdown table with dashboard deep link", () => {
    const runResult: RunChecksResult = {
      status: "passed",
      totalDurationMs: 11200,
      checks: [
        { name: "Lint", command: "pnpm lint | cat", status: "passed", exitCode: 0, durationMs: 2800, required: true },
        { name: "Unit Tests", command: "pnpm test:unit", status: "passed", exitCode: 0, durationMs: 8400, required: true },
      ],
    };

    const report = buildReportPayload(meta, runResult);
    const md = renderMarkdownReport(report, {
      dashboardUrl: "https://proof.florinandreas.com/",
      reportId: "rpt_123",
    });

    expect(md.startsWith(STICKY_COMMENT_MARKER)).toBe(true);
    expect(md).toContain("## pr-proof: Passed");
    expect(md).toContain("`9f4c2a1`");
    expect(md).toContain("| Lint | ✓ Pass | 2.8s | `pnpm lint \\| cat` |");
    expect(md).toContain(
      "[View in dashboard](https://proof.florinandreas.com/repos/florinandreas/pr-proof/reports/rpt_123)",
    );
    expect(md).not.toContain("### Failure details");
  });

  it("renders failure details with safe fencing when output contains backticks", () => {
    const runResult: RunChecksResult = {
      status: "failed",
      totalDurationMs: 5400,
      checks: [
        {
          name: "Unit Tests",
          command: "pnpm test:unit",
          status: "failed",
          exitCode: 1,
          durationMs: 5400,
          required: true,
          outputExcerpt: "Failed assertion:\n```json\n{}\n```",
        },
      ],
    };

    const report = buildReportPayload(meta, runResult);
    const md = renderMarkdownReport(report);

    expect(md).toContain("## pr-proof: Verification failed");
    expect(md).toContain("### Failure details");
    expect(md).toContain("<details open>");
    expect(md).toContain("````text");
    expect(md).toContain("exit code 1");
  });
});
