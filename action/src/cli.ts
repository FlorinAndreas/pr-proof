import { execSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { postReportToApi } from "./apiClient.js";
import { loadConfigFile } from "./config.js";
import { buildReportPayload, renderMarkdownReport } from "./report.js";
import { runChecks } from "./runner.js";

function getArg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index === -1 || index + 1 >= process.argv.length) {
    return undefined;
  }
  return process.argv[index + 1];
}

function readGit(command: string, fallback: string): string {
  try {
    return execSync(command, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || fallback;
  } catch {
    return fallback;
  }
}

async function main(): Promise<void> {
  const repoRoot = resolve(process.cwd(), getArg("--cwd") ?? "..");
  const configPath = resolve(repoRoot, getArg("--config") ?? ".pr-proof.yml");
  const outputPath = getArg("--output");
  const apiUrl = getArg("--api-url") ?? process.env.PR_PROOF_API_URL;
  const apiKey = getArg("--api-key") ?? process.env.PR_PROOF_API_KEY;
  const dashboardUrl = getArg("--dashboard-url") ?? "https://proof.florinandreas.com";

  const owner = getArg("--owner") ?? "florinandreas";
  const repo = getArg("--repo") ?? "pr-proof";
  const prNumber = Number(getArg("--pr") ?? "42");
  const prTitle = getArg("--title") ?? "Verify pull request checks locally";

  const config = await loadConfigFile(configPath);
  const runResult = await runChecks(config, {
    cwd: repoRoot,
    onCheckStart: (check) => {
      process.stderr.write(`[pr-proof] Running "${check.name}": ${check.command}\n`);
    },
    onCheckFinish: (res) => {
      process.stderr.write(`[pr-proof] Finished "${res.name}": ${res.status} (${res.durationMs}ms)\n`);
    },
  });

  const commitSha =
    getArg("--commit") ??
    readGit("git rev-parse HEAD", "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678");
  const branch =
    getArg("--branch") ?? readGit("git rev-parse --abbrev-ref HEAD", "main");
  const report = buildReportPayload(
    {
      owner,
      repo,
      prNumber,
      prTitle,
      commitSha,
      branch,
      actor: "florinandreas",
    },
    runResult,
  );

  let reportId: string | undefined;
  if (apiUrl && apiKey) {
    const stored = await postReportToApi(apiUrl, apiKey, report);
    reportId = stored.reportId;
    process.stderr.write(`[pr-proof] Uploaded report ${reportId} to ${apiUrl}\n`);
  }

  const markdown = renderMarkdownReport(report, { dashboardUrl, reportId });

  if (outputPath) {
    await writeFile(resolve(process.cwd(), outputPath), `${markdown}\n`, "utf8");
    process.stderr.write(`[pr-proof] Wrote markdown report to ${outputPath}\n`);
  } else {
    process.stdout.write(`${markdown}\n`);
  }

  if (report.status === "failed") {
    process.exitCode = 1;
  }
}

void main();
