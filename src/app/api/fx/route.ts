/**
 * Live FX rates endpoint (per 1 USD) with 6-hour server cache and instant static fallback.
 * Runs server-side so the browser keeps strict `connect-src 'self'` with zero third-party calls.
 */
import { BASE_FX_PER_USD, cleanRates, FX_CODES } from "@/lib/fx";
import type { FxRates } from "@/lib/types";

const CACHE_MS = 6 * 60 * 60_000;
let cached: { rates: Record<string, number>; updatedAt: string; source: "live" | "fallback"; at: number } | null = null;

async function fetchLive(): Promise<FxRates | null> {
  try {
    const symbols = FX_CODES.filter((c) => c !== "USD").join(",");
    const res = await fetch(`https://api.frankfurter.dev/v1/latest?base=USD&symbols=${symbols}`, {
      signal: AbortSignal.timeout(4500),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { rates?: Record<string, number> };
    return cleanRates({ USD: 1, ...(j.rates ?? {}) });
  } catch {
    return null;
  }
}

export async function GET() {
  const now = Date.now();
  if (cached && now - cached.at < CACHE_MS) {
    return Response.json(
      { rates: cached.rates, updatedAt: cached.updatedAt, source: cached.source },
      { headers: { "Cache-Control": "public, max-age=3600" } },
    );
  }
  const live = await fetchLive();
  const merged: Record<string, number> = { ...BASE_FX_PER_USD, ...(live ?? {}) };
  const source: "live" | "fallback" = live && Object.keys(live).length >= 5 ? "live" : "fallback";
  const updatedAt = new Date().toISOString();
  cached = { rates: merged, updatedAt, source, at: now };
  return Response.json({ rates: merged, updatedAt, source }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
