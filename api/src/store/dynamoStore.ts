import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  StoredReportSchema,
  summarizeRepoReports,
  type ReportPayload,
  type RepoSummary,
  type StoredReport,
} from "@pr-proof/shared";
import type { ListReportsOptions, ReportStore } from "./types.js";

const REPOS_PARTITION_KEY = "REPOS";

function repoPartitionKey(owner: string, repo: string): string {
  return `REPO#${owner}#${repo}`;
}

function repoSortKey(owner: string, repo: string): string {
  return `REPO#${owner}#${repo}`;
}

function reportSortKey(createdAt: string, reportId: string): string {
  return `REPORT#${createdAt}#${reportId}`;
}

interface RepoIndexItem {
  PK: string;
  SK: string;
  owner: string;
  repo: string;
  updatedAt: string;
}

interface ReportRecordItem {
  PK: string;
  SK: string;
  reportId: string;
  status: string;
  createdAt: string;
  payload: StoredReport;
}

export class DynamoReportStore implements ReportStore {
  private readonly docClient: DynamoDBDocumentClient;
  private readonly tableName: string;

  constructor(tableName: string, docClient?: DynamoDBDocumentClient) {
    this.tableName = tableName;
    this.docClient =
      docClient ??
      DynamoDBDocumentClient.from(new DynamoDBClient({}), {
        marshallOptions: {
          removeUndefinedValues: true,
        },
      });
  }

  async saveReport(payload: ReportPayload): Promise<StoredReport> {
    const reportId = `rpt_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const stored: StoredReport = {
      ...payload,
      reportId,
    };

    const reportItem: ReportRecordItem = {
      PK: repoPartitionKey(payload.owner, payload.repo),
      SK: reportSortKey(payload.createdAt, reportId),
      reportId,
      status: payload.status,
      createdAt: payload.createdAt,
      payload: stored,
    };

    const repoIndexItem: RepoIndexItem = {
      PK: REPOS_PARTITION_KEY,
      SK: repoSortKey(payload.owner, payload.repo),
      owner: payload.owner,
      repo: payload.repo,
      updatedAt: payload.createdAt,
    };

    await Promise.all([
      this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: reportItem,
        }),
      ),
      this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: repoIndexItem,
        }),
      ),
    ]);

    return stored;
  }

  async listRepos(): Promise<RepoSummary[]> {
    const indexResponse = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk",
        ExpressionAttributeValues: {
          ":pk": REPOS_PARTITION_KEY,
        },
      }),
    );

    const repoItems = (indexResponse.Items ?? []) as RepoIndexItem[];
    const summaries = await Promise.all(
      repoItems.map(async (item) => {
        const reports = await this.listRepoReports(item.owner, item.repo, { limit: 100 });
        return summarizeRepoReports(item.owner, item.repo, reports);
      }),
    );

    return summaries
      .filter((s): s is RepoSummary => s !== null)
      .sort((a, b) => b.latestReport.createdAt.localeCompare(a.latestReport.createdAt));
  }

  async listRepoReports(
    owner: string,
    repo: string,
    options: ListReportsOptions = {},
  ): Promise<StoredReport[]> {
    const limit = options.limit ?? 50;
    const expressionValues: Record<string, unknown> = {
      ":pk": repoPartitionKey(owner, repo),
      ":skPrefix": "REPORT#",
    };

    const queryParams: ConstructorParameters<typeof QueryCommand>[0] = {
      TableName: this.tableName,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :skPrefix)",
      ExpressionAttributeValues: expressionValues,
      ScanIndexForward: false,
      Limit: options.status ? Math.min(limit * 3, 200) : limit,
    };

    if (options.status) {
      queryParams.FilterExpression = "#status = :status";
      queryParams.ExpressionAttributeNames = { "#status": "status" };
      expressionValues[":status"] = options.status;
    }

    const response = await this.docClient.send(new QueryCommand(queryParams));
    const items = (response.Items ?? []) as ReportRecordItem[];
    const reports: StoredReport[] = [];

    for (const item of items) {
      const parsed = StoredReportSchema.safeParse(item.payload);
      if (parsed.success) {
        reports.push(parsed.data);
      }
      if (reports.length >= limit) {
        break;
      }
    }

    return reports;
  }

  async getReport(
    owner: string,
    repo: string,
    reportId: string,
  ): Promise<StoredReport | null> {
    const response = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :skPrefix)",
        FilterExpression: "reportId = :reportId",
        ExpressionAttributeValues: {
          ":pk": repoPartitionKey(owner, repo),
          ":skPrefix": "REPORT#",
          ":reportId": reportId,
        },
        ScanIndexForward: false,
      }),
    );

    const item = (response.Items?.[0] as ReportRecordItem | undefined)?.payload;
    if (!item) {
      return null;
    }
    const parsed = StoredReportSchema.safeParse(item);
    return parsed.success ? parsed.data : null;
  }
}
