import { spawn } from "node:child_process";
import { resolve } from "node:path";
import type { CheckResult, VerificationStatus } from "@pr-proof/shared";
import type { CheckConfig, PrProofConfig } from "./config.js";

// eslint-disable-next-line no-control-regex
const ANSI_PATTERN = /\u001B\[[0-9;?]*[ -/]*[@-~]/g;

export function stripAnsi(input: string): string {
  return input.replace(ANSI_PATTERN, "");
}

export function truncateOutput(
  input: string,
  maxChars = 4000,
  maxLines = 80,
): string | undefined {
  const cleaned = stripAnsi(input).replace(/\r\n/g, "\n").trim();
  if (!cleaned) {
    return undefined;
  }

  const lines = cleaned.split("\n");
  let excerptLines = lines;
  let omittedLines = 0;

  if (lines.length > maxLines) {
    omittedLines = lines.length - maxLines;
    excerptLines = lines.slice(-maxLines);
  }

  let excerpt = excerptLines.join("\n");
  if (omittedLines > 0) {
    excerpt = `... (${omittedLines} earlier lines omitted)\n${excerpt}`;
  }

  if (excerpt.length > maxChars) {
    const tail = excerpt.slice(-(maxChars - 32));
    excerpt = `... (output truncated)\n${tail}`;
  }

  return excerpt;
}

export interface CommandExecutionInput {
  command: string;
  cwd: string;
  timeoutMs: number;
  env?: Record<string, string>;
}

export interface CommandExecutionOutput {
  exitCode: number | null;
  output: string;
  timedOut: boolean;
  durationMs: number;
}

export type CommandExecutor = (input: CommandExecutionInput) => Promise<CommandExecutionOutput>;

export const defaultCommandExecutor: CommandExecutor = async ({
  command,
  cwd,
  timeoutMs,
  env,
}) => {
  const start = performance.now();

  return await new Promise<CommandExecutionOutput>((resolvePromise) => {
    const child = spawn(command, {
      cwd,
      shell: true,
      env: {
        ...process.env,
        CI: "true",
        FORCE_COLOR: "0",
        ...env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const maxBufferBytes = 512 * 1024;
    let timedOut = false;

    const appendChunk = (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes <= maxBufferBytes) {
        chunks.push(chunk);
      } else {
        chunks.push(chunk);
        while (chunks.length > 1 && totalBytes > maxBufferBytes) {
          const removed = chunks.shift();
          if (removed) {
            totalBytes -= removed.length;
          }
        }
      }
    };

    child.stdout.on("data", appendChunk);
    child.stderr.on("data", appendChunk);

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => {
        if (!child.killed) {
          child.kill("SIGKILL");
        }
      }, 2000).unref();
    }, timeoutMs);

    child.on("error", (err) => {
      clearTimeout(timer);
      const durationMs = Math.max(0, Math.round(performance.now() - start));
      resolvePromise({
        exitCode: 1,
        output: `Failed to start command: ${err.message}`,
        timedOut: false,
        durationMs,
      });
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      const durationMs = Math.max(0, Math.round(performance.now() - start));
      resolvePromise({
        exitCode: timedOut ? 124 : code,
        output: Buffer.concat(chunks).toString("utf8"),
        timedOut,
        durationMs,
      });
    });
  });
};

export interface RunChecksOptions {
  cwd?: string;
  executor?: CommandExecutor;
  onCheckStart?: (check: CheckConfig) => void;
  onCheckFinish?: (result: CheckResult) => void;
}

export interface RunChecksResult {
  status: VerificationStatus;
  totalDurationMs: number;
  checks: CheckResult[];
}

export async function runChecks(
  config: PrProofConfig,
  options: RunChecksOptions = {},
): Promise<RunChecksResult> {
  const baseCwd = options.cwd ?? process.cwd();
  const executor = options.executor ?? defaultCommandExecutor;
  const results: CheckResult[] = [];
  let aborted = false;

  for (const check of config.checks) {
    if (aborted) {
      const skipped: CheckResult = {
        name: check.name,
        command: check.command,
        status: "skipped",
        exitCode: null,
        durationMs: 0,
        required: check.required,
      };
      results.push(skipped);
      options.onCheckFinish?.(skipped);
      continue;
    }

    options.onCheckStart?.(check);
    const timeoutMs = (check.timeoutSec ?? config.defaultTimeoutSec) * 1000;
    const cwd = check.workingDirectory ? resolve(baseCwd, check.workingDirectory) : baseCwd;

    const execution = await executor({
      command: check.command,
      cwd,
      timeoutMs,
      env: check.env,
    });

    const status = execution.timedOut
      ? "timed_out"
      : execution.exitCode === 0
        ? "passed"
        : "failed";

    const excerpt = truncateOutput(execution.output);
    const result: CheckResult = {
      name: check.name,
      command: check.command,
      status,
      exitCode: execution.exitCode,
      durationMs: Math.max(0, Math.round(execution.durationMs)),
      required: check.required,
      ...(excerpt ? { outputExcerpt: excerpt } : {}),
    };

    results.push(result);
    options.onCheckFinish?.(result);

    if (config.failFast && check.required && status !== "passed") {
      aborted = true;
    }
  }

  const hasRequiredFailure = results.some(
    (check) => check.required && (check.status === "failed" || check.status === "timed_out"),
  );
  const totalDurationMs = results.reduce((sum, check) => sum + check.durationMs, 0);

  return {
    status: hasRequiredFailure ? "failed" : "passed",
    totalDurationMs,
    checks: results,
  };
}
