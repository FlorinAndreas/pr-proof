import { useQuery } from "@tanstack/react-query";
import { fetchReportDetail, fetchRepoReports, fetchRepos } from "./client";

export function useRepos() {
  return useQuery({
    queryKey: ["repos"],
    queryFn: fetchRepos,
    staleTime: 30_000,
  });
}

export function useRepoReports(owner: string, repo: string) {
  return useQuery({
    queryKey: ["repo-reports", owner, repo],
    queryFn: () => fetchRepoReports(owner, repo),
    enabled: Boolean(owner && repo),
    staleTime: 30_000,
  });
}

export function useReportDetail(owner: string, repo: string, reportId: string) {
  return useQuery({
    queryKey: ["report-detail", owner, repo, reportId],
    queryFn: () => fetchReportDetail(owner, repo, reportId),
    enabled: Boolean(owner && repo && reportId),
    staleTime: 60_000,
  });
}
