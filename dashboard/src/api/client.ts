import {
  RepoReportsResponseSchema,
  ReposListResponseSchema,
  StoredReportSchema,
  type RepoReportsResponse,
  type RepoSummary,
  type StoredReport,
} from "@pr-proof/shared";
import {
  getDemoReportDetail,
  getDemoRepoReports,
  getDemoRepos,
} from "../data/demoData";

const rawApiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim() ?? "";
const forceDemo =
  (import.meta.env.VITE_DEMO_MODE as string | undefined)?.toLowerCase() === "true";

export const apiBaseUrl = rawApiUrl.replace(/\/+$/, "");
export const isDemoMode = forceDemo || apiBaseUrl.length === 0;

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`API request failed (${response.status}): ${response.statusText}`);
  }
  return (await response.json()) as T;
}

export async function fetchRepos(): Promise<RepoSummary[]> {
  if (isDemoMode) {
    return getDemoRepos();
  }
  const raw = await fetchJson<unknown>(`${apiBaseUrl}/repos`);
  return ReposListResponseSchema.parse(raw).repos;
}

export async function fetchRepoReports(
  owner: string,
  repo: string,
): Promise<RepoReportsResponse> {
  if (isDemoMode) {
    return getDemoRepoReports(owner, repo);
  }
  const raw = await fetchJson<unknown>(
    `${apiBaseUrl}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/reports?limit=100`,
  );
  return RepoReportsResponseSchema.parse(raw);
}

export async function fetchReportDetail(
  owner: string,
  repo: string,
  reportId: string,
): Promise<StoredReport | null> {
  if (isDemoMode) {
    return getDemoReportDetail(owner, repo, reportId);
  }
  const response = await fetch(
    `${apiBaseUrl}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/reports/${encodeURIComponent(reportId)}`,
    { headers: { accept: "application/json" } },
  );
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`API request failed (${response.status}): ${response.statusText}`);
  }
  const raw: unknown = await response.json();
  return StoredReportSchema.parse(raw);
}
