import {
  summarizeRepoReports,
  type CheckResult,
  type RepoReportsResponse,
  type RepoSummary,
  type StoredReport,
} from "@pr-proof/shared";

function isoHoursAgo(hoursAgo: number): string {
  const ms = Date.now() - hoursAgo * 3_600_000;
  return new Date(ms).toISOString();
}

interface ReportSeedSpec {
  reportId: string;
  owner: string;
  repo: string;
  prNumber: number;
  prTitle: string;
  commitSha: string;
  branch: string;
  actor: string;
  hoursAgo: number;
  checks: CheckResult[];
  summary: string;
}

function toStoredReport(spec: ReportSeedSpec): StoredReport {
  const failed = spec.checks.some(
    (c) => c.required && (c.status === "failed" || c.status === "timed_out"),
  );
  const totalDurationMs = spec.checks.reduce((acc, c) => acc + c.durationMs, 0);

  return {
    reportId: spec.reportId,
    owner: spec.owner,
    repo: spec.repo,
    prNumber: spec.prNumber,
    prTitle: spec.prTitle,
    prUrl: `https://github.com/${spec.owner}/${spec.repo}/pull/${spec.prNumber}`,
    commitSha: spec.commitSha,
    branch: spec.branch,
    actor: spec.actor,
    status: failed ? "failed" : "passed",
    summary: spec.summary,
    totalDurationMs,
    checks: spec.checks,
    createdAt: isoHoursAgo(spec.hoursAgo),
  };
}

