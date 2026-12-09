import { STICKY_COMMENT_MARKER, type ReportPayload } from "@pr-proof/shared";
import { describe, expect, it, vi } from "vitest";
import { ApiClientError, postReportToApi } from "./apiClient.js";
import { upsertStickyComment, type GitHubCommentClient, type IssueComment } from "./github.js";

describe("upsertStickyComment", () => {
  it("creates a new comment when no sticky comment exists", async () => {
    const client: GitHubCommentClient = {
      listComments: vi.fn().mockResolvedValue({
        data: [{ id: 1, body: "Looks good to me!" }],
      }),
      createComment: vi.fn().mockResolvedValue({
        data: { id: 99, html_url: "https://github.com/o/r/pull/1#issuecomment-99" },
      }),
      updateComment: vi.fn(),
    };

    const res = await upsertStickyComment(client, {
      owner: "florinandreas",
      repo: "pr-proof",
      issueNumber: 1,
      body: `${STICKY_COMMENT_MARKER}\n## pr-proof: Passed`,
    });

    expect(res).toEqual({
      action: "created",
      commentId: 99,
      commentUrl: "https://github.com/o/r/pull/1#issuecomment-99",
    });
    expect(client.createComment).toHaveBeenCalledOnce();
    expect(client.updateComment).not.toHaveBeenCalled();
  });

  it("updates an existing sticky comment found across paginated results", async () => {
    const page1: IssueComment[] = Array.from({ length: 100 }, (_, idx) => ({
      id: idx + 1,
      body: `comment ${idx + 1}`,
    }));
    const page2: IssueComment[] = [
      { id: 505, body: `${STICKY_COMMENT_MARKER}\nold report` },
    ];

    const client: GitHubCommentClient = {
      listComments: vi
        .fn()
        .mockResolvedValueOnce({ data: page1 })
        .mockResolvedValueOnce({ data: page2 }),
      createComment: vi.fn(),
      updateComment: vi.fn().mockResolvedValue({
        data: { id: 505, html_url: "https://github.com/o/r/pull/1#issuecomment-505" },
      }),
    };

    const res = await upsertStickyComment(client, {
      owner: "florinandreas",
      repo: "pr-proof",
      issueNumber: 1,
      body: `${STICKY_COMMENT_MARKER}\nnew report`,
    });

    expect(res.action).toBe("updated");
    expect(res.commentId).toBe(505);
    expect(client.listComments).toHaveBeenCalledTimes(2);
    expect(client.updateComment).toHaveBeenCalledWith({
      owner: "florinandreas",
      repo: "pr-proof",
      comment_id: 505,
      body: `${STICKY_COMMENT_MARKER}\nnew report`,
    });
  });
});

describe("postReportToApi", () => {
  const samplePayload: ReportPayload = {
    owner: "florinandreas",
    repo: "pr-proof",
    prNumber: 7,
    commitSha: "a1b2c3d4e5f60718",
    branch: "feat/test",
    actor: "florinandreas",
    status: "passed",
    summary: "All 1 checks passed in 1.0s.",
    totalDurationMs: 1000,
    createdAt: "2026-12-08T12:00:00.000Z",
    checks: [
      {
        name: "Lint",
        command: "pnpm lint",
        status: "passed",
        exitCode: 0,
        durationMs: 1000,
        required: true,
      },
    ],
  };

  it("posts payload with x-api-key and parses stored report", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ...samplePayload, reportId: "rpt_abc123" }), {
        status: 201,
        headers: { "content-type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const stored = await postReportToApi(
      "https://api.example.com/",
      "secret-key",
      samplePayload,
      { fetchImpl },
    );

    expect(stored.reportId).toBe("rpt_abc123");
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example.com/reports",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "x-api-key": "secret-key" }),
      }),
    );
  });

  it("throws ApiClientError with status code on non-2xx responses", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
    ) as unknown as typeof fetch;

    await expect(
      postReportToApi("https://api.example.com", "bad-key", samplePayload, { fetchImpl }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof ApiClientError && err.statusCode === 401,
    );
  });
});
