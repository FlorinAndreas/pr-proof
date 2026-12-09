import { z } from "zod";

export const STICKY_COMMENT_MARKER = "<!-- pr-proof:report -->";

export const CheckStatusSchema = z.enum(["passed", "failed", "skipped", "timed_out"]);
export type CheckStatus = z.infer<typeof CheckStatusSchema>;

export const VerificationStatusSchema = z.enum(["passed", "failed"]);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

export const CheckResultSchema = z.object({
  name: z.string().trim().min(1, "Check name is required").max(120),
  command: z.string().trim().min(1, "Command is required").max(500),
  status: CheckStatusSchema,
  exitCode: z.number().int().nullable(),
  durationMs: z.number().int().nonnegative(),
  required: z.boolean().default(true),
  outputExcerpt: z.string().max(8000).optional(),
});
export type CheckResult = z.infer<typeof CheckResultSchema>;

export const ReportPayloadSchema = z.object({
  owner: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[a-zA-Z0-9._-]+$/, "Invalid repository owner"),
  repo: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[a-zA-Z0-9._-]+$/, "Invalid repository name"),
  prNumber: z.number().int().positive(),
  prTitle: z.string().trim().max(300).optional(),
  prUrl: z.string().url().optional(),
  commitSha: z
    .string()
    .trim()
    .regex(/^[0-9a-fA-F]{7,40}$/, "Commit SHA must be 7 to 40 hex characters"),
  branch: z.string().trim().min(1).max(255),
  actor: z.string().trim().min(1).max(100),
  status: VerificationStatusSchema,
  summary: z.string().trim().min(1).max(1000),
  totalDurationMs: z.number().int().nonnegative(),
  checks: z.array(CheckResultSchema).min(1, "At least one check result is required").max(50),
  createdAt: z.string().datetime({ offset: true }),
});
export type ReportPayload = z.infer<typeof ReportPayloadSchema>;

export const StoredReportSchema = ReportPayloadSchema.extend({
  reportId: z.string().trim().min(1).max(128),
});
export type StoredReport = z.infer<typeof StoredReportSchema>;

export const PassRateTrendPointSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  total: z.number().int().nonnegative(),
  passed: z.number().int().nonnegative(),
  passRate: z.number().min(0).max(100),
});
export type PassRateTrendPoint = z.infer<typeof PassRateTrendPointSchema>;

export const LatestReportSummarySchema = z.object({
  reportId: z.string(),
  prNumber: z.number().int().positive(),
  prTitle: z.string().optional(),
  commitSha: z.string(),
  branch: z.string(),
  actor: z.string(),
  status: VerificationStatusSchema,
  totalDurationMs: z.number().int().nonnegative(),
  createdAt: z.string().datetime({ offset: true }),
  checksPassed: z.number().int().nonnegative(),
  checksTotal: z.number().int().positive(),
});
export type LatestReportSummary = z.infer<typeof LatestReportSummarySchema>;

export const RepoSummarySchema = z.object({
  owner: z.string(),
  repo: z.string(),
  fullName: z.string(),
  totalReports: z.number().int().nonnegative(),
  passedReports: z.number().int().nonnegative(),
  failedReports: z.number().int().nonnegative(),
  passRate: z.number().min(0).max(100),
  avgDurationMs: z.number().int().nonnegative(),
  trend: z.array(PassRateTrendPointSchema),
  latestReport: LatestReportSummarySchema,
});
export type RepoSummary = z.infer<typeof RepoSummarySchema>;

export const ReposListResponseSchema = z.object({
  repos: z.array(RepoSummarySchema),
});
export type ReposListResponse = z.infer<typeof ReposListResponseSchema>;

export const RepoReportsResponseSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  summary: RepoSummarySchema.nullable(),
  reports: z.array(StoredReportSchema),
});
export type RepoReportsResponse = z.infer<typeof RepoReportsResponseSchema>;
