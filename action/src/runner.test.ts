import { describe, expect, it } from "vitest";
import type { PrProofConfig } from "./config.js";
import {
  defaultCommandExecutor,
  runChecks,
  stripAnsi,
  truncateOutput,
  type CommandExecutor,
} from "./runner.js";

const baseConfig: PrProofConfig = {
  version: 1,
  failFast: false,
  defaultTimeoutSec: 60,
  checks: [
    { name: "Lint", command: "pnpm lint", required: true },
    { name: "Unit Tests", command: "pnpm test", required: true },
    { name: "Size Check", command: "pnpm size", required: false },
  ],
};

describe("stripAnsi and truncateOutput", () => {
  it("removes ANSI escape sequences", () => {
    expect(stripAnsi("\u001b[31mError:\u001b[0m failed")).toBe("Error: failed");
  });

  it("returns undefined for blank output", () => {
    expect(truncateOutput("   \n\t  ")).toBeUndefined();
  });

  it("keeps the tail lines and annotates omitted lines", () => {
    const lines = Array.from({ length: 10 }, (_, i) => `line-${i + 1}`).join("\n");
    const excerpt = truncateOutput(lines, 4000, 3);
    expect(excerpt).toBe("... (7 earlier lines omitted)\nline-8\nline-9\nline-10");
  });
});

describe("runChecks", () => {
  it("marks overall status passed when all checks pass", async () => {
    const executor: CommandExecutor = async ({ command }) => ({
      exitCode: 0,
      output: `ok: ${command}`,
      timedOut: false,
      durationMs: 1200,
    });

    const result = await runChecks(baseConfig, { executor });
    expect(result.status).toBe("passed");
    expect(result.totalDurationMs).toBe(3600);
    expect(result.checks.map((c) => c.status)).toEqual(["passed", "passed", "passed"]);
  });

  it("keeps overall status passed when only an optional check fails", async () => {
    const executor: CommandExecutor = async ({ command }) => ({
      exitCode: command === "pnpm size" ? 1 : 0,
      output: command === "pnpm size" ? "bundle exceeded soft limit" : "ok",
      timedOut: false,
      durationMs: 500,
    });

    const result = await runChecks(baseConfig, { executor });
    expect(result.status).toBe("passed");
    expect(result.checks[2]?.status).toBe("failed");
    expect(result.checks[2]?.required).toBe(false);
  });

  it("marks overall status failed when a required check fails", async () => {
    const executor: CommandExecutor = async ({ command }) => ({
      exitCode: command === "pnpm test" ? 1 : 0,
      output: command === "pnpm test" ? "1 test failed" : "ok",
      timedOut: false,
      durationMs: 700,
    });

    const result = await runChecks(baseConfig, { executor });
    expect(result.status).toBe("failed");
    expect(result.checks[1]?.status).toBe("failed");
    expect(result.checks[2]?.status).toBe("passed");
  });

  it("skips remaining checks after a required failure when failFast is enabled", async () => {
    const executed: string[] = [];
    const executor: CommandExecutor = async ({ command }) => {
      executed.push(command);
      return {
        exitCode: command === "pnpm lint" ? 1 : 0,
        output: "lint error",
        timedOut: false,
        durationMs: 300,
      };
    };

    const result = await runChecks({ ...baseConfig, failFast: true }, { executor });
    expect(result.status).toBe("failed");
    expect(executed).toEqual(["pnpm lint"]);
    expect(result.checks.map((c) => c.status)).toEqual(["failed", "skipped", "skipped"]);
    expect(result.checks[1]?.exitCode).toBeNull();
  });

  it("records timed_out status when executor signals timeout", async () => {
    const executor: CommandExecutor = async () => ({
      exitCode: 124,
      output: "timed out",
      timedOut: true,
      durationMs: 5000,
    });

    const result = await runChecks(
      { ...baseConfig, checks: [baseConfig.checks[0]!] },
      { executor },
    );
    expect(result.status).toBe("failed");
    expect(result.checks[0]?.status).toBe("timed_out");
  });

  it("executes real shell commands with defaultCommandExecutor", async () => {
    const ok = await defaultCommandExecutor({
      command: 'node -e "console.log(\'hello-proof\')"',
      cwd: process.cwd(),
      timeoutMs: 5000,
    });
    expect(ok.exitCode).toBe(0);
    expect(ok.output.trim()).toBe("hello-proof");
    expect(ok.timedOut).toBe(false);

    const fail = await defaultCommandExecutor({
      command: 'node -e "process.stderr.write(\'boom\'); process.exit(2)"',
      cwd: process.cwd(),
      timeoutMs: 5000,
    });
    expect(fail.exitCode).toBe(2);
    expect(fail.output).toContain("boom");
  });
});