function makeStandardChecks(
  variant: "all-pass" | "unit-fail" | "lint-fail" | "timeout" | "optional-fail",
  baseDurations: [number, number, number, number] = [2600, 4100, 8900, 4600],
): CheckResult[] {
  const [dLint, dType, dUnit, dBuild] = baseDurations;
  if (variant === "all-pass") {
    return [
      {
        name: "Lint",
        command: "pnpm lint",
        status: "passed",
        exitCode: 0,
        durationMs: dLint,
        required: true,
        outputExcerpt: "eslint: 0 errors, 0 warnings across 52 files.",
      },
      {
        name: "Typecheck",
        command: "pnpm typecheck",
        status: "passed",
        exitCode: 0,
        durationMs: dType,
        required: true,
        outputExcerpt: "tsc --noEmit passed across all workspace packages.",
      },
      {
        name: "Unit Tests",
        command: "pnpm test:unit",
        status: "passed",
        exitCode: 0,
        durationMs: dUnit,
        required: true,
        outputExcerpt:
          "Test Files  7 passed (7)\n     Tests  62 passed (62)\n  Duration  8.84s",
      },
      {
        name: "Build",
        command: "pnpm build",
        status: "passed",
        exitCode: 0,
        durationMs: dBuild,
        required: true,
        outputExcerpt:
          "Built @pr-proof/shared, @pr-proof/action, @pr-proof/api, @pr-proof/dashboard, @pr-proof/infra.",
      },
    ];
  }

  if (variant === "optional-fail") {
    return [
      {
        name: "Lint",
        command: "pnpm lint",
        status: "passed",
        exitCode: 0,
        durationMs: dLint,
        required: true,
        outputExcerpt: "eslint: 0 errors, 0 warnings.",
      },
      {
        name: "Typecheck",
        command: "pnpm typecheck",
        status: "passed",
        exitCode: 0,
        durationMs: dType,
        required: true,
      },
      {
        name: "Unit Tests",
        command: "pnpm test:unit",
        status: "passed",
        exitCode: 0,
        durationMs: dUnit,
        required: true,
        outputExcerpt: "Test Files  7 passed (7)\n     Tests  62 passed (62)",
      },
      {
        name: "Bundle Size Budget",
        command: "pnpm check:size",
        status: "failed",
        exitCode: 1,
        durationMs: 1400,
        required: false,
        outputExcerpt:
          "Warning: dashboard main chunk is 254.2 kB gzipped (soft budget: 250 kB).",
      },
    ];
  }

  if (variant === "lint-fail") {
    return [
      {
        name: "Lint",
        command: "pnpm lint",
        status: "failed",
        exitCode: 1,
        durationMs: dLint,
        required: true,
        outputExcerpt:
          "src/cache/headers.ts\n  42:9  error  'maxAge' is assigned a value but never used  @typescript-eslint/no-unused-vars\n\n✖ 1 problem (1 error, 0 warnings)",
      },
      {
        name: "Typecheck",
        command: "pnpm typecheck",
        status: "passed",
        exitCode: 0,
        durationMs: dType,
        required: true,
      },
      {
        name: "Unit Tests",
        command: "pnpm test:unit",
        status: "passed",
        exitCode: 0,
        durationMs: dUnit,
        required: true,
      },
      {
        name: "Build",
        command: "pnpm build",
        status: "passed",
        exitCode: 0,
        durationMs: dBuild,
        required: true,
      },
    ];
  }

  if (variant === "timeout") {
    return [
      {
        name: "Lint",
        command: "pnpm lint",
        status: "passed",
        exitCode: 0,
        durationMs: dLint,
        required: true,
      },
      {
        name: "Typecheck",
        command: "pnpm typecheck",
        status: "passed",
        exitCode: 0,
        durationMs: dType,
        required: true,
      },
      {
        name: "Sandbox Integration",
        command: "pnpm test:integration",
        status: "timed_out",
        exitCode: 124,
        durationMs: 30000,
        required: true,
        outputExcerpt:
          "Starting isolated worker container...\nWaiting for /healthz on 127.0.0.1:8192...\nCommand exceeded timeout of 30s and was terminated with SIGTERM.",
      },
      {
        name: "E2E Smoke",
        command: "pnpm test:e2e",
        status: "skipped",
        exitCode: null,
        durationMs: 0,
        required: true,
      },
    ];
  }

  return [
    {
      name: "Lint",
      command: "pnpm lint",
      status: "passed",
      exitCode: 0,
      durationMs: dLint,
      required: true,
    },
    {
      name: "Typecheck",
      command: "pnpm typecheck",
      status: "passed",
      exitCode: 0,
      durationMs: dType,
      required: true,
    },
    {
      name: "Unit Tests",
      command: "pnpm test:unit",
      status: "failed",
      exitCode: 1,
      durationMs: dUnit,
      required: true,
      outputExcerpt: [
        "FAIL  src/parser/sqlValidator.test.ts > validateSelect > rejects stacked statements",
        "AssertionError: expected { valid: true } to deeply equal { valid: false, reason: 'MULTI_STATEMENT' }",
        "",
        "- Expected",
        "+ Received",
        "  {",
        '-   "reason": "MULTI_STATEMENT",',
        '-   "valid": false,',
        '+   "valid": true,',
        "  }",
        "  at src/parser/sqlValidator.test.ts:94:28",
      ].join("\n"),
    },
    {
      name: "Build",
      command: "pnpm build",
      status: "passed",
      exitCode: 0,
      durationMs: dBuild,
      required: true,
    },
  ];
}

