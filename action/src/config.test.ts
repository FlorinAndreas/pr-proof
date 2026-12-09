import { describe, expect, it } from "vitest";
import { ConfigError, loadConfigFile, parseConfigYaml } from "./config.js";

describe("parseConfigYaml", () => {
  it("parses valid YAML and applies defaults", () => {
    const config = parseConfigYaml(`
checks:
  - name: Lint
    command: pnpm lint
  - name: Unit Tests
    command: pnpm test:unit
    timeoutSec: 120
    required: false
`);

    expect(config.version).toBe(1);
    expect(config.failFast).toBe(false);
    expect(config.defaultTimeoutSec).toBe(300);
    expect(config.checks).toHaveLength(2);
    expect(config.checks[0]?.required).toBe(true);
    expect(config.checks[1]?.required).toBe(false);
    expect(config.checks[1]?.timeoutSec).toBe(120);
  });

  it("supports failFast, workingDirectory, and per-check env", () => {
    const config = parseConfigYaml(`
version: 1
failFast: true
defaultTimeoutSec: 90
checks:
  - name: API Unit Tests
    command: pnpm test
    workingDirectory: api
    env:
      NODE_ENV: test
`);

    expect(config.failFast).toBe(true);
    expect(config.defaultTimeoutSec).toBe(90);
    expect(config.checks[0]?.workingDirectory).toBe("api");
    expect(config.checks[0]?.env).toEqual({ NODE_ENV: "test" });
  });

  it("rejects duplicate check names case-insensitively", () => {
    expect(() =>
      parseConfigYaml(`
checks:
  - name: Lint
    command: pnpm lint
  - name: lint
    command: pnpm lint:strict
`),
    ).toThrowError(ConfigError);
  });

  it("rejects empty checks array", () => {
    expect(() => parseConfigYaml("checks: []")).toThrowError(/At least one check/);
  });

  it("rejects invalid YAML syntax", () => {
    expect(() => parseConfigYaml("checks:\n  - name: [unclosed")).toThrowError(ConfigError);
  });

  it("rejects unsupported version numbers", () => {
    expect(() =>
      parseConfigYaml(`
version: 2
checks:
  - name: Lint
    command: pnpm lint
`),
    ).toThrowError(ConfigError);
  });
});

describe("loadConfigFile", () => {
  it("throws an actionable ConfigError when the file does not exist", async () => {
    await expect(loadConfigFile("/tmp/non-existent-pr-proof-config.yml")).rejects.toThrowError(
      /Config file not found/,
    );
  });
});
