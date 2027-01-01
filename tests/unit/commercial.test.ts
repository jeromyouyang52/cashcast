import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { computeAnalytics } from "@/lib/analytics";
import { parseCSV } from "@/lib/csv";
import { decryptPayload, encryptPayload, isEncryptedPayload } from "@/lib/e2ee";
import { BASE_FX_PER_USD, cleanRates, convert, pairRate } from "@/lib/fx";
import { buildBillsICS } from "@/lib/ics";
import { mergeCloudStates, mergeImportedState } from "@/lib/merge";
import { addSpendEntry, convertStateCurrency, correctBalance, effectiveBalance, emptyExtras, removeSpendEntry, syncBalanceFromAccounts } from "@/lib/model";
import type { State } from "@/lib/types";
import { hashPassword, signSession, verifyPassword, verifySession } from "@/server/auth";
import { _resetDb, db } from "@/server/db";
import { createBillingPortal, createCheckoutSession, stripeConfig, verifyStripeSignature } from "@/server/stripe";

const T = "2026-12-31";

const makeState = (p: Partial<State> = {}): State => ({
  v: 3,
  balance: 2000,
  safety: 300,
  daily: 40,
  items: [
    { id: "pay", name: "Payroll", amount: 2500, kind: "income", cadence: "biweekly", next: "2027-01-08", confidence: 1, on: true, seen: 3 },
    { id: "rent", name: "Rent", amount: -1200, kind: "bill", cadence: "monthly", next: "2027-01-05", confidence: 1, on: true, seen: 3 },
    { id: "netflix", name: "Netflix", amount: -16.49, kind: "sub", cadence: "monthly", next: "2027-01-12", confidence: 1, on: true, seen: 3 },
  ],
  extras: [],
  dryFrom: null,
  source: "manual",
  asOf: T,
  currency: "CAD",
  ...emptyExtras(),
  ...p,
});

describe("multi-currency FX & multi-account wallets", () => {
  it("converts accurately across currencies and preserves identity", () => {
    expect(convert(100, "CAD", "CAD")).toBe(100);
    expect(convert(100, "USD", "CAD", { USD: 1, CAD: 1.4 })).toBe(140);
    expect(convert(725, "CNY", "USD", { USD: 1, CNY: 7.25 })).toBe(100);
    expect(pairRate("USD", "CNY", { USD: 1, CNY: 7.2 })).toBeCloseTo(7.2, 4);
    expect(cleanRates({ USD: 1, CAD: -5, CNY: 7.25, JPY: 150 })).toEqual({ USD: 1, CNY: 7.25, JPY: 150 });
  });

  it("sums only forecast-included accounts converted to base currency", () => {
    const s = makeState({
      currency: "CAD",
      fxRates: { ...BASE_FX_PER_USD, USD: 1, CAD: 1.4, CNY: 7.0 },
      accounts: [
        { id: "a1", name: "TD Checking", type: "checking", balance: 1000, currency: "CAD", includeInForecast: true },
        { id: "a2", name: "WeChat Pay", type: "wechat", balance: 3500, currency: "CNY", includeInForecast: true }, // 3500 / 7 * 1.4 = 700 CAD
        { id: "a3", name: "Emergency Savings", type: "savings", balance: 5000, currency: "USD", includeInForecast: false },
      ],
    });
    expect(effectiveBalance(s)).toBe(1700);
    expect(syncBalanceFromAccounts(s).balance).toBe(1700);
    const analytics = computeAnalytics(syncBalanceFromAccounts(s), T);
    expect(analytics.liquidBalance).toBe(1700);
    expect(analytics.totalNetWorth).toBe(8700); // 1700 + 5000*1.4
  });

  it("converts full state when user switches base currency via FX", () => {
    const s = makeState({ currency: "USD", balance: 1000, safety: 200, daily: 50, fxRates: { USD: 1, CAD: 1.4 } });
    const cad = convertStateCurrency(s, "CAD");
    expect(cad.currency).toBe("CAD");
    expect(cad.balance).toBe(1400);
    expect(cad.safety).toBe(280);
    expect(cad.daily).toBe(70);
  });
});

describe("multi-entry categorized logging & analytics", () => {
  it("supports multiple entries per day, aggregates into checkins, and computes category breakdown", () => {
    let s = makeState();
    s = addSpendEntry(s, { date: T, amount: 12.5, category: "dining", note: "Lunch", source: "manual" });
    s = addSpendEntry(s, { date: T, amount: 45, category: "groceries", note: "FreshMart", source: "manual" });
    expect(s.entries).toHaveLength(2);
    expect(s.checkins.find((c) => c.date === T)?.spent).toBe(57.5);

    const an = computeAnalytics(s, T);
    expect(an.logged30Total).toBe(57.5);
    expect(an.categories[0]).toMatchObject({ category: "groceries", total: 45 });
    expect(an.categories[1]).toMatchObject({ category: "dining", total: 12.5 });

    const firstId = s.entries![0].id;
    s = removeSpendEntry(s, firstId);
    expect(s.checkins.find((c) => c.date === T)?.spent).toBe(45);
  });

  it("corrects balance cleanly preserving today's logged spending", () => {
    let s = addSpendEntry(makeState({ balance: 1000 }), { date: T, amount: 25, category: "transport", source: "manual" });
    s = correctBalance(s, 800, T);
    expect(s.balance).toBe(825);
    expect(s.asOf).toBe(T);
  });
});

