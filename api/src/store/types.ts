import type {
  ReportPayload,
  RepoSummary,
  StoredReport,
  VerificationStatus,
} from "@pr-proof/shared";

export interface ListReportsOptions {
  limit?: number;
  status?: VerificationStatus;
}

export interface ReportStore {
  saveReport(payload: ReportPayload): Promise<StoredReport>;
  listRepos(): Promise<RepoSummary[]>;
  listRepoReports(
    owner: string,
    repo: string,
    options?: ListReportsOptions,
  ): Promise<StoredReport[]>;
  getReport(owner: string, repo: string, reportId: string): Promise<StoredReport | null>;
}
