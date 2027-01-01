/**
 * Shared plumbing for API route handlers: no-store JSON responses, same-origin CSRF guard,
 * per-IP rate limiting, body parsing, and safe error helpers.
 * Logs never include passwords, tokens, session cookies, or user financial payloads.
 */
const NO_STORE = { "Cache-Control": "no-store" };

export const json = (body: unknown, status = 200, extraHeaders?: HeadersInit) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...(extraHeaders ?? {}) } });

/** State-changing browser calls must come from this site's own origin (supports reverse proxies). */
export function sameOrigin(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = req.headers.get("origin");
  if (!origin) return true;
  if (origin === new URL(req.url).origin) return true;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(/:$/, "");
  return !!host && origin === `${proto}://${host}`;
}

export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
}

/**
 * Bounded in-memory per-IP rate limiter protecting auth, AI, sync, and billing endpoints.
 * For multi-region high-scale deployments, can be fronted by Vercel WAF / Upstash Redis.
 */
const hits = new Map<string, { n: number; since: number }>();

export function limited(req: Request, bucket: string, max: number, windowMs = 10 * 60_000, now = Date.now()): boolean {
  const ip = clientIp(req);
  const key = `${bucket}|${ip}`;
  const h = hits.get(key);
  if (!h || now - h.since > windowMs) {
    if (hits.size >= 5000) hits.clear();
    hits.set(key, { n: 1, since: now });
    return false;
  }
  return ++h.n > max;
}

export const _resetLimits = () => hits.clear();

export async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const j = await req.json();
    return j && typeof j === "object" ? (j as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const reqId = (v: unknown) => (typeof v === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(v) ? v : crypto.randomUUID());

export function appOrigin(req: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\//i.test(configured)) return configured;
  return new URL(req.url).origin;
}
