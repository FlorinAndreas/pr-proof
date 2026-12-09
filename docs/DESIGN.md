# Design & Architecture Decisions

This document summarizes the main technical choices and trade-offs behind `pr-proof`.

## 1. Monorepo Layout and Shared Contracts

`pr-proof` is a TypeScript pnpm workspace split into five packages:

- `shared/`: Canonical Zod schemas (`ReportPayloadSchema`, `StoredReportSchema`, `RepoSummarySchema`) and pure calculation helpers (`formatDuration`, `computePassRate`, `summarizeRepoReports`).
- `action/`: GitHub Action runtime, `.pr-proof.yml` parser, check executor, markdown report builder, sticky PR comment helper, and API client.
- `api/`: AWS Lambda HTTP API handler, DynamoDB repository, and a zero-AWS in-memory dev server.
- `dashboard/`: React + TypeScript + Vite SPA using TanStack React Query.
- `infra/`: AWS CDK v2 stack.

**Why a shared schema package?** The GitHub Action produces JSON payloads, the Lambda API validates and stores them, and the React dashboard parses responses from the API (or computes identical summaries in Demo Mode). Sharing one Zod schema prevents silent contract drift across boundaries.

## 2. GitHub Action Design

### Bundling with `esbuild`

GitHub JavaScript Actions run directly on Node.js without installing `node_modules` at runtime. `action/` bundles `src/index.ts` into a single CommonJS artifact (`action/dist/index.js`) with `esbuild` in under 50 ms. The root `action.yml` points to `action/dist/index.js` so both external consumers (`uses: florinandreas/pr-proof@v1`) and this repository's own dogfood workflow (`uses: ./`) work identically.

### Sticky PR Comment Strategy

Posting a new comment on every push creates notification noise on active PRs. `pr-proof` prepends an HTML comment marker (`<!-- pr-proof:report -->`) to every report. On each run, it paginates through existing issue comments looking for that marker and updates the comment in place if found, or creates a new one if absent.

### Sequential Check Execution and Output Handling

Checks run sequentially in the order declared in `.pr-proof.yml`:

- **Predictable resource usage:** Running lint, typecheck, unit tests, and build concurrently on a 2-vCPU GitHub-hosted runner frequently causes OOM kills or distorted timings. Sequential execution keeps durations comparable across runs.
- **Optional `failFast`:** Disabled by default so reviewers see all failures in one pass (for example both a lint error and a broken test), but configurable when teams prefer fast feedback.
- **Required vs optional checks:** Marking a check `required: false` records its result and logs in the evidence table without failing the PR.
- **Sanitized excerpts:** Command output is stripped of ANSI escape codes and truncated from the top (keeping tail lines where test and compiler errors appear). Markdown code fences dynamically expand past any backticks present in command output so logs cannot break comment formatting.

### Non-Fatal API Telemetry

If `api-url` is configured and the API is temporarily unreachable, `pr-proof` logs a warning and still posts the PR comment (`fail-on-api-error` defaults to `false`). A reporting backend outage should not block a passing pull request.

## 3. Serverless API and Single-Table DynamoDB Design

### Framework-Free HTTP Router

`api/src/router.ts` implements a small, typed request/response router with no Express or framework overhead. Two thin adapters wrap it:

1. `api/src/lambda.ts` adapts API Gateway HTTP API v2 events (`APIGatewayProxyEventV2`).
2. `api/src/server.ts` adapts Node's built-in `http.createServer` with `MemoryReportStore` for local development.

**Trade-off:** Adding middleware like complex sessions or file uploads would eventually justify a framework such as Hono or Fastify. For five JSON routes, a dependency-free router keeps Lambda cold starts fast, tests trivial (no HTTP socket needed), and the bundle small.

### Single-Table DynamoDB Schema

| Entity | Partition Key (`PK`) | Sort Key (`SK`) | Purpose |
| :--- | :--- | :--- | :--- |
| Repo registry item | `REPOS` | `REPO#<owner>#<repo>` | Lists all tracked repos via one `Query` (no table `Scan`). |
| Verification report | `REPO#<owner>#<repo>` | `REPORT#<isoCreatedAt>#<reportId>` | Chronologically ordered history per repo (`ScanIndexForward: false`). |

**Trade-offs:**

- **Pros:** Zero global secondary indexes (no extra storage/write multiplier), zero full-table scans, single `PAY_PER_REQUEST` table stays well within the AWS Free Tier.
- **Cons:** `GET /repos` runs one `Query` on `PK = "REPOS"` followed by one bounded `Query` per repository to compute pass-rate trends. At personal or small-organization scale (5–50 repos), parallel queries finish in ~50–100 ms. At hundreds of repos, pre-aggregated daily rollups or a GSI on `reportId` would be the next step.

### API Key Authentication

Write requests (`POST /reports`) require an API key supplied via `x-api-key` (or `Authorization: Bearer`) verified using SHA-256 digests and `crypto.timingSafeEqual` to avoid timing side channels. Read endpoints (`GET /repos`, `GET /repos/{owner}/{repo}/reports`) are public so the static dashboard can be shared on a portfolio without a login wall.

In AWS CDK, the API key is supplied via a `NoEcho` CloudFormation parameter rather than AWS Secrets Manager. Secrets Manager charges $0.40/secret/month even at zero traffic; using a `NoEcho` parameter (or SSM Parameter Store Standard, which is also free) keeps idle cost at $0. For multi-tenant production use, rotating per-repo keys stored in DynamoDB (hashed) or Secrets Manager would be preferred.

## 4. Dashboard Architecture

- **React + TypeScript + Vite + TanStack React Query:** React Query handles caching, loading/error states, and stale-while-revalidate cleanly across the three routes (`/`, `/repos/:owner/:repo`, `/repos/:owner/:repo/reports/:reportId`).
- **First-class Demo Mode:** When `VITE_API_URL` is unset (or `VITE_DEMO_MODE=true`), the API client serves deterministic seeded reports from `dashboard/src/data/demoData.ts` and displays an explicit banner and badge so visitors always know they are viewing sample data.
- **Hand-crafted SVG charts:** Sparklines and the 14-day pass-rate/volume chart are lightweight, accessible SVG components (`role="img"`, descriptive `aria-label`, keyboard/mouse hover readouts) rather than pulling in a 150 KB+ charting library.

## 5. Security Considerations for Untrusted Pull Requests

- In GitHub Actions, workflows triggered by `pull_request` from public forks do not receive repository secrets (`PR_PROOF_API_KEY`) and receive a read-only `GITHUB_TOKEN`. The action degrades gracefully: checks still run, results are written to the job step summary, and missing API credentials log a warning instead of crashing.
- Never run untrusted fork code under `pull_request_target` with secrets exposed to the check commands, because `.pr-proof.yml` executes arbitrary shell commands from the repository.
- API Gateway HTTP API enforces stage-level throttling (`25 req/s`, burst `50`) and the API enforces request body size limits and strict Zod validation on all inputs.
