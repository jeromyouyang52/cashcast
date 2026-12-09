/**
 * Shared plumbing for /api/paypal/*: config check, same-origin guard, error mapping.
 * Logs carry the route and PayPal's error name only, never bodies, amounts, ids or tokens.
 */
import { config, PayPalError, type Config } from "./paypal";

const NO_STORE = { "Cache-Control": "no-store" };
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });

/** State-changing calls must come from this site's own pages. */
export function sameOrigin(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = req.headers.get("origin");
  return !origin || origin === new URL(req.url).origin;
}

/**
 * Small per-instance limiter so a public demo URL can't be used to hammer the sandbox or drain the
 * free AI quota. Keyed by bucket + client IP; nothing else is kept, and the table is bounded.
 */
const hits = new Map<string, { n: number; since: number }>();
export function limited(req: Request, bucket: string, max: number, windowMs = 10 * 60_000, now = Date.now()): boolean {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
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

/** Writes per IP per 10 minutes across /api/paypal/* (test orders, captures, refunds). */
const WRITE_LIMIT = 30;

export async function handle(route: string, req: Request, fn: (c: Config) => Promise<unknown>, opts: { write?: boolean } = {}): Promise<Response> {
  if (opts.write && !sameOrigin(req)) return json({ error: "CROSS_ORIGIN" }, 403);
  if (opts.write && limited(req, "paypal-write", WRITE_LIMIT)) return json({ error: "RATE_LIMITED" }, 429);
  let c: Config | null;
  try {
    c = config();
  } catch {
    return json({ error: "LIVE_REFUSED" }, 400);
  }
  if (!c) return json({ error: "NOT_CONFIGURED" }, 503);
  try {
    return json(await fn(c));
  } catch (e) {
    if (e instanceof PayPalError) {
      console.error(`[paypal] ${route} ${e.status} ${e.code}`);
      return json({ error: e.code }, e.status >= 500 || e.status < 400 ? 502 : e.status);
    }
    console.error(`[paypal] ${route} unexpected`);
    return json({ error: "UNEXPECTED" }, 500);
  }
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const j = await req.json();
    return j && typeof j === "object" ? (j as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const reqId = (v: unknown) => (typeof v === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(v) ? v : crypto.randomUUID());
