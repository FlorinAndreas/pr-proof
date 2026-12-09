import { STICKY_COMMENT_MARKER } from "@pr-proof/shared";

export interface IssueComment {
  id: number;
  body?: string | null;
  html_url?: string;
}

export interface GitHubCommentClient {
  listComments(params: {
    owner: string;
    repo: string;
    issue_number: number;
    per_page: number;
    page: number;
  }): Promise<{ data: IssueComment[] }>;
  createComment(params: {
    owner: string;
    repo: string;
    issue_number: number;
    body: string;
  }): Promise<{ data: IssueComment }>;
  updateComment(params: {
    owner: string;
    repo: string;
    comment_id: number;
    body: string;
  }): Promise<{ data: IssueComment }>;
}

export interface UpsertCommentParams {
  owner: string;
  repo: string;
  issueNumber: number;
  body: string;
}

export interface UpsertCommentResult {
  action: "created" | "updated";
  commentId: number;
  commentUrl?: string;
}

export async function findStickyComment(
  client: GitHubCommentClient,
  owner: string,
  repo: string,
  issueNumber: number,
): Promise<IssueComment | undefined> {
  const perPage = 100;
  let page = 1;

  while (page <= 20) {
    const response = await client.listComments({
      owner,
      repo,
      issue_number: issueNumber,
      per_page: perPage,
      page,
    });

    const match = response.data.find((comment) =>
      (comment.body ?? "").includes(STICKY_COMMENT_MARKER),
    );
    if (match) {
      return match;
    }

    if (response.data.length < perPage) {
      return undefined;
    }
    page += 1;
  }

  return undefined;
}

export async function upsertStickyComment(
  client: GitHubCommentClient,
  params: UpsertCommentParams,
): Promise<UpsertCommentResult> {
  const existing = await findStickyComment(
    client,
    params.owner,
    params.repo,
    params.issueNumber,
  );

  if (existing) {
    const updated = await client.updateComment({
      owner: params.owner,
      repo: params.repo,
      comment_id: existing.id,
      body: params.body,
    });
    return {
      action: "updated",
      commentId: updated.data.id,
      commentUrl: updated.data.html_url,
    };
  }

  const created = await client.createComment({
    owner: params.owner,
    repo: params.repo,
    issue_number: params.issueNumber,
    body: params.body,
  });

  return {
    action: "created",
    commentId: created.data.id,
    commentUrl: created.data.html_url,
  };
}
