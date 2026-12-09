import type { ReportPayload } from "@pr-proof/shared";
import { describe, expect, it } from "vitest";
import { createRouter } from "./router.js";
import { MemoryReportStore } from "./store/memoryStore.js";

const API_KEY = "test-super-secret-api-key";

function makePayload(overrides: Partial<ReportPayload> = {}): ReportPayload {
  return {
    owner: "florinandreas",
    repo: "pr-proof",
    prNumber: 42,
    prTitle: "Add verification router tests",
    commitSha: "9f4c2a1b8e3d7061",
    branch: "feat/router-tests",
    actor: "florinandreas",
    status: "passed",
    summary: "All 2 checks passed in 3.5s.",
    totalDurationMs: 3500,
    createdAt: "2026-12-08T10:00:00.000Z",
    checks: [
      {
        name: "Lint",
        command: "pnpm lint",
        status: "passed",
        exitCode: 0,
        durationMs: 1200,
        required: true,
      },
      {
        name: "Unit Tests",
        command: "pnpm test:unit",
        status: "passed",
        exitCode: 0,
        durationMs: 2300,
        required: true,
      },
    ],
    ...overrides,
  };
}

function createTestRouter() {
  const store = new MemoryReportStore();
  return createRouter({
    store,
    apiKey: API_KEY,
    allowedOrigin: "https://proof.florinandreas.com",
    storeMode: "memory",
  });
}

describe("API router", () => {
  it("responds to GET /health and CORS OPTIONS", async () => {
    const router = createTestRouter();

    const health = await router.handle({
      method: "GET",
      path: "/health",
      headers: {},
      query: {},
    });
    expect(health.statusCode).toBe(200);
    expect(JSON.parse(health.body)).toMatchObject({
      status: "ok",
      store: "memory",
    });

    const preflight = await router.handle({
      method: "OPTIONS",
      path: "/reports",
      headers: {},
      query: {},
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe(
      "https://proof.florinandreas.com",
    );
  });

  it("enforces API key authentication on POST /reports", async () => {
    const router = createTestRouter();
    const body = JSON.stringify(makePayload());

    const missingKey = await router.handle({
      method: "POST",
      path: "/reports",
      headers: {},
      query: {},
      body,
    });
    expect(missingKey.statusCode).toBe(401);

    const wrongKey = await router.handle({
      method: "POST",
      path: "/reports",
      headers: { "x-api-key": "wrong-key" },
      query: {},
      body,
    });
    expect(wrongKey.statusCode).toBe(401);

    const bearerOk = await router.handle({
      method: "POST",
      path: "/reports",
      headers: { Authorization: `Bearer ${API_KEY}` },
      query: {},
      body,
    });
    expect(bearerOk.statusCode).toBe(201);
  });

  it("validates POST /reports payload with zod and returns structured issues", async () => {
    const router = createTestRouter();

    const invalidJson = await router.handle({
      method: "POST",
      path: "/reports",
      headers: { "x-api-key": API_KEY },
      query: {},
      body: "{not-json",
    });
    expect(invalidJson.statusCode).toBe(400);

    const invalidSchema = await router.handle({
      method: "POST",
      path: "/reports",
      headers: { "x-api-key": API_KEY },
      query: {},
      body: JSON.stringify({ owner: "florinandreas", checks: [] }),
    });
    expect(invalidSchema.statusCode).toBe(400);
    const parsed = JSON.parse(invalidSchema.body) as { issues: unknown[] };
    expect(parsed.issues.length).toBeGreaterThan(0);
  });

  it("persists reports and serves GET /repos, GET /repos/:owner/:repo/reports, and report detail", async () => {
    const router = createTestRouter();

    const r1 = await router.handle({
      method: "POST",
      path: "/reports",
      headers: { "x-api-key": API_KEY },
      query: {},
      body: JSON.stringify(
        makePayload({
          prNumber: 10,
          status: "failed",
          createdAt: "2026-12-07T09:00:00.000Z",
        }),
      ),
    });
    expect(r1.statusCode).toBe(201);

    const r2 = await router.handle({
      method: "POST",
      path: "/reports",
      headers: { "x-api-key": API_KEY },
      query: {},
      body: JSON.stringify(
        makePayload({
          prNumber: 11,
          status: "passed",
          createdAt: "2026-12-08T11:00:00.000Z",
        }),
      ),
    });
    expect(r2.statusCode).toBe(201);
    const stored2 = JSON.parse(r2.body) as { reportId: string };

    const reposRes = await router.handle({
      method: "GET",
      path: "/repos",
      headers: {},
      query: {},
    });
    expect(reposRes.statusCode).toBe(200);
    const reposData = JSON.parse(reposRes.body) as {
      repos: Array<{ fullName: string; passRate: number; totalReports: number }>;
    };
    expect(reposData.repos).toHaveLength(1);
    expect(reposData.repos[0]?.fullName).toBe("florinandreas/pr-proof");
    expect(reposData.repos[0]?.passRate).toBe(50);
    expect(reposData.repos[0]?.totalReports).toBe(2);

    const filteredRes = await router.handle({
      method: "GET",
      path: "/repos/florinandreas/pr-proof/reports",
      headers: {},
      query: { status: "failed", limit: "10" },
    });
    expect(filteredRes.statusCode).toBe(200);
    const filteredData = JSON.parse(filteredRes.body) as {
      reports: Array<{ prNumber: number }>;
    };
    expect(filteredData.reports).toHaveLength(1);
    expect(filteredData.reports[0]?.prNumber).toBe(10);

    const detailRes = await router.handle({
      method: "GET",
      path: `/repos/florinandreas/pr-proof/reports/${stored2.reportId}`,
      headers: {},
      query: {},
    });
    expect(detailRes.statusCode).toBe(200);
    expect(JSON.parse(detailRes.body)).toMatchObject({
      reportId: stored2.reportId,
      prNumber: 11,
    });

    const missingRes = await router.handle({
      method: "GET",
      path: "/repos/florinandreas/pr-proof/reports/does-not-exist",
      headers: {},
      query: {},
    });
    expect(missingRes.statusCode).toBe(404);
  });

  it("rejects invalid query parameters and unknown routes", async () => {
    const router = createTestRouter();

    const badLimit = await router.handle({
      method: "GET",
      path: "/repos/florinandreas/pr-proof/reports",
      headers: {},
      query: { limit: "999" },
    });
    expect(badLimit.statusCode).toBe(400);

    const badStatus = await router.handle({
      method: "GET",
      path: "/repos/florinandreas/pr-proof/reports",
      headers: {},
      query: { status: "unknown" },
    });
    expect(badStatus.statusCode).toBe(400);

    const wrongMethod = await router.handle({
      method: "DELETE",
      path: "/repos",
      headers: {},
      query: {},
    });
    expect(wrongMethod.statusCode).toBe(405);

    const notFound = await router.handle({
      method: "GET",
      path: "/unknown",
      headers: {},
      query: {},
    });
    expect(notFound.statusCode).toBe(404);
  });
});
