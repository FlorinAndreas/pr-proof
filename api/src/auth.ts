import { createHash, timingSafeEqual } from "node:crypto";

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function extractApiKey(headers: Record<string, string | undefined>): string | undefined {
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (lower === "x-api-key" && value) {
      return value.trim();
    }
    if (lower === "authorization" && value) {
      const match = /^Bearer\s+(.+)$/i.exec(value.trim());
      if (match?.[1]) {
        return match[1].trim();
      }
    }
  }
  return undefined;
}

export function verifyApiKey(
  headers: Record<string, string | undefined>,
  expectedKey: string,
): boolean {
  if (!expectedKey) {
    return false;
  }
  const provided = extractApiKey(headers);
  if (!provided) {
    return false;
  }
  return timingSafeEqual(sha256(provided), sha256(expectedKey));
}
