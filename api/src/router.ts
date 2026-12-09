import {
  ReportPayloadSchema,
  VerificationStatusSchema,
  summarizeRepoReports,
} from "@pr-proof/shared";
import { verifyApiKey } from "./auth.js";
import type { ReportStore } from "./store/types.js";

export interface HttpRequest {
  method: string;
  path: string;
  headers: Record<string, string | undefined>;
  query: Record<string, string | undefined>;
  body?: string;
}

export interface HttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface RouterConfig {
  store: ReportStore;
  apiKey: string;
  allowedOrigin?: string;
  storeMode: "memory" | "dynamodb";
}

function buildHeaders(allowedOrigin: string): Record<string, string> {
  return {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": allowedOrigin,
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,x-api-key,authorization",
    "cache-control": "no-store",
  };
}

function jsonResponse(
  statusCode: number,
  body: unknown,
  allowedOrigin: string,
): HttpResponse {
  return {
    statusCode,
    headers: buildHeaders(allowedOrigin),
    body: JSON.stringify(body),
  };
}

function normalizePath(rawPath: string): string {
  const withoutQuery = rawPath.split("?")[0] ?? "/";
  const trimmed = withoutQuery.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function createRouter(config: RouterConfig) {
  const allowedOrigin = config.allowedOrigin ?? "*";

  return {
    async handle(request: HttpRequest): Promise<HttpResponse> {
      const method = request.method.toUpperCase();
      const path = normalizePath(request.path);

      if (method === "OPTIONS") {
        return {
          statusCode: 204,
          headers: buildHeaders(allowedOrigin),
          body: "",
        };
      }

      try {
        if (path === "/health") {
          if (method !== "GET") {
            return jsonResponse(405, { error: "Method not allowed" }, allowedOrigin);
          }
          return jsonResponse(
            200,
            {
              status: "ok",
              store: config.storeMode,
              timestamp: new Date().toISOString(),
            },
            allowedOrigin,
          );
        }

        if (path === "/reports") {
          if (method !== "POST") {
            return jsonResponse(405, { error: "Method not allowed" }, allowedOrigin);
          }

          if (!verifyApiKey(request.headers, config.apiKey)) {
            return jsonResponse(
              401,
              { error: "Unauthorized: valid API key required" },
              allowedOrigin,
            );
          }

          if (!request.body) {
            return jsonResponse(
              400,
              { error: "Request body is required" },
              allowedOrigin,
            );
          }

          let rawJson: unknown;
          try {
            rawJson = JSON.parse(request.body);
          } catch {
            return jsonResponse(400, { error: "Request body must be valid JSON" }, allowedOrigin);
          }

          const parsed = ReportPayloadSchema.safeParse(rawJson);
          if (!parsed.success) {
            return jsonResponse(
              400,
              {
                error: "Validation failed",
                issues: parsed.error.issues.map((issue) => ({
                  path: issue.path.join("."),
                  message: issue.message,
                })),
              },
              allowedOrigin,
            );
          }

          const stored = await config.store.saveReport(parsed.data);
          return jsonResponse(201, stored, allowedOrigin);
        }

        if (path === "/repos") {
          if (method !== "GET") {
            return jsonResponse(405, { error: "Method not allowed" }, allowedOrigin);
          }

          const repos = await config.store.listRepos();
          return jsonResponse(200, { repos }, allowedOrigin);
        }

        const repoReportsMatch = /^\/repos\/([^/]+)\/([^/]+)\/reports$/.exec(path);
        if (repoReportsMatch?.[1] && repoReportsMatch[2]) {
          if (method !== "GET") {
            return jsonResponse(405, { error: "Method not allowed" }, allowedOrigin);
          }

          const owner = safeDecode(repoReportsMatch[1]);
          const repo = safeDecode(repoReportsMatch[2]);

          let limit = 50;
          if (request.query.limit !== undefined) {
            const parsedLimit = Number(request.query.limit);
            if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 200) {
              return jsonResponse(
                400,
                { error: "Query parameter `limit` must be an integer between 1 and 200" },
                allowedOrigin,
              );
            }
            limit = parsedLimit;
          }

          let statusFilter: "passed" | "failed" | undefined;
          if (request.query.status !== undefined && request.query.status !== "") {
            const parsedStatus = VerificationStatusSchema.safeParse(request.query.status);
            if (!parsedStatus.success) {
              return jsonResponse(
                400,
                { error: "Query parameter `status` must be `passed` or `failed`" },
                allowedOrigin,
              );
            }
            statusFilter = parsedStatus.data;
          }

          const [allForSummary, reports] = await Promise.all([
            config.store.listRepoReports(owner, repo, { limit: 100 }),
            config.store.listRepoReports(owner, repo, {
              limit,
              status: statusFilter,
            }),
          ]);

          const summary = summarizeRepoReports(owner, repo, allForSummary);
          return jsonResponse(200, { owner, repo, summary, reports }, allowedOrigin);
        }

        const singleReportMatch = /^\/repos\/([^/]+)\/([^/]+)\/reports\/([^/]+)$/.exec(path);
        if (singleReportMatch?.[1] && singleReportMatch[2] && singleReportMatch[3]) {
          if (method !== "GET") {
            return jsonResponse(405, { error: "Method not allowed" }, allowedOrigin);
          }

          const owner = safeDecode(singleReportMatch[1]);
          const repo = safeDecode(singleReportMatch[2]);
          const reportId = safeDecode(singleReportMatch[3]);

          const report = await config.store.getReport(owner, repo, reportId);
          if (!report) {
            return jsonResponse(404, { error: "Report not found" }, allowedOrigin);
          }

          return jsonResponse(200, report, allowedOrigin);
        }

        return jsonResponse(404, { error: "Route not found" }, allowedOrigin);
      } catch (err) {
        console.error("[pr-proof/api] Unhandled error:", err);
        return jsonResponse(500, { error: "Internal server error" }, allowedOrigin);
      }
    },
  };
}
