/**
 * Multi-currency FX conversion engine.
 * Rates are expressed as units per 1 USD (e.g. USD = 1, CAD = 1.39, CNY = 7.25).
 * Includes resilient baseline rates so offline / local-first use always works, and merges
 * cleanly with live rates fetched via /api/fx or user overrides stored in State.fxRates.
 */
import type { CurrencyCode, FxRates } from "./types";

export const BASE_FX_PER_USD: Record<CurrencyCode, number> = {
  USD: 1,
  CAD: 1.40,
  CNY: 7.25,
  HKD: 7.78,
  TWD: 32.5,
  EUR: 0.94,
  GBP: 0.79,
  AUD: 1.56,
  SGD: 1.35,
  JPY: 154,
};

export const FX_CODES: CurrencyCode[] = ["CAD", "USD", "CNY", "HKD", "TWD", "EUR", "GBP", "AUD", "SGD", "JPY"];

const r2 = (x: number) => Math.round(x * 100) / 100;

export function rateFor(code: CurrencyCode | undefined, custom?: FxRates): number {
  const c = code ?? "CAD";
  const v = custom?.[c];
  if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
  return BASE_FX_PER_USD[c] ?? 1;
}

/** Convert an amount from `from` currency into `to` currency. Identity fast-path preserves exact value. */
export function convert(amount: number, from: CurrencyCode | undefined, to: CurrencyCode | undefined, custom?: FxRates): number {
  if (!Number.isFinite(amount)) return 0;
  const f = from ?? "CAD";
  const t = to ?? "CAD";
  if (f === t) return r2(amount);
  const rf = rateFor(f, custom);
  const rt = rateFor(t, custom);
  const out = (amount / rf) * rt;
  return t === "JPY" ? Math.round(out) : r2(out);
}

/** Direct pair rate: 1 unit of `from` = X units of `to`. */
export function pairRate(from: CurrencyCode, to: CurrencyCode, custom?: FxRates): number {
  if (from === to) return 1;
  return rateFor(to, custom) / rateFor(from, custom);
}

/** Merge incoming rates (e.g. from /api/fx) with validated positive numbers only. */
export function cleanRates(input: unknown): FxRates {
  if (!input || typeof input !== "object") return {};
  const out: FxRates = {};
  for (const code of FX_CODES) {
    const v = (input as Record<string, unknown>)[code];
    if (typeof v === "number" && Number.isFinite(v) && v > 0 && v < 100_000) out[code] = v;
  }
  return out;
}