describe("smart incremental import merge & multi-device cloud merge", () => {
  it("merges re-imported bills, records price hikes, preserves cancelled subs and deduplicates entries", () => {
    const existing = makeState({
      items: [
        { id: "netflix", name: "Netflix", amount: -16.49, kind: "sub", cadence: "monthly", next: "2027-01-12", confidence: 1, on: true, cancelled: true, seen: 3 },
        { id: "manual1", name: "Piano Lesson", amount: -80, kind: "bill", cadence: "monthly", next: "2027-01-15", confidence: 1, on: true, seen: 0 },
      ],
    });
    const incoming = makeState({
      balance: 2400,
      items: [
        { id: "n2", name: "Netflix", amount: -18.99, kind: "sub", cadence: "monthly", next: "2027-01-12", confidence: 1, on: true, seen: 4 },
        { id: "sp", name: "Spotify", amount: -12.99, kind: "sub", cadence: "monthly", next: "2027-01-20", confidence: 1, on: true, seen: 3 },
      ],
    });
    const txns = [
      { date: "2026-12-28", desc: "STARBUCKS #12", amount: -6.5 },
      { date: "2026-12-29", desc: "CORNER GROCER", amount: -42.0 },
    ];
    const m1 = mergeImportedState(existing, incoming, T, { mode: "merge", bankName: "TD" }, txns);
    const nf = m1.items.find((i) => i.name === "Netflix")!;
    expect(nf.cancelled).toBe(true);
    expect(nf.amount).toBe(-18.99);
    expect(nf.prev).toBe(-16.49);
    expect(m1.items.some((i) => i.name === "Piano Lesson")).toBe(true);
    expect(m1.items.some((i) => i.name === "Spotify")).toBe(true);
    expect(m1.entries).toHaveLength(2);

    // Re-importing the exact same transactions must not duplicate SpendEntries
    const m2 = mergeImportedState(m1, incoming, T, { mode: "merge", bankName: "TD" }, txns);
    expect(m2.entries).toHaveLength(2);
  });

  it("merges two offline devices without losing goals or entries", () => {
    const devA = addSpendEntry(makeState({ goals: [{ id: "g1", name: "Trip", target: 1000 }], updatedAt: 2000 }), {
      date: T,
      amount: 15,
      category: "dining",
      source: "manual",
    });
    const devB = addSpendEntry(makeState({ goals: [{ id: "g2", name: "Laptop", target: 2000 }], updatedAt: 1000 }), {
      date: "2026-12-30",
      amount: 30,
      category: "transport",
      source: "manual",
    });
    const merged = mergeCloudStates(devA, devB);
    expect(merged.goals.map((g) => g.id).sort()).toEqual(["g1", "g2"]);
    expect(merged.entries?.length).toBe(2);
  });

  it("recognizes newly added US/global bank CSV layouts (Chase)", () => {
    const chaseCsv = [
      "Transaction Date,Post Date,Description,Category,Type,Amount,Memo",
      "12/01/2026,12/02/2026,WHOLE FOODS MARKET,Groceries,Sale,-64.20,",
      "12/05/2026,12/06/2026,NETFLIX.COM,Entertainment,Sale,-15.49,",
      "12/15/2026,12/15/2026,ACME PAYROLL,Income,Deposit,2800.00,",
    ].join("\n");
    const parsed = parseCSV(chaseCsv);
    expect(parsed.bank).toBe("Chase");
    expect(parsed.txns).toHaveLength(3);
  });
});

describe("Zero-Knowledge E2EE & .ics calendar export", () => {
  it("encrypts and decrypts payloads with AES-GCM-256 and rejects wrong passphrases", async () => {
    const secret = JSON.stringify({ balance: 4321, note: "private" });
    const enc = await encryptPayload(secret, "my-strong-passphrase");
    expect(isEncryptedPayload(enc)).toBe(true);
    expect(enc).not.toContain("4321");
    expect(await decryptPayload(enc, "my-strong-passphrase")).toBe(secret);
    await expect(decryptPayload(enc, "wrong-passphrase")).rejects.toThrow();
  });

  it("exports valid RFC 5545 .ics calendar events with 2-day bill reminders", () => {
    const ics = buildBillsICS(makeState(), T, "en", 40);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("SUMMARY:Bill due: Rent");
    expect(ics).toContain("SUMMARY:Payday: Payroll");
    expect(ics).toContain("TRIGGER:-P2D");
    expect(ics).toContain("END:VCALENDAR");
  });
});

