/**
 * Cashcast AI Cashflow Advisor — deterministic fact builder, instant bilingual templates,
 * and zero-hallucination numeric guardrails.
 *
 * Every monetary figure, date, and day-count is computed deterministically here from State.
 * Gemini (src/server/advisor.ts) may only phrase the insights in warmer language; any response
 * that invents a number not present in `knownAdvisorNumbers(facts)` is rejected and replaced
 * by `templateAdvice(facts, mode, lang)`.
 */
import { computeAnalytics } from "./analytics";
import { diffDays } from "./dates";
import { changed } from "./forecast";
import { allowance, effectiveDaily, effectiveItems, project, savingsPlan, uid } from "./model";
import type { PlanTier } from "./plans";
import type { CurrencyCode, Extra, ISODate, SpendCategory, State, Weather } from "./types";
import { cashIn, dateLong, PER_YEAR, SPEND_CATEGORIES, WEATHER, type Lang } from "./ui";

export type AdvisorMode = "diagnose" | "afford" | "optimize";
export type AffordVerdict = "comfortable" | "caution" | "tight" | "avoid";

export interface AffordQuery {
  label: string;
  amount: number;
  date: ISODate;
}

export interface AffordFacts {
  label: string;
  amount: number;
  date: ISODate;
  verdict: AffordVerdict;
  daysChanged: number;
  firstChangedDate?: ISODate;
  firstChangedTo?: Weather;
  newLowestBalance: number;
  newDailyAllowance: number;
  daysOfSpending: number;
  safeAfterPayday: boolean;
}

export interface AdvisorFacts {
  currency: CurrencyCode;
  today: ISODate;
  liquidBalance: number;
  safetyLine: number;
  dailyAllowance: number;
  leftToday: number;
  dailyUsual: number;
  nextPayday: ISODate | null;
  daysToPayday: number;
  shortfall: number;
  postponeLabel?: string;
  postponeAmount?: number;
  postponeDate?: ISODate;
  lowestBalance30: number;
  lowestDate30: ISODate;
  wetDays30: number;
  sunnyDays30: number;
  monthlyIncome: number;
  monthlyBills: number;
  monthlySubs: number;
  monthlyEveryday: number;
  monthlyNet: number;
  savingsRate: number;
  runwayDays: number;
  paydaySuggest?: number;
  paydaySurplus?: number;
  topCategory?: SpendCategory;
  topCategoryTotal?: number;
  topSubName?: string;
  topSubYearly?: number;
  activeSubCount: number;
  yearlySubsTotal: number;
  hikeName?: string;
  hikePerYear?: number;
  afford?: AffordFacts;
}

export interface AdvisorResult {
  source: "gemini" | "template";
  mode: AdvisorMode;
  headline: string;
  bullets: string[];
  verdict?: AffordVerdict;
  quota?: { used: number; limit: number; plan: PlanTier };
}

const r2 = (x: number) => Math.round(x * 100) / 100;

