import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "./context/ThemeContext";
import { RepoHistoryPage } from "./pages/RepoHistoryPage";
import { ReportDetailPage } from "./pages/ReportDetailPage";
import { ReposPage } from "./pages/ReposPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<ReposPage />} />
            <Route path="/repos/:owner/:repo" element={<RepoHistoryPage />} />
            <Route
              path="/repos/:owner/:repo/reports/:reportId"
              element={<ReportDetailPage />}
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