describe("Auth, Local DB persistence, Optimistic Sync & Stripe Billing", () => {
  it("hashes passwords with scrypt and verifies signed session cookies", () => {
    const hash = hashPassword("correct horse battery staple");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("correct horse battery staple", hash)).toBe(true);
    expect(verifyPassword("wrong password", hash)).toBe(false);

    const token = signSession("user-123", 1000, { SESSION_SECRET: "super-secret-key-for-testing-12345" });
    expect(verifySession(token, 1500, { SESSION_SECRET: "super-secret-key-for-testing-12345" })).toBe("user-123");
    expect(verifySession(token + "x", 1500, { SESSION_SECRET: "super-secret-key-for-testing-12345" })).toBeNull();
    expect(verifySession(token, 1000 + 31 * 86400, { SESSION_SECRET: "super-secret-key-for-testing-12345" })).toBeNull();
  });

  it("persists users, enforces optimistic sync revisions, tracks AI usage and deduplicates webhooks", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "cashcast-db-"));
    try {
      _resetDb();
      const store = db({ CASHCAST_DATA_FILE: path.join(dir, "db.json") });
      const u = await store.createUser("Founder@Example.com", hashPassword("password123"));
      expect(u.email).toBe("founder@example.com");
      expect(u.plan).toBe("free");

      await expect(store.createUser("founder@example.com", hashPassword("password123"))).rejects.toThrow("EMAIL_EXISTS");

      const updated = await store.updateUserBilling(u.id, { plan: "pro", stripeCustomerId: "cus_123", subscriptionStatus: "active" });
      expect(updated?.plan).toBe("pro");
      expect((await store.getUserByStripeCustomer("cus_123"))?.id).toBe(u.id);

      const p1 = await store.putSyncBlob(u.id, 0, '{"v":3}', false);
      expect(p1.ok).toBe(true);
      const conflict = await store.putSyncBlob(u.id, 0, '{"v":3,"stale":1}', false);
      expect(conflict.ok).toBe(false);
      if (!conflict.ok) expect(conflict.current.rev).toBe(1);

      expect(await store.incrementAiUsage(`u:${u.id}`, "2026-12")).toBe(1);
      expect(await store.incrementAiUsage(`u:${u.id}`, "2026-12")).toBe(2);
      expect(await store.getAiUsage(`u:${u.id}`, "2026-12")).toBe(2);

      expect(await store.claimWebhookEvent("evt_abc")).toBe(true);
      expect(await store.claimWebhookEvent("evt_abc")).toBe(false);

      await store.deleteUser(u.id);
      expect(await store.getUserById(u.id)).toBeNull();
    } finally {
      _resetDb();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("verifies Stripe HMAC-SHA256 webhook signatures and calls Checkout / Billing Portal safely", async () => {
    const secret = "whsec_test_123456";
    const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
    const ts = 1_700_000_000;
    const v1 = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
    expect(verifyStripeSignature(body, `t=${ts},v1=${v1}`, secret, ts + 60)).toBe(true);
    expect(verifyStripeSignature(body, `t=${ts},v1=${v1}`, secret, ts + 500)).toBe(false); // expired replay
    expect(verifyStripeSignature(body + "!", `t=${ts},v1=${v1}`, secret, ts + 60)).toBe(false); // tampered
    expect(verifyStripeSignature(body, `t=${ts},v1=${v1}`, "wrong_secret", ts + 60)).toBe(false);

    const cfg = stripeConfig({
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_PRICE_PRO_MONTHLY: "price_m",
      STRIPE_PRICE_PRO_ANNUAL: "price_a",
    })!;
    const mockFetch = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes("/checkout/sessions")) {
        return new Response(JSON.stringify({ id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" }), { status: 200 });
      }
      return new Response(JSON.stringify({ url: "https://billing.stripe.com/p/session/bps_1" }), { status: 200 });
    }) as unknown as typeof fetch;

    const cs = await createCheckoutSession(
      cfg,
      { userId: "u1", email: "a@b.com", priceId: "price_a", successUrl: "https://cashcast.app/?billing=success", cancelUrl: "https://cashcast.app/pricing", trialDays: 7 },
      mockFetch,
    );
    expect(cs.url).toContain("checkout.stripe.com");

    const bp = await createBillingPortal(cfg, { customerId: "cus_1", returnUrl: "https://cashcast.app/" }, mockFetch);
    expect(bp.url).toContain("billing.stripe.com");
  });
});
