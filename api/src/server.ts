import { createServer, type IncomingMessage } from "node:http";
import { createRouter } from "./router.js";
import { createSeedReports } from "./seed.js";
import { MemoryReportStore } from "./store/memoryStore.js";

const MAX_BODY_BYTES = 1024 * 1024;

async function readBody(req: IncomingMessage): Promise<string | undefined> {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return undefined;
  }

  return await new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;

    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      resolve(Buffer.concat(chunks).toString("utf8"));
    });

    req.on("error", reject);
  });
}

function startLocalServer(): void {
  const port = Number(process.env.PORT ?? "4000");
  const apiKey = process.env.PR_PROOF_API_KEY ?? "dev-local-key";
  const allowedOrigin = process.env.ALLOWED_ORIGIN ?? "*";
  const seedEnabled = process.env.SEED_DEMO_DATA !== "false";

  const store = new MemoryReportStore(seedEnabled ? createSeedReports() : []);
  const router = createRouter({
    store,
    apiKey,
    allowedOrigin,
    storeMode: "memory",
  });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://localhost:${port}`);
    const query: Record<string, string | undefined> = {};
    for (const [k, v] of url.searchParams.entries()) {
      query[k] = v;
    }

    const headers: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      headers[k] = Array.isArray(v) ? v.join(",") : v;
    }

    let body: string | undefined;
    try {
      body = await readBody(req);
    } catch {
      res.writeHead(413, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Payload too large" }));
      return;
    }

    const response = await router.handle({
      method: req.method ?? "GET",
      path: url.pathname,
      headers,
      query,
      body,
    });

    res.writeHead(response.statusCode, response.headers);
    res.end(response.body);
  });

  server.listen(port, () => {
    console.log(`pr-proof local API listening on http://localhost:${port}`);
    console.log(`  Store: in-memory (${seedEnabled ? "seeded with demo reports" : "empty"})`);
    console.log(`  API Key: ${apiKey} (override with PR_PROOF_API_KEY)`);
    console.log("  Routes: GET /health, POST /reports, GET /repos, GET /repos/:owner/:repo/reports");
  });
}

startLocalServer();
