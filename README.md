# pr-proof

`pr-proof` is an open-source pull request verification bot and reporting dashboard. Coding agents and developers routinely open pull requests before proving that lint, type checks, tests, and builds actually pass. `pr-proof` reads a repo's `.pr-proof.yml` file, runs each configured command on every pull request, posts one clear sticky evidence report as a PR comment, and optionally sends the structured JSON result to a lightweight serverless API so you can track verification history and pass rates over time.

## Architecture

```mermaid
flowchart LR
  PR["GitHub Pull Request"] --> Action["pr-proof GitHub Action<br/>(action/ · esbuild bundle)"]
  Config[".pr-proof.yml"] --> Action
  Action -->|"Sticky PR Comment<br/>(&lt;!-- pr-proof:report --&gt;)"| PR
  Action -->|"POST /reports<br/>(x-api-key)"| APIGW["API Gateway HTTP API"]
  APIGW --> Lambda["Node.js 22 Lambda<br/>(api/ · zod validation)"]
  Lambda --> DDB["DynamoDB<br/>(Single-table, on-demand)"]
  Browser["Reviewer / Maintainer"] --> CF["CloudFront + S3<br/>(dashboard/ · React + Vite)"]
  CF -->|"GET /repos<br/>GET /repos/:o/:r/reports"| APIGW
```

## Dashboard Preview

The dashboard lists tracked repositories with pass-rate sparklines, per-repository PR history with a 14-day trend chart, and a report detail view with expandable command logs and a PR comment preview. It supports light and dark themes and runs out of the box in **Demo Mode** with seeded sample data when no `VITE_API_URL` is set.

![pr-proof dashboard repository overview](docs/screenshots/dashboard-repos-desktop.png)

## Example PR Evidence Comment

Below is an actual evidence report produced by running `pr-proof` against this repository's own `.pr-proof.yml` (see [`docs/example-pr-comment.md`](docs/example-pr-comment.md) for the raw markdown):

![Example pr-proof sticky PR comment](docs/screenshots/example-pr-comment.png)

When a check fails or times out, `pr-proof` includes an expanded `<details>` block containing the exit code and the tail of the sanitized command output so reviewers can diagnose failures without digging through raw CI logs.

## Quick Start (Add `pr-proof` to Any Repository)

### 1. Create `.pr-proof.yml` at the root of your repository

```yaml
version: 1
failFast: false
defaultTimeoutSec: 300

checks:
  - name: Lint
    command: pnpm lint
  - name: Typecheck
    command: pnpm typecheck
  - name: Unit Tests
    command: pnpm test:unit
  - name: Build
    command: pnpm build
    timeoutSec: 180
```

Each check supports:

| Field              | Required | Default                     | Description                                                            |
| :----------------- | :------- | :-------------------------- | :--------------------------------------------------------------------- |
| `name`             | Yes      | —                           | Unique human-readable label shown in the PR table and dashboard.       |
| `command`          | Yes      | —                           | Shell command executed for this check.                                 |
| `required`         | No       | `true`                      | If `false`, failures are reported without failing the PR verification. |
| `timeoutSec`       | No       | `defaultTimeoutSec` (`300`) | Per-check timeout in seconds (1–3600).                                 |
| `workingDirectory` | No       | repo root                   | Relative directory in which to run the command.                        |
| `env`              | No       | `{}`                        | Extra environment variables for the command.                           |

### 2. Add a GitHub Actions workflow

Create `.github/workflows/pr-proof.yml`. The action runs your check commands in the job's workspace, so install your toolchain and dependencies before it (this example uses npm; swap in pnpm, yarn or anything else):

```yaml
name: pr-proof

on:
  pull_request:
    types: [opened, synchronize, reopened]

permissions:
  contents: read
  pull-requests: write

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci

      - name: Run pr-proof checks
        uses: FlorinAndreas/pr-proof@v1
        with:
          github-token: ${{ secrets.GITHUB_TOKEN }}
          # Optional: remove these three lines if you only want the PR comment
          api-url: ${{ vars.PR_PROOF_API_URL }}
          api-key: ${{ secrets.PR_PROOF_API_KEY }}
          dashboard-url: ${{ vars.PR_PROOF_DASHBOARD_URL }}
```

`pull-requests: write` is needed so the action can create and update its sticky comment.

