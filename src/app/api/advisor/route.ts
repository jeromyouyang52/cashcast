/**
 * Cashcast AI Cashflow Advisor endpoint.
 * Receives strictly aggregated deterministic AdvisorFacts (never raw bank statements or account numbers),
 * checks plan quota, asks Gemini for warm phrasing with strict numeric guardrails, and guarantees
 * instant deterministic template output whenever Gemini is off, rate-limited, or fails validation.
 */
import { templateAdvice, type AdvisorFacts, type AdvisorMode } from "@/lib/advisor";
import { limitsFor } from "@/lib/plans";
import type { Lang } from "@/lib/ui";
import { aiAdvise } from "@/server/advisor";
import { getSessionUser } from "@/server/auth";
import { db } from "@/server/db";
import { geminiConfig } from "@/server/gemini";
import { body, clientIp, json, limited, sameOrigin } from "@/server/route";

const MODES = new Set<AdvisorMode>(["diagnose", "afford", "optimize"]);
const monthKey = () => new Date().toISOString().slice(0, 7);

function isValidFacts(x: unknown): x is AdvisorFacts {
  if (!x || typeof x !== "object") return false;
  const f = x as Partial<AdvisorFacts>;
  const n = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  return (
    typeof f.currency === "string" &&
    typeof f.today === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(f.today) &&
    n(f.liquidBalance) &&
    n(f.safetyLine) &&
    n(f.dailyAllowance) &&
    n(f.leftToday) &&
    n(f.dailyUsual)
  );
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "CROSS_ORIGIN" }, 403);
  if (limited(req, "advisor", 40)) return json({ error: "RATE_LIMITED" }, 429);

  const b = await body(req);
  const mode: AdvisorMode = MODES.has(b.mode as AdvisorMode) ? (b.mode as AdvisorMode) : "diagnose";
  const lang: Lang = b.lang === "zh" ? "zh" : "en";
  if (!isValidFacts(b.facts)) return json({ error: "BAD_FACTS" }, 400);

  const user = await getSessionUser(req);
  const plan = user?.plan ?? "free";
  const limit = limitsFor(plan).aiMonthlyQuota;
  const usageKey = user ? `u:${user.id}` : `ip:${clientIp(req)}`;
  const month = monthKey();
  const used = await db().getAiUsage(usageKey, month);

  const fallback = templateAdvice(b.facts, mode, lang);

  if (used >= limit) {
    return json({
      ...fallback,
      quotaExceeded: true,
      quota: { used, limit, plan },
    });
  }

  const g = geminiConfig();
  if (!g) {
    return json({
      ...fallback,
      quota: { used, limit, plan },
    });
  }

  const ai = await aiAdvise(g, b.facts, mode, lang);
  if (!ai) {
    return json({
      ...fallback,
      quota: { used, limit, plan },
    });
  }

  const nextUsed = await db().incrementAiUsage(usageKey, month);
  return json({
    source: "gemini",
    mode,
    headline: ai.headline,
    bullets: ai.bullets,
    ...(b.facts.afford ? { verdict: b.facts.afford.verdict } : {}),
    quota: { used: nextUsed, limit, plan },
  });
}
