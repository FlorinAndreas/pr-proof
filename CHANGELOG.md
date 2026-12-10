# Changelog

All notable changes to this project are documented here. The project follows [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-11

First release as a reusable GitHub Action: `uses: FlorinAndreas/pr-proof@v1`.

### Added

- Runs the checks listed in `.pr-proof.yml` (per-check timeout, working directory, env, and optional checks) on each pull request.
- Posts one sticky PR comment with a pass/fail table, durations, and the output tail of failed checks, and writes the same report to the job summary.
- Outputs: `status`, `passed-count`, `failed-count`, `total-duration-ms`, `report-json`, `report-markdown`, `report-id`.
- Optional upload of each report to the pr-proof API (`POST /reports` with `x-api-key`) and a link to the report on the dashboard.
- Serverless API (API Gateway, Lambda, DynamoDB) and React dashboard, deployable with the AWS CDK stack in `infra/`.
- The bundled action (`action/dist/index.cjs`) is committed, and CI fails if it is out of date with the source.

[1.0.0]: https://github.com/FlorinAndreas/pr-proof/releases/tag/v1.0.0
