# Cashcast v1.0

**Know how much you can safely spend today.** Cashcast turns your balances, paydays, bills, and everyday spending into one honest daily allowance and a 30-to-90-day cashflow weather forecast (`Sunny`, `Cloudy`, `Rain`, `Storm`).

Bilingual (English & 简体中文) · PWA installable & offline-capable · Local-first Free tier · Pro multi-currency FX, encrypted cloud sync, 90-day forecast & zero-hallucination AI Cashflow Advisor.

> A cash-flow calculator, not financial, tax, or legal advice.

## What's in v1.0 (Commercial Release)

### Core Local-First Cashflow Engine (Free Forever)
- **30-second Quick Start** (4 questions + currency picker) or **Instant Browser-Side Import** (.csv, .xlsx, pasted bank text).
- **Supported Statements**: WeChat Pay (`.xlsx`/`.csv`), Alipay (GBK `.csv`), Canadian banks (RBC, TD, BMO, CIBC, Scotiabank, Tangerine, Simplii, EQ Bank, Wealthsimple), US & global banks (Chase, Bank of America, Amex, Capital One, Wise, Revolut), and Chinese banks (CMB 招商银行, ICBC 工商银行), plus manual column mapping.
- **Smart Incremental Import Merge**: Re-importing statements matches existing recurring items, detects price hikes, preserves cancelled subscriptions & manual entries, and deduplicates categorized spending entries.
- **Daily Multi-Entry Categorized Logging**: Log multiple expenses per day across 9 categories with optional notes, instant quick-tap amounts, or balance correction.
- **30-Day Weather Forecast & “Can I Spend?”**: Interactive drag-and-drop purchase simulator, 7-day warnings naming the culprit bill, dry-day streaks, and full daily ledger.
- **Goals & Subscription Graveyard**: Savings targets, payday surplus nudges, yearly subscription cost & official cancellation help links.

### Cashcast Pro (Freemium SaaS via Stripe)
- **Multi-Account Wallets & Real Multi-Currency FX**: Combine checking, savings, credit cards, WeChat Pay, Alipay, and cash across 10 currencies with live server-cached FX conversion (`/api/fx`).
- **90-Day Extended Forecast & Full 30-Day Analytics**: Projected balance trajectory curve, monthly net/savings rate/runway KPIs, and category spending breakdown.
- **Multi-Device Cloud Sync + Optional Zero-Knowledge E2EE**: Automatic conflict-free sync across phone & desktop with optimistic revision locking (`PUT /api/sync`), plus optional client-side AES-GCM-256 encryption (PBKDF2-SHA256) using a user passphrase.
- **Zero-Hallucination AI Cashflow Advisor**: Three modes — *Cashflow Health Check*, *Can I Afford This?*, and *Optimize Bills & Savings*. Every number is computed deterministically in `src/lib/advisor.ts`; Gemini (`src/server/advisor.ts`) only phrases the explanation and any hallucinated number is discarded in favor of deterministic templates.
- **Bill & Payday Calendar Export (`.ics`)**: One-click RFC 5545 calendar export with 2-day bill reminders for Apple & Google Calendar.

### Commercial Storefront & Compliance
- **Brand Landing Page** (`/`), **Interactive Pricing Page** (`/pricing` with Monthly/Annual toggle, 7-day free trial, Stripe Checkout & Billing Portal), dynamic **OpenGraph Image** (`/opengraph-image`), `sitemap.xml`, `robots.txt`, and `/llms.txt`.
- **Full Bilingual Legal Pages**: `/privacy`, `/terms`, and `/refund` (14-day money-back guarantee).

## Local Development

```bash
npm install
cp .env.example .env.local
npm run dev      # http://localhost:3000
```

Without `DATABASE_URL`, Cashcast stores dev auth/sync/usage data locally in `.cashcast-data/db.json`. Without `GEMINI_API_KEY`, the AI Cashflow Advisor seamlessly uses deterministic bilingual templates.

## Production Deployment Checklist (Vercel / Node 22+)

Set these server-only environment variables in your hosting dashboard:

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | Yes | Canonical URL (e.g. `https://cashcast.app`) for SEO, OG image & Stripe redirects |
| `SESSION_SECRET` | Yes | 32+ byte random hex string (`openssl rand -hex 32`) for HMAC session cookies |
| `DATABASE_URL` | Yes (Prod) | PostgreSQL connection string (Neon / Supabase / Vercel Postgres / Railway); tables auto-bootstrap on first request |
| `STRIPE_SECRET_KEY` | For Pro | Stripe secret key (`sk_live_...` or `sk_test_...`) |
| `STRIPE_WEBHOOK_SECRET` | For Pro | Stripe webhook signing secret (`whsec_...`) pointing to `POST /api/billing/webhook` |
| `STRIPE_PRICE_PRO_MONTHLY` | For Pro | Stripe recurring monthly Price ID (`price_...`) |
| `STRIPE_PRICE_PRO_ANNUAL` | For Pro | Stripe recurring annual Price ID (`price_...`) |
| `GEMINI_API_KEY` | Optional | Google AI Studio key for Gemini AI wording (falls back cleanly to templates) |

Configure Stripe Webhook events to send to `https://<your-domain>/api/billing/webhook`:
- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.payment_failed`

## Verification & Tests

```bash
npm run check          # Unit tests + production build + TypeScript check
npm test               # Unit tests (forecast, assistant, CSV/wallets, FX, analytics, merge, E2EE, ICS, auth, DB, Stripe, Gemini guardrails)
npm run e2e            # Playwright mobile & desktop E2E suite
npm run e2e:commercial # End-to-end commercial API verification (auth, Stripe webhook, sync conflict, AI advisor, SEO)
```

MIT licensed.