### 3. (Optional) Store reports and link to a dashboard

To keep a history of runs, deploy the API and dashboard (see [AWS Deployment Guide](#aws-deployment-guide-cdk)) and set these on the repository (**Settings → Secrets and variables → Actions**):

| Name                     | Kind     | Value                                                       |
| :----------------------- | :------- | :---------------------------------------------------------- |
| `PR_PROOF_API_KEY`       | Secret   | API key sent as `x-api-key` on `POST /reports`              |
| `PR_PROOF_API_URL`       | Variable | Base URL of the API (the `ApiUrl` stack output)             |
| `PR_PROOF_DASHBOARD_URL` | Variable | Base URL of the dashboard (the `DashboardUrl` stack output) |

With the CLI: `gh secret set PR_PROOF_API_KEY`, `gh variable set PR_PROOF_API_URL --body <url>`, `gh variable set PR_PROOF_DASHBOARD_URL --body <url>`.

If `api-url` is empty, nothing is sent anywhere: the action only posts the PR comment and the job summary.

### Inputs

| Input               | Default               | Description                                                                                |
| :------------------ | :-------------------- | :----------------------------------------------------------------------------------------- |
| `config-path`       | `.pr-proof.yml`       | Path to the config file, relative to the repo root.                                        |
| `github-token`      | `${{ github.token }}` | Token used to create or update the PR comment.                                             |
| `api-url`           | `""`                  | Base URL of a pr-proof API. When set with `api-key`, the report is stored there.           |
| `api-key`           | `""`                  | Sent in the `x-api-key` header. Keep it in a secret.                                       |
| `dashboard-url`     | `""`                  | Adds a link from the PR comment to the stored report.                                      |
| `comment-on-pr`     | `true`                | Post or update the sticky PR comment.                                                      |
| `fail-on-error`     | `true`                | Fail the step when a required check fails or times out.                                    |
| `fail-on-api-error` | `false`               | Fail the step when the API upload fails.                                                   |
| `dry-run`           | `false`               | Run checks and write outputs and the job summary, but skip the comment and the API upload. |

### Outputs

| Output              | Description                                              |
| :------------------ | :------------------------------------------------------- |
| `status`            | `passed` or `failed`.                                    |
| `passed-count`      | Number of checks that passed.                            |
| `failed-count`      | Number of checks that failed or timed out.               |
| `total-duration-ms` | Combined duration of all checks in milliseconds.         |
| `report-json`       | The report as JSON.                                      |
| `report-markdown`   | The rendered markdown report.                            |
| `report-id`         | Report ID returned by the API, when the upload succeeds. |

### Versioning

`@v1` follows the latest `v1.x.y` release. Pin a full tag such as `@v1.0.0` or a commit SHA if you want a fixed version. See [`CHANGELOG.md`](CHANGELOG.md).

## Local Demo Instructions

Prerequisites: Node.js 20+ (22 recommended) and `pnpm` 10+.

```bash
pnpm install
pnpm --filter @pr-proof/shared build
```

### Option A: Dashboard Demo Mode (no backend required)

```bash
pnpm dev:dashboard
```

Open `http://localhost:5173`. Because `VITE_API_URL` is not set, the dashboard starts in Demo Mode (clearly labelled in the header and banner) with realistic seeded verification data across four repositories.

### Option B: Full Local Stack (in-memory API + live dashboard + action CLI)

1. Start the local in-memory API server (no AWS account needed):

```bash
pnpm dev:api
```

By default it listens on `http://localhost:4000`, uses API key `dev-local-key`, and pre-seeds sample reports (set `SEED_DEMO_DATA=false` to start empty).

2. Start the dashboard connected to your local API:

```bash
VITE_API_URL=http://localhost:4000 pnpm dev:dashboard
```

3. Run the `pr-proof` check runner locally and POST a real report to the local API:

```bash
pnpm --filter @pr-proof/action exec tsx src/cli.ts \
  --api-url http://localhost:4000 \
  --api-key dev-local-key \
  --pr 101 \
  --title "Local verification test"
```

Refresh `http://localhost:5173` to see the new report appear immediately.

## AWS Deployment Guide (CDK)

The `infra/` stack provisions:

- **DynamoDB** single table (`PAY_PER_REQUEST` on-demand billing)
- **AWS Lambda** (`nodejs22.x`, ARM64, 256 MB, 14-day CloudWatch log retention)
- **API Gateway HTTP API v2** with throttling (`25 req/s`, burst `50`) and CORS
- **Private S3 bucket + CloudFront** (`PriceClass_100`, Origin Access Control, SPA fallback)
- **Optional custom domain** (ACM DNS-validated certificate + Route 53 `A`/`AAAA` alias records)

At low personal or small-team traffic, this architecture stays within the AWS Free Tier (on-demand DynamoDB, 1M Lambda requests/mo, 1M HTTP API requests/mo for 12 months then ~$1/million, and CloudFront's always-free 1 TB/mo + 10M requests/mo tier).

### Step-by-Step Deployment

1. **Install dependencies and build all workspaces:**

```bash
pnpm install
pnpm build
```

2. **Bootstrap AWS CDK** (once per AWS account/region; use `us-east-1` if configuring a custom CloudFront domain so the ACM certificate is created in `us-east-1`):

```bash
pnpm --filter @pr-proof/infra exec cdk bootstrap aws://<ACCOUNT_ID>/us-east-1
```

3. **Generate a strong API key** (at least 16 characters):

```bash
export PR_PROOF_API_KEY=$(openssl rand -hex 24)
```

4. **Deploy the stack (without custom domain):**

```bash
pnpm --filter @pr-proof/infra exec cdk deploy \
  --parameters ApiKey="$PR_PROOF_API_KEY"
```

**Or deploy with a custom domain** (for example `proof.florinandreas.com` in an existing Route 53 hosted zone):

```bash
pnpm --filter @pr-proof/infra exec cdk deploy \
  --parameters ApiKey="$PR_PROOF_API_KEY" \
  -c domainName=proof.florinandreas.com \
  -c hostedZoneId=<YOUR_ROUTE53_HOSTED_ZONE_ID> \
  -c hostedZoneName=florinandreas.com
```

5. **Rebuild and publish the dashboard pointed at your deployed `ApiUrl`** (copied from the CDK stack output):

```bash
VITE_API_URL=https://<api-id>.execute-api.us-east-1.amazonaws.com \
  pnpm --filter @pr-proof/dashboard build

pnpm --filter @pr-proof/infra exec cdk deploy \
  --parameters ApiKey="$PR_PROOF_API_KEY"
```

(If you used custom domain `-c` flags in step 4, include the same `-c` flags when redeploying.)

6. **Configure GitHub repository secrets & variables** on any repo using `pr-proof`:

- Secret `PR_PROOF_API_KEY`: the value from step 3
- Variable `PR_PROOF_API_URL`: the `ApiUrl` stack output
- Variable `PR_PROOF_DASHBOARD_URL`: the `DashboardUrl` stack output (e.g. `https://proof.florinandreas.com`)

## Project Structure

```text
pr-proof/
├── action.yml              # GitHub Action metadata, inputs, outputs
├── .pr-proof.yml           # Dogfood config verified on PRs to this repo
├── shared/                 # Shared Zod schemas, types, duration & pass-rate helpers
├── action/                 # GitHub Action source, check runner, markdown builder, local CLI
│   └── dist/index.cjs      # Committed esbuild bundle that action.yml runs
├── api/                    # Lambda HTTP API handler, DynamoDB store, local in-memory server
├── dashboard/              # React + TypeScript + Vite + React Query UI & Playwright tests
├── infra/                  # AWS CDK v2 TypeScript stack and assertion tests
├── docs/                   # DESIGN.md, screenshots, example PR comment
└── .github/workflows/      # CI workflow and dogfood pr-proof workflow
```

## Development Commands

```bash
pnpm lint          # ESLint across all workspaces
pnpm typecheck     # TypeScript strict check across all workspaces
pnpm test:unit     # Vitest unit tests (shared, action, api, infra)
pnpm build         # Build shared, bundle action & api with esbuild, build dashboard & infra
                   # Commit action/dist/index.cjs after changing action/ or shared/ (CI checks it)
pnpm test:e2e      # Playwright E2E suite (desktop + mobile) against dashboard demo mode
pnpm cdk:synth     # Synthesize the CloudFormation template
```

For architecture decisions and trade-offs, see [`docs/DESIGN.md`](docs/DESIGN.md).

## License

[MIT](LICENSE) — Copyright (c) 2026 Florin Andreas.
