import { randomUUID } from "node:crypto";
import {
  summarizeRepoReports,
  type ReportPayload,
  type RepoSummary,
  type StoredReport,
} from "@pr-proof/shared";
import type { ListReportsOptions, ReportStore } from "./types.js";

function repoKey(owner: string, repo: string): string {
  return `${owner}/${repo}`;
}

export class MemoryReportStore implements ReportStore {
  private readonly reportsByRepo = new Map<string, StoredReport[]>();

  constructor(initialReports: readonly StoredReport[] = []) {
    for (const report of initialReports) {
      const key = repoKey(report.owner, report.repo);
      const list = this.reportsByRepo.get(key) ?? [];
      list.push(report);
      this.reportsByRepo.set(key, list);
    }
  }

  async saveReport(payload: ReportPayload): Promise<StoredReport> {
    const stored: StoredReport = {
      ...payload,
      reportId: `rpt_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
    };
    const key = repoKey(payload.owner, payload.repo);
    const list = this.reportsByRepo.get(key) ?? [];
    list.push(stored);
    this.reportsByRepo.set(key, list);
    return stored;
  }

  async listRepos(): Promise<RepoSummary[]> {
    const summaries: RepoSummary[] = [];

    for (const reports of this.reportsByRepo.values()) {
      const first = reports[0];
      if (!first) {
        continue;
      }
      const summary = summarizeRepoReports(first.owner, first.repo, reports);
      if (summary) {
        summaries.push(summary);
      }
    }

    return summaries.sort((a, b) =>
      b.latestReport.createdAt.localeCompare(a.latestReport.createdAt),
    );
  }

  async listRepoReports(
    owner: string,
    repo: string,
    options: ListReportsOptions = {},
  ): Promise<StoredReport[]> {
    const key = repoKey(owner, repo);
    const reports = [...(this.reportsByRepo.get(key) ?? [])].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );

    const filtered = options.status
      ? reports.filter((r) => r.status === options.status)
      : reports;

    const limit = options.limit ?? 50;
    return filtered.slice(0, limit);
  }

  async getReport(
    owner: string,
    repo: string,
    reportId: string,
  ): Promise<StoredReport | null> {
    const key = repoKey(owner, repo);
    const reports = this.reportsByRepo.get(key) ?? [];
    return reports.find((r) => r.reportId === reportId) ?? null;
  }
}
