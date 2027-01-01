export const dynamic = "force-static";

/** A plain map of Cashcast v1.0 for agents and developers. */
const BODY = `# Cashcast (v1.0)

Daily safe-to-spend money assistant and 30-to-90-day cashflow weather forecast.
Bilingual (English & Simplified Chinese). Local-first privacy for Free users; optional account,
encrypted multi-device cloud sync, multi-currency FX, 90-day forecast, and unlimited AI Cashflow Advisor for Pro.
Cashcast is a cash-flow calculator, not financial, tax, or legal advice.

## Pages
- /         Commercial landing page (for new visitors) + full PWA workspace (Today, Forecast, Insights & AI, Goals, Accounts, Subs, Settings)
- /pricing  Freemium vs Pro subscription plans (Monthly / Annual via Stripe Checkout, 7-day trial, 14-day refund guarantee)
- /privacy  Full bilingual privacy policy (local-first browser parsing, optional E2E cloud sync, AI summary data, Stripe)
- /terms    Bilingual terms of service & non-financial-advice disclaimer
- /refund   Bilingual 14-day refund & cancellation policy

## Core Engine
- Local browser parsing of CSV/XLSX/pasted statements: WeChat Pay, Alipay, Canadian banks (RBC, TD, BMO, CIBC, Scotiabank, Tangerine, Simplii, EQ Bank, Wealthsimple), US/global banks (Chase, Bank of America, Amex, Capital One, Wise, Revolut), and Chinese banks (CMB, ICBC).
- Multi-account wallets (checking, savings, credit, WeChat, Alipay, cash) with live USD-based FX conversion via /api/fx.
- Multi-entry categorized daily expense logging + 30-day category analytics + 30/90-day weather forecast (sunny, cloudy, rain, storm) + "Can I spend?" drag-and-drop simulation.
- Smart incremental bill import merge (deduplicates spending entries, updates prices, preserves cancelled subscriptions and manual entries).
- RFC 5545 .ics bill & payday calendar export.

## Zero-Hallucination AI Cashflow Advisor (/api/advisor)
- Three modes: diagnose (cashflow health), afford ("Can I afford this?"), optimize (subscriptions, price hikes, payday savings).
- Deterministic math computes every figure in src/lib/advisor.ts; Gemini only phrases wording and is strictly checked by numeric guardrails (numbersOk / acceptAdvice).

## Auth, Cloud Sync & Billing
- POST /api/auth/register, /api/auth/login, /api/auth/logout; GET & DELETE /api/auth/me (scrypt + HMAC HttpOnly cookies).
- GET & PUT /api/sync (optimistic revision locking + optional client-side PBKDF2/AES-GCM zero-knowledge encryption).
- GET /api/billing/status, POST /api/billing/checkout, POST /api/billing/portal, POST /api/billing/webhook (Stripe Checkout, Billing Portal, HMAC-verified webhooks).
- GET /api/fx (live FX rates cached server-side), GET /api/health.
`;

export function GET() {
  return new Response(BODY, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
