import { readFile } from "node:fs/promises";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

const CheckConfigSchema = z.object({
  name: z.string().trim().min(1, "Check name cannot be empty").max(120),
  command: z.string().trim().min(1, "Check command cannot be empty").max(500),
  required: z.boolean().default(true),
  timeoutSec: z.number().int().positive().max(3600).optional(),
  workingDirectory: z.string().trim().min(1).max(300).optional(),
  env: z.record(z.string(), z.string()).optional(),
});

const PrProofConfigSchema = z
  .object({
    version: z.literal(1).default(1),
    failFast: z.boolean().default(false),
    defaultTimeoutSec: z.number().int().positive().max(3600).default(300),
    checks: z.array(CheckConfigSchema).min(1, "At least one check must be configured").max(50),
  })
  .superRefine((config, ctx) => {
    const seen = new Set<string>();
    config.checks.forEach((check, index) => {
      const normalized = check.name.toLowerCase();
      if (seen.has(normalized)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["checks", index, "name"],
          message: `Duplicate check name "${check.name}"`,
        });
      }
      seen.add(normalized);
    });
  });

export type CheckConfig = z.infer<typeof CheckConfigSchema>;
export type PrProofConfig = z.infer<typeof PrProofConfigSchema>;

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export function parseConfigYaml(yamlContent: string): PrProofConfig {
  let raw: unknown;
  try {
    raw = parseYaml(yamlContent);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new ConfigError(`Failed to parse YAML: ${reason}`);
  }

  if (raw === null || raw === undefined || typeof raw !== "object") {
    throw new ConfigError("Config file must contain a YAML mapping with a `checks` list.");
  }

  const parsed = PrProofConfigSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join(".") : "root";
        return `${path}: ${issue.message}`;
      })
      .join("; ");
    throw new ConfigError(`Invalid pr-proof config: ${details}`);
  }

  return parsed.data;
}

export async function loadConfigFile(filePath: string): Promise<PrProofConfig> {
  let content: string;
  try {
    content = await readFile(filePath, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new ConfigError(`Config file not found at "${filePath}". Create a .pr-proof.yml file.`);
    }
    const reason = err instanceof Error ? err.message : String(err);
    throw new ConfigError(`Unable to read config file "${filePath}": ${reason}`);
  }

  return parseConfigYaml(content);
}
