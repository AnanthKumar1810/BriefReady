import { isIP } from "node:net";

const WINDOW_MS = 10 * 60_000;
const REQUEST_LIMIT = 15;
const MAX_TRACKED_IPS = 10_000;

type RateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfter: number };

const requestsByIp = new Map<string, number[]>();
let nextCleanup = 0;

export function checkAnalyzeRateLimit(ip: string, now = Date.now()): RateLimitResult {
  const cutoff = now - WINDOW_MS;
  if (now >= nextCleanup) {
    for (const [key, hits] of requestsByIp) {
      if (hits[hits.length - 1] <= cutoff) requestsByIp.delete(key);
    }
    nextCleanup = now + 60_000;
  }

  const hits = (requestsByIp.get(ip) ?? []).filter((time) => time > cutoff);
  if (hits.length >= REQUEST_LIMIT) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((hits[0] - cutoff) / 1000)) };
  }
  if (!requestsByIp.has(ip) && requestsByIp.size >= MAX_TRACKED_IPS) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((nextCleanup - now) / 1000)) };
  }

  requestsByIp.set(ip, [...hits, now]);
  return { allowed: true };
}

export function getAnalyzeClientIp(headers: Headers): string {
  // Only trust forwarded addresses from the hosting platform. Local or unknown
  // deployments share a bucket rather than trusting a client-supplied header.
  if (process.env.VERCEL === "1") {
    const ip = (headers.get("x-vercel-forwarded-for") ?? headers.get("x-forwarded-for"))
      ?.split(",")[0].trim();
    if (ip && isIP(ip)) return ip;
  }
  return "unknown";
}
