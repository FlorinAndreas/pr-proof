import { StoredReportSchema, type ReportPayload, type StoredReport } from "@pr-proof/shared";

export interface PostReportOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export class ApiClientError extends Error {
  readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = "ApiClientError";
    this.statusCode = statusCode;
  }
}

export async function postReportToApi(
  apiUrl: string,
  apiKey: string,
  payload: ReportPayload,
  options: PostReportOptions = {},
): Promise<StoredReport> {
  const baseUrl = apiUrl.trim().replace(/\/+$/, "");
  if (!baseUrl) {
    throw new ApiClientError("API URL is empty.");
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(`${baseUrl}/reports`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const text = await response.text();
    if (!response.ok) {
      throw new ApiClientError(
        `API responded with HTTP ${response.status}: ${text.slice(0, 300)}`,
        response.status,
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      throw new ApiClientError("API returned invalid JSON response.", response.status);
    }

    const parsed = StoredReportSchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new ApiClientError(
        `API response did not match StoredReport schema: ${parsed.error.message}`,
        response.status,
      );
    }

    return parsed.data;
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiClientError(`API request timed out after ${timeoutMs}ms.`);
    }
    const reason = err instanceof Error ? err.message : String(err);
    throw new ApiClientError(`Failed to POST report to API: ${reason}`);
  } finally {
    clearTimeout(timer);
  }
}