const DEMO_SPECS: ReportSeedSpec[] = [
  // florinandreas/pr-proof (10 runs, 9 passed -> 90%)
  {
    reportId: "rpt_prp_0148",
    owner: "florinandreas",
    repo: "pr-proof",
    prNumber: 148,
    prTitle: "Add Playwright mobile viewport checks and dark theme toggle",
    commitSha: "a4e8c92f1b0d73e6592c41a0d8f7e3b6c5a1d902",
    branch: "feat/dashboard-e2e",
    actor: "florinandreas",
    hoursAgo: 1,
    checks: [
      ...makeStandardChecks("all-pass", [2400, 3900, 8200, 4400]),
      {
        name: "E2E Tests",
        command: "pnpm test:e2e",
        status: "passed",
        exitCode: 0,
        durationMs: 11200,
        required: true,
        outputExcerpt: "Running 8 tests using 2 workers\n  8 passed (11.1s)",
      },
    ],
    summary: "All 5 checks passed in 30.1s (slowest: E2E Tests at 11.2s).",
  },
  {
    reportId: "rpt_prp_0147",
    owner: "florinandreas",
    repo: "pr-proof",
    prNumber: 147,
    prTitle: "Use constant-time SHA-256 digest comparison for API key auth",
    commitSha: "9f4c2a1b8e3d7061a24e91f5c3082d4a7e1b6c09",
    branch: "sec/timing-safe-auth",
    actor: "florinandreas",
    hoursAgo: 14,
    checks: makeStandardChecks("all-pass", [2500, 4000, 8400, 4200]),
    summary: "All 4 checks passed in 19.1s (slowest: Unit Tests at 8.4s).",
  },
  {
    reportId: "rpt_prp_0146",
    owner: "florinandreas",
    repo: "pr-proof",
    prNumber: 146,
    prTitle: "Support optional non-blocking checks in .pr-proof.yml",
    commitSha: "4b7d12e8f9a0c35216e8b9d0f2451a78c6e2f901",
    branch: "feat/optional-checks",
    actor: "claude-code-bot",
    hoursAgo: 30,
    checks: makeStandardChecks("optional-fail", [2300, 3800, 8100, 4100]),
    summary:
      "All 3 required checks passed in 15.6s; 1 optional check failed (Bundle Size Budget).",
  },
  {
    reportId: "rpt_prp_0145",
    owner: "florinandreas",
    repo: "pr-proof",
    prNumber: 145,
    prTitle: "Truncate long check output excerpts while keeping tail errors",
    commitSha: "7c2e90b3a1d4f68520e9b7c4a3d1f8e2b6a9c014",
    branch: "fix/output-truncation",
    actor: "codex-agent",
    hoursAgo: 56,
    checks: makeStandardChecks("unit-fail", [2400, 4100, 7600, 4300]),
    summary: "Verification failed: 1 of 4 required checks failed (Unit Tests) in 18.4s.",
  },
  {
    reportId: "rpt_prp_0144",
    owner: "florinandreas",
    repo: "pr-proof",
    prNumber: 144,
    prTitle: "Strip ANSI escape sequences before rendering markdown table",
    commitSha: "2d8f4a7c9e1b3056a8d2f4e9c7b1a5d3e8f0c246",
    branch: "fix/strip-ansi",
    actor: "florinandreas",
    hoursAgo: 84,
    checks: makeStandardChecks("all-pass", [2200, 3900, 7900, 4100]),
    summary: "All 4 checks passed in 18.1s (slowest: Unit Tests at 7.9s).",
  },
  {
    reportId: "rpt_prp_0143",
    owner: "florinandreas",
    repo: "pr-proof",
    prNumber: 143,
    prTitle: "Add CDK custom domain and Route 53 alias record support",
    commitSha: "5e1a8c4f2b9d7036e4a1c8f5b2d9e7a3c6f0b182",
    branch: "infra/custom-domain",
    actor: "florinandreas",
    hoursAgo: 120,
    checks: makeStandardChecks("all-pass", [2600, 4300, 8600, 4700]),
    summary: "All 4 checks passed in 20.2s (slowest: Unit Tests at 8.6s).",
  },
  {
    reportId: "rpt_prp_0142",
    owner: "florinandreas",
    repo: "pr-proof",
    prNumber: 142,
    prTitle: "Paginate GitHub issue comments when locating sticky marker",
    commitSha: "8a3c6f1d4e9b2075c8a3f6d1e4b9a2c7f5d0e384",
    branch: "fix/sticky-pagination",
    actor: "florinandreas",
    hoursAgo: 168,
    checks: makeStandardChecks("all-pass", [2300, 3700, 7700, 4000]),
    summary: "All 4 checks passed in 17.7s (slowest: Unit Tests at 7.7s).",
  },
  {
    reportId: "rpt_prp_0141",
    owner: "florinandreas",
    repo: "pr-proof",
    prNumber: 141,
    prTitle: "Add local in-memory API dev server with seeded fixtures",
    commitSha: "1f9b4d7e2a6c8035f1b9d4e7a2c6f8b3d0e5a971",
    branch: "feat/local-dev-api",
    actor: "florinandreas",
    hoursAgo: 218,
    checks: makeStandardChecks("all-pass", [2400, 3900, 8000, 4200]),
    summary: "All 4 checks passed in 18.5s (slowest: Unit Tests at 8.0s).",
  },

  // florinandreas/query-forge (7 runs, 7 passed -> 100%)
  {
    reportId: "rpt_qf_0214",
    owner: "florinandreas",
    repo: "query-forge",
    prNumber: 214,
    prTitle: "Support parameterized CTE bindings for PostgreSQL dialect",
    commitSha: "c7d4a2e9f1b83056c7d4a2e9f1b83056c7d4a2e9",
    branch: "feat/pg-cte-params",
    actor: "florinandreas",
    hoursAgo: 5,
    checks: makeStandardChecks("all-pass", [1800, 2900, 5400, 2700]),
    summary: "All 4 checks passed in 12.8s (slowest: Unit Tests at 5.4s).",
  },
  {
    reportId: "rpt_qf_0213",
    owner: "florinandreas",
    repo: "query-forge",
    prNumber: 213,
    prTitle: "Reject unescaped identifier quotes in ORDER BY clauses",
    commitSha: "3a6e9c2f5b8d1047a3e6c9f2b5d8a1c4f7e0b293",
    branch: "sec/order-by-escaping",
    actor: "claude-code-bot",
    hoursAgo: 38,
    checks: makeStandardChecks("all-pass", [1750, 2800, 5100, 2600]),
    summary: "All 4 checks passed in 12.3s (slowest: Unit Tests at 5.1s).",
  },
  {
    reportId: "rpt_qf_0212",
    owner: "florinandreas",
    repo: "query-forge",
    prNumber: 212,
    prTitle: "Benchmark AST serialization against v1 baseline",
    commitSha: "6b9f2d5a8c1e4073b6f9d2a5c8e1b4f7a0d3c685",
    branch: "perf/ast-serializer",
    actor: "florinandreas",
    hoursAgo: 96,
    checks: makeStandardChecks("all-pass", [1900, 3100, 5800, 2900]),
    summary: "All 4 checks passed in 13.7s (slowest: Unit Tests at 5.8s).",
  },
  {
    reportId: "rpt_qf_0211",
    owner: "florinandreas",
    repo: "query-forge",
    prNumber: 211,
    prTitle: "Upgrade Vitest to 3.x and drop Node 18 matrix target",
    commitSha: "9e2c5f8b1d4a7036e9c2f5b8d1a4e7c0f3b6d982",
    branch: "chore/node20-vitest3",
    actor: "dependabot[bot]",
    hoursAgo: 150,
    checks: makeStandardChecks("all-pass", [1850, 2950, 5200, 2800]),
    summary: "All 4 checks passed in 12.8s (slowest: Unit Tests at 5.2s).",
  },
  {
    reportId: "rpt_qf_0210",
    owner: "florinandreas",
    repo: "query-forge",
    prNumber: 210,
    prTitle: "Add strict TypeScript return inference for JOIN projections",
    commitSha: "4f7a0d3c6e9b2058f4a7d0c3e6b9f2a5d8c1e470",
    branch: "feat/join-inference",
    actor: "florinandreas",
    hoursAgo: 210,
    checks: makeStandardChecks("all-pass", [1950, 3400, 5600, 2750]),
    summary: "All 4 checks passed in 13.7s (slowest: Unit Tests at 5.6s).",
  },

  // florinandreas/edge-cache-kit (7 runs, 5 passed -> 71.4%)
  {
    reportId: "rpt_eck_0094",
    owner: "florinandreas",
    repo: "edge-cache-kit",
    prNumber: 94,
    prTitle: "Parse quoted stale-while-revalidate directives per RFC 9111",
    commitSha: "e3c190a4d7b25f810c6e4b2a9d3f7c8e1a2b3c4d",
    branch: "fix/swr-header-parser",
    actor: "florinandreas",
    hoursAgo: 4,
    checks: makeStandardChecks("all-pass", [2100, 3200, 6400, 3100]),
    summary: "All 4 checks passed in 14.8s (slowest: Unit Tests at 6.4s).",
  },
  {
    reportId: "rpt_eck_0093",
    owner: "florinandreas",
    repo: "edge-cache-kit",
    prNumber: 93,
    prTitle: "Add Vary header normalization for Accept-Encoding negotiation",
    commitSha: "b1d4f7a0c3e69825b1d4f7a0c3e69825b1d4f7a0",
    branch: "feat/vary-normalization",
    actor: "codex-agent",
    hoursAgo: 26,
    checks: makeStandardChecks("lint-fail", [2200, 3100, 6200, 3000]),
    summary: "Verification failed: 1 of 4 required checks failed (Lint) in 14.5s.",
  },
  {
    reportId: "rpt_eck_0092",
    owner: "florinandreas",
    repo: "edge-cache-kit",
    prNumber: 92,
    prTitle: "Emit cache-status debug header when tracing mode is enabled",
    commitSha: "d8f2a5c9e1b47036d8f2a5c9e1b47036d8f2a5c9",
    branch: "feat/cache-status-header",
    actor: "florinandreas",
    hoursAgo: 62,
    checks: makeStandardChecks("all-pass", [2050, 3150, 6300, 3050]),
    summary: "All 4 checks passed in 14.6s (slowest: Unit Tests at 6.3s).",
  },
  {
    reportId: "rpt_eck_0091",
    owner: "florinandreas",
    repo: "edge-cache-kit",
    prNumber: 91,
    prTitle: "Coalesce concurrent origin revalidation requests by cache key",
    commitSha: "a2c5e8b1d4f79036a2c5e8b1d4f79036a2c5e8b1",
    branch: "feat/request-coalescing",
    actor: "claude-code-bot",
    hoursAgo: 108,
    checks: makeStandardChecks("unit-fail", [2150, 3300, 6800, 3100]),
    summary: "Verification failed: 1 of 4 required checks failed (Unit Tests) in 15.4s.",
  },
  {
    reportId: "rpt_eck_0090",
    owner: "florinandreas",
    repo: "edge-cache-kit",
    prNumber: 90,
    prTitle: "Handle zero-byte 204 responses without caching empty stream",
    commitSha: "f4a7d0c3e6b91258f4a7d0c3e6b91258f4a7d0c3",
    branch: "fix/204-empty-stream",
    actor: "florinandreas",
    hoursAgo: 145,
    checks: makeStandardChecks("all-pass", [2000, 3050, 6100, 2950]),
    summary: "All 4 checks passed in 14.1s (slowest: Unit Tests at 6.1s).",
  },
  {
    reportId: "rpt_eck_0089",
    owner: "florinandreas",
    repo: "edge-cache-kit",
    prNumber: 89,
    prTitle: "Add Cloudflare Workers adapter tests for Cache API",
    commitSha: "8c1e4a7d0b3f69258c1e4a7d0b3f69258c1e4a7d",
    branch: "test/workers-adapter",
    actor: "florinandreas",
    hoursAgo: 196,
    checks: makeStandardChecks("all-pass", [2100, 3250, 6500, 3150]),
    summary: "All 4 checks passed in 15.0s (slowest: Unit Tests at 6.5s).",
  },
  {
    reportId: "rpt_eck_0088",
    owner: "florinandreas",
    repo: "edge-cache-kit",
    prNumber: 88,
    prTitle: "Expose surrogate-key purge helper with batching",
    commitSha: "5b8d1f4a7c0e39625b8d1f4a7c0e39625b8d1f4a",
    branch: "feat/surrogate-purge",
    actor: "florinandreas",
    hoursAgo: 242,
    checks: makeStandardChecks("all-pass", [2050, 3100, 6250, 3000]),
    summary: "All 4 checks passed in 14.4s (slowest: Unit Tests at 6.3s).",
  },

  // florinandreas/agent-sandbox (6 runs, 3 passed -> 50% - needs attention)
  {
    reportId: "rpt_sbx_0058",
    owner: "florinandreas",
    repo: "agent-sandbox",
    prNumber: 58,
    prTitle: "Enforce seccomp profile on tool execution containers",
    commitSha: "71d8f4b2c9a6e03158f2b4d9c1a7e5f3b8d2c4a6",
    branch: "sec/seccomp-profile",
    actor: "codex-agent",
    hoursAgo: 2,
    checks: makeStandardChecks("timeout", [1900, 3100, 7300, 3800]),
    summary:
      "Verification failed: 1 of 4 required checks failed (Sandbox Integration) in 35.0s (1 skipped due to fail-fast).",
  },
  {
    reportId: "rpt_sbx_0057",
    owner: "florinandreas",
    repo: "agent-sandbox",
    prNumber: 57,
    prTitle: "Cap stdout buffer at 512 KB per tool invocation",
    commitSha: "0a3c6e9b2d5f81470a3c6e9b2d5f81470a3c6e9b",
    branch: "fix/stdout-buffer-cap",
    actor: "florinandreas",
    hoursAgo: 32,
    checks: makeStandardChecks("all-pass", [1850, 3000, 9400, 3700]),
    summary: "All 4 checks passed in 18.0s (slowest: Unit Tests at 9.4s).",
  },
  {
    reportId: "rpt_sbx_0056",
    owner: "florinandreas",
    repo: "agent-sandbox",
    prNumber: 56,
    prTitle: "Add JSON Schema validator for tool call arguments",
    commitSha: "2e5b8d1f4a7c03692e5b8d1f4a7c03692e5b8d1f",
    branch: "feat/tool-arg-validation",
    actor: "claude-code-bot",
    hoursAgo: 74,
    checks: makeStandardChecks("unit-fail", [1950, 3200, 8900, 3600]),
    summary: "Verification failed: 1 of 4 required checks failed (Unit Tests) in 17.7s.",
  },
  {
    reportId: "rpt_sbx_0055",
    owner: "florinandreas",
    repo: "agent-sandbox",
    prNumber: 55,
    prTitle: "Stream structured NDJSON execution events to parent runner",
    commitSha: "4c7f0a3d6b9e25814c7f0a3d6b9e25814c7f0a3d",
    branch: "feat/ndjson-events",
    actor: "florinandreas",
    hoursAgo: 132,
    checks: makeStandardChecks("all-pass", [1800, 2950, 9100, 3500]),
    summary: "All 4 checks passed in 17.4s (slowest: Unit Tests at 9.1s).",
  },
  {
    reportId: "rpt_sbx_0054",
    owner: "florinandreas",
    repo: "agent-sandbox",
    prNumber: 54,
    prTitle: "Block outbound metadata IP 169.254.169.254 in sandbox egress",
    commitSha: "6e9b2d5f8a1c47036e9b2d5f8a1c47036e9b2d5f",
    branch: "sec/block-imds",
    actor: "codex-agent",
    hoursAgo: 184,
    checks: makeStandardChecks("timeout", [1900, 3050, 7800, 3600]),
    summary:
      "Verification failed: 1 of 4 required checks failed (Sandbox Integration) in 35.0s (1 skipped due to fail-fast).",
  },
  {
    reportId: "rpt_sbx_0053",
    owner: "florinandreas",
    repo: "agent-sandbox",
    prNumber: 53,
    prTitle: "Add workspace mount readonly flag for inspection tasks",
    commitSha: "8a1c4e7b0d3f69258a1c4e7b0d3f69258a1c4e7b",
    branch: "feat/readonly-mount",
    actor: "florinandreas",
    hoursAgo: 235,
    checks: makeStandardChecks("all-pass", [1850, 3000, 8700, 3550]),
    summary: "All 4 checks passed in 17.1s (slowest: Unit Tests at 8.7s).",
  },
];

