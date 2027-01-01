/**
 * End-to-end verification of Cashcast v1.0 commercial backend APIs against a running server:
 *   - Auth register / login / session / logout / delete
 *   - Stripe Webhook HMAC signature verification, Pro upgrade, duplicate dedup
 *   - Pro Cloud Sync push / conflict (409) / pull
 *   - AI Cashflow Advisor modes & quota tracking
 *   - FX rates, Health, Pricing, Privacy, Terms, Refund, Sitemap, Robots, llms.txt, OG image
 */
import { createHmac } from "node:crypto";

const BASE = process.env.BASE ?? "http://localhost:3300";
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_e2e_test_secret";

let failed = 0;
const ok = (name, cond, extra = "") => {
  console.log(`${cond ? "✓" : "✗"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed++;
};

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      origin: BASE,
      "sec-fetch-site": "same-origin",
      ...(opts.body && !opts.raw ? { "content-type": "application/json" } : {}),
      ...(opts.headers ?? {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-json */
  }
  return { status: res.status, headers: res.headers, text, json };
}

// 1. Public pages & SEO routes
for (const route of ["/pricing", "/privacy", "/terms", "/refund", "/robots.txt", "/sitemap.xml", "/llms.txt", "/api/health", "/api/fx"]) {
  const r = await req(route);
  ok(`GET ${route} returns 200`, r.status === 200, `status=${r.status}`);
}
const health = await req("/api/health");
ok("health reports v1.0.0", health.json?.ok === true && health.json?.version === "1.0.0");
const fx = await req("/api/fx");
ok("FX returns USD, CAD, CNY rates", fx.json?.rates?.USD === 1 && fx.json?.rates?.CAD > 0 && fx.json?.rates?.CNY > 0);
const og = await fetch(`${BASE}/opengraph-image`);
ok("OG image returns PNG", og.status === 200 && (og.headers.get("content-type") ?? "").includes("image/png"));

// 2. Register + session cookie
const email = `e2e-${Date.now()}@example.com`;
const reg = await req("/api/auth/register", { method: "POST", body: JSON.stringify({ email, password: "strong-password-123" }) });
ok("POST /api/auth/register succeeds", reg.status === 201 && reg.json?.user?.email === email && reg.json?.user?.plan === "free", `status=${reg.status} body=${reg.text.slice(0, 120)}`);
if (!reg.json?.user?.id) process.exit(1);
const cookie = (reg.headers.get("set-cookie") ?? "").split(";")[0];
ok("HttpOnly session cookie issued", cookie.startsWith("cashcast_session="));

const me1 = await req("/api/auth/me", { headers: { cookie } });
ok("GET /api/auth/me returns signed-in Free user", me1.status === 200 && me1.json?.user?.email === email && me1.json?.plan === "free");

// 3. Free user blocked from cloud sync
const freeSync = await req("/api/sync", { headers: { cookie } });
ok("Free user gets 403 PRO_REQUIRED on /api/sync", freeSync.status === 403 && freeSync.json?.error === "PRO_REQUIRED");

// 4. Signed Stripe Webhook upgrades user to Pro + rejects forged signature + deduplicates event
const userId = reg.json.user.id;
const evt = JSON.stringify({
  id: `evt_e2e_${Date.now()}`,
  type: "checkout.session.completed",
  data: { object: { id: "cs_1", customer: "cus_e2e_1", subscription: "sub_e2e_1", client_reference_id: userId, metadata: { userId } } },
});
const ts = Math.floor(Date.now() / 1000);
const sig = `t=${ts},v1=${createHmac("sha256", WEBHOOK_SECRET).update(`${ts}.${evt}`).digest("hex")}`;

const badWh = await req("/api/billing/webhook", { method: "POST", raw: true, body: evt, headers: { "stripe-signature": "t=1,v1=deadbeef" } });
ok("forged Stripe webhook rejected with 400", badWh.status === 400);

const goodWh = await req("/api/billing/webhook", { method: "POST", raw: true, body: evt, headers: { "stripe-signature": sig } });
ok("valid Stripe webhook upgrades user", goodWh.status === 200 && goodWh.json?.received === true);

const dupWh = await req("/api/billing/webhook", { method: "POST", raw: true, body: evt, headers: { "stripe-signature": sig } });
ok("duplicate Stripe webhook deduplicated", dupWh.status === 200 && dupWh.json?.duplicate === true);

const me2 = await req("/api/auth/me", { headers: { cookie } });
ok("user is now Pro after webhook", me2.json?.plan === "pro" && me2.json?.user?.hasBillingPortal === true);

// 5. Pro Cloud Sync: push → conflict → pull
const samplePayload = JSON.stringify({
  v: 3,
  balance: 2500,
  safety: 400,
  daily: 45,
  items: [],
  extras: [],
  dryFrom: null,
  source: "manual",
  asOf: "2026-12-31",
  checkins: [],
  entries: [],
  goals: [{ id: "g1", name: "Emergency", target: 3000 }],
  saves: [],
  savePct: 0.5,
  notes: [],
  dismissed: [],
  currency: "CAD",
});
const push1 = await req("/api/sync", { method: "PUT", headers: { cookie }, body: JSON.stringify({ rev: 0, encrypted: false, payload: samplePayload }) });
ok("Pro cloud sync push rev 0 → 1 succeeds", push1.status === 200 && push1.json?.rev === 1);

const conflict = await req("/api/sync", { method: "PUT", headers: { cookie }, body: JSON.stringify({ rev: 0, encrypted: false, payload: samplePayload }) });
ok("stale sync push returns 409 CONFLICT with current snapshot", conflict.status === 409 && conflict.json?.current?.rev === 1);

const pull = await req("/api/sync", { headers: { cookie } });
ok("cloud sync pull returns saved payload", pull.status === 200 && pull.json?.rev === 1 && pull.json?.payload === samplePayload);

// 6. AI Cashflow Advisor endpoint
const adv = await req("/api/advisor", {
  method: "POST",
  headers: { cookie },
  body: JSON.stringify({
    mode: "diagnose",
    lang: "zh",
    facts: {
      currency: "CAD",
      today: "2026-12-31",
      liquidBalance: 2500,
      safetyLine: 400,
      dailyAllowance: 80,
      leftToday: 80,
      dailyUsual: 45,
      nextPayday: "2027-01-15",
      daysToPayday: 15,
      shortfall: 0,
      lowestBalance30: 1100,
      lowestDate30: "2027-01-14",
      wetDays30: 0,
      sunnyDays30: 30,
      monthlyIncome: 5000,
      monthlyBills: 1500,
      monthlySubs: 50,
      monthlyEveryday: 1350,
      monthlyNet: 2100,
      savingsRate: 42,
      runwayDays: 26,
      activeSubCount: 2,
      yearlySubsTotal: 600,
    },
  }),
});
ok("POST /api/advisor returns structured advice + Pro quota", adv.status === 200 && typeof adv.json?.headline === "string" && adv.json?.quota?.plan === "pro");

// 7. Permanent account deletion (GDPR)
const del = await req("/api/auth/me", { method: "DELETE", headers: { cookie } });
ok("DELETE /api/auth/me permanently removes cloud account", del.status === 200 && del.json?.deleted === true);

const me3 = await req("/api/auth/me", { headers: { cookie } });
ok("deleted user session no longer authenticates", me3.json?.user === null);

console.log(failed ? `\n${failed} failed` : "\nall commercial checks passed");
process.exit(failed ? 1 : 0);