export function buildAdvisorFacts(state: State, today: ISODate, affordQuery?: AffordQuery): AdvisorFacts {
  const currency: CurrencyCode = state.currency ?? "CAD";
  const a = allowance(state, today);
  const dailyUsual = effectiveDaily(state, today);
  const plan = savingsPlan(state, today);
  const analytics = computeAnalytics(state, today);
  const daysToPayday = a.hasPay ? Math.max(1, diffDays(today, a.until)) : 30;

  const subs = effectiveItems(state).filter((i) => i.kind === "sub" && i.on && !i.cancelled);
  const subYearlies = subs
    .map((s) => ({ name: s.name, yearly: r2(Math.abs(s.amount) * PER_YEAR[s.cadence]) }))
    .sort((x, y) => y.yearly - x.yearly);
  const yearlySubsTotal = r2(subYearlies.reduce((s, x) => s + x.yearly, 0));

  const hike = state.notes.find((n) => n.kind === "hike");
  const topCat = analytics.categories[0];

  let afford: AffordFacts | undefined;
  if (affordQuery && Number.isFinite(affordQuery.amount) && affordQuery.amount > 0) {
    const cleanAmount = r2(Math.abs(affordQuery.amount));
    const date = /^\d{4}-\d{2}-\d{2}$/.test(affordQuery.date) && affordQuery.date >= today ? affordQuery.date : today;
    const before = project(state, today);
    const trialExtra: Extra = { id: `trial-${uid()}`, date, amount: cleanAmount, label: affordQuery.label.trim().slice(0, 60) || "Purchase" };
    const nextState: State = { ...state, extras: [...state.extras.filter((x) => x.date >= today), trialExtra] };
    const after = project(nextState, today);
    const diffs = changed(before, after);
    const newLowestBalance = r2(Math.min(...after.days.map((d) => d.end)));
    const newAllowance = allowance(nextState, today);
    const daysOfSpending = dailyUsual > 0 ? Math.max(1, Math.round(cleanAmount / dailyUsual)) : 0;

    const causesStorm = diffs.some((d) => d.to === "storm") || newLowestBalance < 0;
    const causesRain = diffs.some((d) => d.to === "rain") || newLowestBalance < state.safety;
    const verdict: AffordVerdict = causesStorm
      ? "avoid"
      : causesRain
        ? "tight"
        : diffs.length > 0 || newAllowance.perDay < dailyUsual * 0.85
          ? "caution"
          : "comfortable";

    let safeAfterPayday = false;
    if (a.hasPay && date < a.until) {
      const deferred: State = {
        ...state,
        extras: [...state.extras.filter((x) => x.date >= today), { ...trialExtra, date: a.until }],
      };
      const defAfter = project(deferred, today);
      safeAfterPayday = !changed(before, defAfter).some((d) => d.to === "rain" || d.to === "storm");
    }

    afford = {
      label: trialExtra.label,
      amount: cleanAmount,
      date,
      verdict,
      daysChanged: diffs.length,
      ...(diffs[0] ? { firstChangedDate: diffs[0].date, firstChangedTo: diffs[0].to } : {}),
      newLowestBalance,
      newDailyAllowance: newAllowance.perDay,
      daysOfSpending,
      safeAfterPayday,
    };
  }

  return {
    currency,
    today,
    liquidBalance: analytics.liquidBalance,
    safetyLine: state.safety,
    dailyAllowance: a.perDay,
    leftToday: a.left,
    dailyUsual,
    nextPayday: a.hasPay ? a.until : null,
    daysToPayday,
    shortfall: a.shortfall,
    ...(a.postpone ? { postponeLabel: a.postpone.label, postponeAmount: a.postpone.amount, postponeDate: a.postpone.date } : {}),
    lowestBalance30: analytics.lowestBalance,
    lowestDate30: analytics.lowestDate,
    wetDays30: analytics.wetDays30,
    sunnyDays30: analytics.sunnyDays30,
    monthlyIncome: analytics.monthlyIncome,
    monthlyBills: analytics.monthlyBills,
    monthlySubs: analytics.monthlySubs,
    monthlyEveryday: analytics.monthlyEveryday,
    monthlyNet: analytics.monthlyNet,
    savingsRate: analytics.savingsRate,
    runwayDays: analytics.runwayDays,
    ...(plan ? { paydaySuggest: plan.suggest, paydaySurplus: plan.surplus } : {}),
    ...(topCat ? { topCategory: topCat.category, topCategoryTotal: topCat.total } : {}),
    ...(subYearlies[0] ? { topSubName: subYearlies[0].name, topSubYearly: subYearlies[0].yearly } : {}),
    activeSubCount: subs.length,
    yearlySubsTotal,
    ...(hike ? { hikeName: hike.name, hikePerYear: hike.perYear } : {}),
    ...(afford ? { afford } : {}),
  };
}