let cachedDemoReports: StoredReport[] | null = null;

function getDemoReports(): StoredReport[] {
  if (!cachedDemoReports) {
    cachedDemoReports = DEMO_SPECS.map(toStoredReport);
  }
  return cachedDemoReports;
}

export function getDemoRepos(): RepoSummary[] {
  const grouped = new Map<string, StoredReport[]>();
  for (const report of getDemoReports()) {
    const key = `${report.owner}/${report.repo}`;
    const list = grouped.get(key) ?? [];
    list.push(report);
    grouped.set(key, list);
  }

  const summaries: RepoSummary[] = [];
  for (const reports of grouped.values()) {
    const first = reports[0];
    if (!first) {
      continue;
    }
    const summary = summarizeRepoReports(first.owner, first.repo, reports);
    if (summary) {
      summaries.push(summary);
    }
  }

  return summaries.sort((a, b) =>
    b.latestReport.createdAt.localeCompare(a.latestReport.createdAt),
  );
}

export function getDemoRepoReports(
  owner: string,
  repo: string,
): RepoReportsResponse {
  const reports = getDemoReports()
    .filter((r) => r.owner === owner && r.repo === repo)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    owner,
    repo,
    summary: summarizeRepoReports(owner, repo, reports),
    reports,
  };
}

export function getDemoReportDetail(
  owner: string,
  repo: string,
  reportId: string,
): StoredReport | null {
  return (
    getDemoReports().find(
      (r) => r.owner === owner && r.repo === repo && r.reportId === reportId,
    ) ?? null
  );
}
