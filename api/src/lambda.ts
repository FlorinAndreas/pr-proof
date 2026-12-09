import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { createRouter } from "./router.js";
import { DynamoReportStore } from "./store/dynamoStore.js";
import { MemoryReportStore } from "./store/memoryStore.js";
import type { ReportStore } from "./store/types.js";

let cachedRouter: ReturnType<typeof createRouter> | null = null;

function getRouter(): ReturnType<typeof createRouter> {
  if (cachedRouter) {
    return cachedRouter;
  }

  const storeMode =
    process.env.STORE_MODE === "memory" ? "memory" : "dynamodb";
  const tableName = process.env.REPORTS_TABLE_NAME ?? "pr-proof-reports";
  const apiKey = process.env.PR_PROOF_API_KEY ?? "";
  const allowedOrigin = process.env.ALLOWED_ORIGIN ?? "*";

  const store: ReportStore =
    storeMode === "memory"
      ? new MemoryReportStore()
      : new DynamoReportStore(tableName);

  cachedRouter = createRouter({
    store,
    apiKey,
    allowedOrigin,
    storeMode,
  });

  return cachedRouter;
}

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const router = getRouter();
  const body =
    event.body && event.isBase64Encoded
      ? Buffer.from(event.body, "base64").toString("utf8")
      : event.body;

  const response = await router.handle({
    method: event.requestContext.http.method,
    path: event.rawPath,
    headers: event.headers ?? {},
    query: event.queryStringParameters ?? {},
    body,
  });

  return {
    statusCode: response.statusCode,
    headers: response.headers,
    body: response.body,
  };
}