/** Deterministic bilingual advice — shown instantly and used as fallback if AI is off or fails guardrails. */
export function templateAdvice(facts: AdvisorFacts, mode: AdvisorMode, lang: Lang): AdvisorResult {
  const zh = lang === "zh";
  const m = (v: number, cents = false) => cashIn(v, facts.currency, cents);
  const dt = (d: ISODate) => dateLong(d, lang);
  const catLabel = (c: SpendCategory) => {
    const meta = SPEND_CATEGORIES.find((x) => x.key === c);
    return meta ? (zh ? meta.zh : meta.en) : c;
  };

  if (mode === "afford" && facts.afford) {
    const af = facts.afford;
    const wLabel = af.firstChangedTo ? (zh ? WEATHER[af.firstChangedTo][1] : WEATHER[af.firstChangedTo][0].toLowerCase()) : "";
    const headline =
      af.verdict === "comfortable"
        ? zh
          ? `可以放心买「${af.label}」（${m(af.amount)}），未来 30 天天气保持稳定。`
          : `Yes — ${af.label} (${m(af.amount)}) fits comfortably without turning your forecast rainy.`
        : af.verdict === "caution"
          ? zh
            ? `可以买「${af.label}」（${m(af.amount)}），但日均额度会收紧到 ${m(af.newDailyAllowance)}。`
            : `Workable — ${af.label} (${m(af.amount)}) stays above your safety line, trimming daily room to ${m(af.newDailyAllowance)}.`
          : af.verdict === "tight"
            ? zh
              ? `现在买「${af.label}」（${m(af.amount)}）会跌破安全线，建议缓一缓。`
              : `Tight — ${af.label} (${m(af.amount)}) dips under your ${m(facts.safetyLine)} safety line.`
            : zh
              ? `不建议在 ${dt(af.date)} 支出「${af.label}」（${m(af.amount)}），有透支风险。`
              : `Hold off — ${af.label} (${m(af.amount)}) on ${dt(af.date)} pushes your balance below ${m(0)}.`;

    const bullets: string[] = [];
    if (af.daysChanged > 0 && af.firstChangedDate) {
      bullets.push(
        zh
          ? `天气影响：共有 ${af.daysChanged} 天变天，最早在 ${dt(af.firstChangedDate)} 变为${wLabel}，30 天最低余额将降至 ${m(af.newLowestBalance)}。`
          : `Forecast impact: ${af.daysChanged} day(s) change weather, starting ${dt(af.firstChangedDate)} (${wLabel}), with a 30-day low of ${m(af.newLowestBalance)}.`,
      );
    } else {
      bullets.push(
        zh
          ? `天气影响：未来 30 天无变天，最低余额仍维持在 ${m(af.newLowestBalance)}（高于安全线 ${m(facts.safetyLine)}）。`
          : `Forecast impact: zero weather changes; your 30-day low stays at ${m(af.newLowestBalance)} (above your ${m(facts.safetyLine)} safety line).`,
      );
    }
    if (af.daysOfSpending >= 1) {
      bullets.push(
        zh
          ? `体感换算：这笔消费约等于 ${af.daysOfSpending} 天的日常花销，购买后每天可花额度调整为 ${m(af.newDailyAllowance)}。`
          : `Scale check: that equals about ${af.daysOfSpending} day(s) of everyday spending and sets your daily room to ${m(af.newDailyAllowance)}.`,
      );
    }
    if (af.safeAfterPayday && facts.nextPayday) {
      bullets.push(
        zh
          ? `更稳方案：如果把这笔消费挪到发薪日 ${dt(facts.nextPayday)} 或之后，就不会触发下雨或暴雨。`
          : `Better timing: moving this purchase to payday (${dt(facts.nextPayday)}) or later keeps the forecast dry.`,
      );
    }
    return { source: "template", mode, headline, bullets, verdict: af.verdict };
  }

  if (mode === "optimize") {
    const headline =
      facts.shortfall > 0 && facts.postponeLabel
        ? zh
          ? `优先处理近期缺口 ${m(facts.shortfall)}：把「${facts.postponeLabel}」挪到发薪后最有效。`
          : `First fix your ${m(facts.shortfall)} gap: shifting ${facts.postponeLabel} after payday helps most.`
        : facts.yearlySubsTotal > 0
          ? zh
            ? `当前共有 ${facts.activeSubCount} 项活跃订阅，一年支出 ${m(facts.yearlySubsTotal)}，有清晰优化空间。`
            : `You have ${facts.activeSubCount} active subscription(s) totaling ${m(facts.yearlySubsTotal)}/year — good room to trim.`
          : zh
            ? `每月预计结余 ${m(facts.monthlyNet)}，可以按节奏自动化存钱。`
            : `Projected monthly net is ${m(facts.monthlyNet)} — here is how to strengthen your cashflow.`;

    const bullets: string[] = [];
    if (facts.hikeName && facts.hikePerYear) {
      bullets.push(
        zh
          ? `涨价提醒：「${facts.hikeName}」已涨价，一年多花约 ${m(facts.hikePerYear)}，建议检查是否有更划算方案。`
          : `Price hike spotted: ${facts.hikeName} now costs about ${m(facts.hikePerYear)} more per year.`,
      );
    }
    if (facts.topSubName && facts.topSubYearly) {
      bullets.push(
        zh
          ? `最大订阅：「${facts.topSubName}」一年占 ${m(facts.topSubYearly)}，若使用频率低，取消后可立刻抬升未来 30 天安全边际。`
          : `Largest subscription: ${facts.topSubName} at ${m(facts.topSubYearly)}/year. Cancelling unused subs raises your daily allowance immediately.`,
      );
    }
    if (facts.paydaySuggest && facts.paydaySurplus) {
      bullets.push(
        zh
          ? `发薪日存钱：覆盖下周期全部开销后多出 ${m(facts.paydaySurplus)}，建议立刻划出 ${m(facts.paydaySuggest)} 存入目标。`
          : `Payday surplus: ${m(facts.paydaySurplus)} is free after upcoming bills; setting aside ${m(facts.paydaySuggest)} keeps you dry.`,
      );
    } else if (facts.monthlyIncome > 0) {
      bullets.push(
        zh
          ? `月度结构：收入 ${m(facts.monthlyIncome)}、固定账单 ${m(facts.monthlyBills)}、日常花销约 ${m(facts.monthlyEveryday)}，储蓄率约 ${facts.savingsRate}%。`
          : `Monthly mix: ${m(facts.monthlyIncome)} in vs ${m(facts.monthlyBills)} bills and ${m(facts.monthlyEveryday)} everyday spend (${facts.savingsRate}% savings rate).`,
      );
    }
    if (facts.topCategory && facts.topCategoryTotal) {
      bullets.push(
        zh
          ? `消费聚焦：近 30 天最大日常开支是「${catLabel(facts.topCategory)}」（${m(facts.topCategoryTotal)}），压缩 15% 可释放可观现金流。`
          : `Top everyday category: ${catLabel(facts.topCategory)} (${m(facts.topCategoryTotal)} over 30 days) is your highest-leverage lever.`,
      );
    }
    return { source: "template", mode, headline, bullets: bullets.slice(0, 4) };
  }

  // Default: "diagnose"
  const headline =
    facts.shortfall > 0
      ? zh
        ? `未来 ${facts.daysToPayday} 天现金流偏紧，预计低于安全线 ${m(facts.shortfall)}。`
        : `Cashflow is tight over the next ${facts.daysToPayday} day(s) — ${m(facts.shortfall)} below your safety line.`
      : facts.wetDays30 > 0
        ? zh
          ? `今天还能花 ${m(facts.leftToday)}，但未来 30 天有 ${facts.wetDays30} 天低于安全线。`
          : `You have ${m(facts.leftToday)} left today, with ${facts.wetDays30} rainy/stormy day(s) ahead in the next 30 days.`
        : zh
          ? `现金流状态健康：今天还能花 ${m(facts.leftToday)}，未来 30 天全程守住安全线。`
          : `Cashflow looks healthy: ${m(facts.leftToday)} left today and zero rainy days in the next 30 days.`;

  const bullets: string[] = [
    zh
      ? `安全边际：当前可用余额 ${m(facts.liquidBalance)}，安全线 ${m(facts.safetyLine)}，30 天最低点出现在 ${dt(facts.lowestDate30)}（${m(facts.lowestBalance30)}）。`
      : `Safety cushion: ${m(facts.liquidBalance)} liquid now against a ${m(facts.safetyLine)} floor; 30-day low hits ${m(facts.lowestBalance30)} on ${dt(facts.lowestDate30)}.`,
    zh
      ? `消费节奏：日均额度 ${m(facts.dailyAllowance)}，平时实际日均约 ${m(facts.dailyUsual)}；按当前开销可支撑约 ${facts.runwayDays} 天。`
      : `Pacing: daily room is ${m(facts.dailyAllowance)} vs your ${m(facts.dailyUsual)} usual spend; current runway is ~${facts.runwayDays} days.`,
  ];
  if (facts.postponeLabel && facts.postponeDate) {
    bullets.push(
      zh
        ? `关键动作：如果能把 ${dt(facts.postponeDate)} 的「${facts.postponeLabel}」延后到发薪后，可大幅缓解紧张。`
        : `Key move: delaying ${facts.postponeLabel} (${dt(facts.postponeDate)}) until after payday removes the crunch.`,
    );
  } else if (facts.monthlyIncome > 0) {
    bullets.push(
      zh
        ? `月度净流：预计每月净余 ${m(facts.monthlyNet)}（储蓄率 ${facts.savingsRate}%），30 天内共有 ${facts.sunnyDays30} 个晴天。`
        : `Monthly flow: projected net is ${m(facts.monthlyNet)} (${facts.savingsRate}% savings rate) with ${facts.sunnyDays30} sunny days ahead.`,
    );
  }
  return { source: "template", mode, headline, bullets: bullets.slice(0, 4) };
}

