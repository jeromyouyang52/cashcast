/**
 * Zero-dependency Stripe REST API client + authentic HMAC-SHA256 webhook verifier.
 *
 * Server env vars (never exposed to browser):
 *   STRIPE_SECRET_KEY          sk_test_... or sk_live_...
 *   STRIPE_WEBHOOK_SECRET      whsec_...
 *   STRIPE_PRICE_PRO_MONTHLY   price_...
 *   STRIPE_PRICE_PRO_ANNUAL    price_...
 *   STRIPE_API_BASE            (test-only localhost override)
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { BillingCycle } from "@/lib/plans";

export const STRIPE_API = "https://api.stripe.com";
const LOCAL_MOCK = /^http:\/\/(127\.0\.0\.1|localhost)(:\d{2,5})?$/;

export class StripeError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

export interface StripeConfig {
  secretKey: string;
  webhookSecret?: string;
  priceMonthly?: string;
  priceAnnual?: string;
  base: string;
}

type Env = Record<string, string | undefined>;

export function stripeConfig(env: Env = process.env): StripeConfig | null {
  const secretKey = env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) return null;
  const override = env.STRIPE_API_BASE?.trim();
  if (override && !LOCAL_MOCK.test(override)) {
    throw new StripeError(400, "INVALID_STRIPE_BASE");
  }
  return {
    secretKey,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET?.trim() || undefined,
    priceMonthly: env.STRIPE_PRICE_PRO_MONTHLY?.trim() || undefined,
    priceAnnual: env.STRIPE_PRICE_PRO_ANNUAL?.trim() || undefined,
    base: override || STRIPE_API,
  };
}

export function priceIdFor(cfg: StripeConfig, cycle: BillingCycle): string | null {
  return cycle === "annual" ? cfg.priceAnnual ?? null : cfg.priceMonthly ?? null;
}

type Fetch = typeof fetch;

async function stripePost<T>(cfg: StripeConfig, path: string, params: Record<string, string>, f: Fetch = fetch, idempotencyKey?: string): Promise<T> {
  const body = new URLSearchParams(params).toString();
  const res = await f(`${cfg.base}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await res.json().catch(() => ({}))) as { error?: { code?: string; type?: string } } & T;
  if (!res.ok) {
    const code = j.error?.code || j.error?.type || `STRIPE_${res.status}`;
    throw new StripeError(res.status >= 500 ? 502 : res.status, String(code).slice(0, 60));
  }
  return j;
}

export async function createCheckoutSession(
  cfg: StripeConfig,
  opts: {
    userId: string;
    email: string;
    customerId?: string | null;
    priceId: string;
    successUrl: string;
    cancelUrl: string;
    trialDays?: number;
    idempotencyKey?: string;
  },
  f: Fetch = fetch,
): Promise<{ id: string; url: string }> {
  const params: Record<string, string> = {
    mode: "subscription",
    "line_items[0][price]": opts.priceId,
    "line_items[0][quantity]": "1",
    success_url: opts.successUrl,
    cancel_url: opts.cancelUrl,
    client_reference_id: opts.userId,
    allow_promotion_codes: "true",
    "metadata[userId]": opts.userId,
    "subscription_data[metadata][userId]": opts.userId,
  };
  if (opts.customerId) params.customer = opts.customerId;
  else params.customer_email = opts.email;
  if (opts.trialDays && opts.trialDays > 0 && !opts.customerId) {
    params["subscription_data[trial_period_days]"] = String(opts.trialDays);
  }

  const j = await stripePost<{ id?: string; url?: string }>(cfg, "/v1/checkout/sessions", params, f, opts.idempotencyKey);
  if (!j.id || !j.url) throw new StripeError(502, "NO_CHECKOUT_URL");
  const u = new URL(j.url);
  if (!(u.hostname === "checkout.stripe.com" || LOCAL_MOCK.test(u.origin))) {
    throw new StripeError(502, "UNTRUSTED_CHECKOUT_URL");
  }
  return { id: j.id, url: j.url };
}

export async function createBillingPortal(
  cfg: StripeConfig,
  opts: { customerId: string; returnUrl: string },
  f: Fetch = fetch,
): Promise<{ url: string }> {
  const j = await stripePost<{ url?: string }>(
    cfg,
    "/v1/billing_portal/sessions",
    { customer: opts.customerId, return_url: opts.returnUrl },
    f,
  );
  if (!j.url) throw new StripeError(502, "NO_PORTAL_URL");
  const u = new URL(j.url);
  if (!(u.hostname === "billing.stripe.com" || LOCAL_MOCK.test(u.origin))) {
    throw new StripeError(502, "UNTRUSTED_PORTAL_URL");
  }
  return { url: j.url };
}

/**
 * Verify Stripe-Signature header (`t=<timestamp>,v1=<hex_hmac>`).
 * Rejects replays outside `toleranceSec` (default 300s) and uses timing-safe comparison.
 */
export function verifyStripeSignature(
  rawBody: string,
  sigHeader: string | null | undefined,
  webhookSecret: string,
  nowSec = Math.floor(Date.now() / 1000),
  toleranceSec = 300,
): boolean {
  if (!sigHeader || !webhookSecret) return false;
  let timestamp = "";
  const v1s: string[] = [];
  for (const part of sigHeader.split(",")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === "t") timestamp = v;
    else if (k === "v1") v1s.push(v);
  }
  const ts = Number(timestamp);
  if (!timestamp || !Number.isFinite(ts) || Math.abs(nowSec - ts) > toleranceSec || v1s.length === 0) return false;

  const expected = createHmac("sha256", webhookSecret).update(`${timestamp}.${rawBody}`).digest("hex");
  const expBuf = Buffer.from(expected, "utf8");
  return v1s.some((sig) => {
    const b = Buffer.from(sig, "utf8");
    return b.length === expBuf.length && timingSafeEqual(b, expBuf);
  });
}
