import * as core from "@actions/core";
import * as github from "@actions/github";
import { countChecks, formatDuration } from "@pr-proof/shared";
import { postReportToApi } from "./apiClient.js";
import { loadConfigFile } from "./config.js";
import { upsertStickyComment } from "./github.js";
import { buildReportPayload, renderMarkdownReport } from "./report.js";
import { runChecks } from "./runner.js";

function parseBooleanInput(name: string, defaultValue: boolean): boolean {
  const raw = core.getInput(name).trim().toLowerCase();
  if (!raw) {
    return defaultValue;
  }
  return raw === "true" || raw === "1" || raw === "yes";
}

function resolvePullRequestMetadata(): {
  owner: string;
  repo: string;
  prNumber: number;
  prTitle?: string;
  prUrl?: string;
  commitSha: string;
  branch: string;
  actor: string;
  isPullRequest: boolean;
} {
  const { context } = github;
  const pr = context.payload.pull_request as
    | {
        number?: number;
        title?: string;
        html_url?: string;
        head?: { sha?: string; ref?: string };
      }
    | undefined;

  const isPullRequest = Boolean(pr?.number);
  const prNumber = pr?.number ?? 1;
  const commitSha = pr?.head?.sha ?? context.sha ?? "0000000";
  const branch =
    pr?.head?.ref ??
    context.ref.replace(/^refs\/heads\//, "") ??
    "main";

  return {
    owner: context.repo.owner || "unknown",
    repo: context.repo.repo || "unknown",
    prNumber,
    prTitle: pr?.title,
    prUrl: pr?.html_url,
    commitSha,
    branch,
    actor: context.actor || "github-actions",
    isPullRequest,
  };
}

export async function run(): Promise<void> {
  try {
    const configPath = core.getInput("config-path") || ".pr-proof.yml";
    const githubToken = core.getInput("github-token");
    const apiUrl = core.getInput("api-url").trim();
    const apiKey = core.getInput("api-key").trim();
    const dashboardUrl = core.getInput("dashboard-url").trim();
    const commentOnPr = parseBooleanInput("comment-on-pr", true);
    const failOnError = parseBooleanInput("fail-on-error", true);
    const failOnApiError = parseBooleanInput("fail-on-api-error", false);
    const dryRun = parseBooleanInput("dry-run", false);

    if (apiKey) {
      core.setSecret(apiKey);
    }

    core.info(`Loading pr-proof configuration from ${configPath}`);
    const config = await loadConfigFile(configPath);
    core.info(`Running ${config.checks.length} configured verification check(s)...`);

    const runResult = await runChecks(config, {
      onCheckStart: (check) => {
        core.startGroup(`Check: ${check.name} (${check.command})`);
      },
      onCheckFinish: (result) => {
        if (result.outputExcerpt) {
          core.info(result.outputExcerpt);
        }
        core.info(
          `Result: ${result.status.toUpperCase()} (${formatDuration(result.durationMs)})`,
        );
        core.endGroup();
      },
    });

    const meta = resolvePullRequestMetadata();
    const report = buildReportPayload(meta, runResult);

    let reportId: string | undefined;
    if (apiUrl && !dryRun) {
      if (!apiKey) {
        const msg = "api-url was provided without api-key; skipping API upload.";
        if (failOnApiError) {
          throw new Error(msg);
        }
        core.warning(msg);
      } else {
        try {
          const stored = await postReportToApi(apiUrl, apiKey, report);
          reportId = stored.reportId;
          core.info(`Uploaded report ${stored.reportId} to ${apiUrl}`);
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          if (failOnApiError) {
            throw err;
          }
          core.warning(`Failed to send report to API (continuing): ${reason}`);
        }
      }
    }

    const markdown = renderMarkdownReport(report, {
      dashboardUrl: dashboardUrl || undefined,
      reportId,
    });

    const counts = countChecks(report.checks);
    core.setOutput("status", report.status);
    core.setOutput("passed-count", String(counts.passed));
    core.setOutput("failed-count", String(counts.failed + counts.timedOut));
    core.setOutput("total-duration-ms", String(report.totalDurationMs));
    core.setOutput("report-json", JSON.stringify(report));
    core.setOutput("report-markdown", markdown);
    if (reportId) {
      core.setOutput("report-id", reportId);
    }

    await core.summary.addRaw(markdown, true).write();

    if (commentOnPr && !dryRun) {
      if (!meta.isPullRequest) {
        core.info("Event is not a pull request; skipping PR comment.");
      } else if (!githubToken) {
        core.warning("github-token is empty; skipping PR comment.");
      } else {
        const octokit = github.getOctokit(githubToken);
        const commentResult = await upsertStickyComment(octokit.rest.issues, {
          owner: meta.owner,
          repo: meta.repo,
          issueNumber: meta.prNumber,
          body: markdown,
        });
        core.info(
          `${commentResult.action === "created" ? "Created" : "Updated"} PR comment #${commentResult.commentId}${commentResult.commentUrl ? ` (${commentResult.commentUrl})` : ""}`,
        );
      }
    }

    if (report.status === "failed" && failOnError) {
      core.setFailed(report.summary);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    core.setFailed(`pr-proof failed: ${message}`);
  }
}

if (process.env.VITEST !== "true") {
  void run();
}