/**
 * Guardrails for AI wording. Every money-like number or large integer written by Gemini must
 * come from Cashcast's deterministic facts. Small integers (< 32, e.g. calendar day "15" or
 * "3 days") and calendar years (2000–2100) pass cleanly.
 */
export function numbersOk(text: string, allowed: number[]): boolean {
  const ok = (n: number) => allowed.some((a) => Math.abs(Math.abs(a) - n) < 0.01 || Math.abs(Math.round(Math.abs(a)) - n) < 0.01);
  for (const m of text.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?/g)) {
    const raw = m[0].replace(/,/g, "");
    const n = Number(raw);
    if (!Number.isFinite(n)) return false;
    const decimal = raw.includes(".");
    if (!decimal && (n < 32 || (n >= 2000 && n <= 2100))) continue;
    if (!ok(n)) return false;
  }
  return true;
}

/** Complete set of mathematically verified numbers Gemini is allowed to reference. */
export function knownAdvisorNumbers(f: AdvisorFacts): number[] {
  const raw = [
    f.liquidBalance,
    f.safetyLine,
    f.dailyAllowance,
    f.leftToday,
    f.dailyUsual,
    f.daysToPayday,
    f.shortfall,
    f.postponeAmount,
    f.lowestBalance30,
    f.wetDays30,
    f.sunnyDays30,
    f.monthlyIncome,
    f.monthlyBills,
    f.monthlySubs,
    f.monthlyEveryday,
    f.monthlyNet,
    f.savingsRate,
    f.runwayDays,
    f.paydaySuggest,
    f.paydaySurplus,
    f.topCategoryTotal,
    f.topSubYearly,
    f.activeSubCount,
    f.yearlySubsTotal,
    f.hikePerYear,
    f.afford?.amount,
    f.afford?.daysChanged,
    f.afford?.newLowestBalance,
    f.afford?.newDailyAllowance,
    f.afford?.daysOfSpending,
    0,
    30,
    90,
  ];
  return raw.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
}

const clean = (s: string, max: number) =>
  s
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Accept Gemini JSON only when headline + 1..4 bullets exist and every number passes `numbersOk`. */
export function acceptAdvice(v: unknown, allowed: number[]): { headline: string; bullets: string[] } | null {
  if (!v || typeof v !== "object") return null;
  const obj = v as { headline?: unknown; bullets?: unknown };
  if (typeof obj.headline !== "string" || !Array.isArray(obj.bullets)) return null;
  const headline = clean(obj.headline, 180);
  const bullets = obj.bullets
    .filter((x): x is string => typeof x === "string")
    .map((x) => clean(x, 220))
    .filter(Boolean)
    .slice(0, 4);
  if (headline.length < 6 || bullets.length === 0) return null;
  if (!numbersOk(headline, allowed) || !bullets.every((b) => numbersOk(b, allowed))) return null;
  return { headline, bullets };
}
