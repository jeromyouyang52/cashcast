/**
 * Deterministic spending & cashflow analytics over State.
 * Powers the Insights dashboard and provides verified numbers to the AI Cashflow Advisor.
 */
import { addDays } from "./dates";
import { convert } from "./fx";
import { effectiveDaily, project } from "./model";
import type { CurrencyCode, SpendCategory, State } from "./types";
import { PER_YEAR } from "./ui";

const r2 = (x: number) => Math.round(x * 100) / 100;

export interface CategorySlice {
  category: SpendCategory;
  total: number;
  count: number;
  pct: number;
}

export interface CashflowAnalytics {
  monthlyIncome: number;
  monthlyBills: number;
  monthlySubs: number;
  monthlyEveryday: number;
  monthlyOutflow: number;
  monthlyNet: number;
  /** Percentage of monthly income left after bills, subs, and everyday spending (-100..100). */
  savingsRate: number;
  /** Days until balance drops below 0 without new income (or 90+ if safe). */
  runwayDays: number;
  /** 30-day lowest projected balance and its date. */
  lowestBalance: number;
  lowestDate: string;
  /** Count of rain + storm days in the next 30 days. */
  wetDays30: number;
  /** Count of sunny days in the next 30 days. */
  sunnyDays30: number;
  /** Total categorized spend in the last 30 days. */
  logged30Total: number;
  /** Number of distinct days logged in the last 30 days. */
  logged30Days: number;
  /** Breakdown by category over the last 30 days (sorted largest first). */
  categories: CategorySlice[];
  /** Daily logged totals for the last 14 days (oldest first). */
  trend14: { date: string; spent: number }[];
  /** Liquid forecast balance vs total net worth across all accounts. */
  liquidBalance: number;
  totalNetWorth: number;
}

export function computeAnalytics(state: State, today: string): CashflowAnalytics {
  const base: CurrencyCode = state.currency ?? "CAD";
  const daily = effectiveDaily(state, today);
  const f30 = project(state, today, state.extras, 30);

  const active = state.items.filter((i) => i.on && !i.cancelled);
  const toMonthly = (amt: number, cadence: keyof typeof PER_YEAR, cur?: CurrencyCode) =>
    (Math.abs(convert(amt, cur ?? base, base, state.fxRates)) * PER_YEAR[cadence]) / 12;

  const monthlyIncome = r2(active.filter((i) => i.kind === "income").reduce((s, i) => s + toMonthly(i.amount, i.cadence, i.currency), 0));
  const monthlyBills = r2(active.filter((i) => i.kind === "bill").reduce((s, i) => s + toMonthly(i.amount, i.cadence, i.currency), 0));
  const monthlySubs = r2(active.filter((i) => i.kind === "sub").reduce((s, i) => s + toMonthly(i.amount, i.cadence, i.currency), 0));
  const monthlyEveryday = r2(daily * 30.44);
  const monthlyOutflow = r2(monthlyBills + monthlySubs + monthlyEveryday);
  const monthlyNet = r2(monthlyIncome - monthlyOutflow);
  const savingsRate = monthlyIncome > 0 ? Math.round((monthlyNet / monthlyIncome) * 100) : 0;

  let lowestBalance = Infinity;
  let lowestDate = today;
  let wetDays30 = 0;
  let sunnyDays30 = 0;
  for (const d of f30.days) {
    if (d.end < lowestBalance) {
      lowestBalance = d.end;
      lowestDate = d.date;
    }
    if (d.weather === "rain" || d.weather === "storm") wetDays30++;
    if (d.weather === "sunny") sunnyDays30++;
  }
  if (!Number.isFinite(lowestBalance)) lowestBalance = state.balance;

  const liquidBalance = f30.days[0]?.start ?? state.balance;
  const totalNetWorth = state.accounts?.length
    ? r2(state.accounts.reduce((s, a) => s + convert(a.balance, a.currency, base, state.fxRates), 0))
    : liquidBalance;

  const dailyBurn = (monthlyBills + monthlySubs) / 30.44 + daily;
  const runwayDays = dailyBurn > 0 ? Math.min(365, Math.max(0, Math.floor(Math.max(0, liquidBalance) / dailyBurn))) : 365;

  // Categorized spending over the last 30 days
  const from30 = addDays(today, -29);
  const byCat = new Map<SpendCategory, { total: number; count: number }>();
  const byDate = new Map<string, number>();

  const entries = (state.entries ?? []).filter((e) => e.date >= from30 && e.date <= today);
  for (const e of entries) {
    const val = convert(Math.abs(e.amount), e.currency ?? base, base, state.fxRates);
    const prev = byCat.get(e.category) ?? { total: 0, count: 0 };
    byCat.set(e.category, { total: r2(prev.total + val), count: prev.count + 1 });
    byDate.set(e.date, r2((byDate.get(e.date) ?? 0) + val));
  }
  // Include legacy checkins on dates that have no entries
  for (const c of state.checkins) {
    if (c.date < from30 || c.date > today || byDate.has(c.date)) continue;
    byDate.set(c.date, r2(c.spent));
    if (c.spent > 0) {
      const prev = byCat.get("other") ?? { total: 0, count: 0 };
      byCat.set("other", { total: r2(prev.total + c.spent), count: prev.count + 1 });
    }
  }

  const logged30Total = r2([...byDate.values()].reduce((s, v) => s + v, 0));
  const logged30Days = byDate.size;
  const categories: CategorySlice[] = [...byCat.entries()]
    .filter(([, v]) => v.total > 0)
    .sort((a, b) => b[1].total - a[1].total)
    .map(([category, v]) => ({
      category,
      total: v.total,
      count: v.count,
      pct: logged30Total > 0 ? Math.round((v.total / logged30Total) * 100) : 0,
    }));

  const trend14 = Array.from({ length: 14 }, (_, k) => {
    const date = addDays(today, k - 13);
    return { date, spent: byDate.get(date) ?? 0 };
  });

  return {
    monthlyIncome,
    monthlyBills,
    monthlySubs,
    monthlyEveryday,
    monthlyOutflow,
    monthlyNet,
    savingsRate,
    runwayDays,
    lowestBalance: r2(lowestBalance),
    lowestDate,
    wetDays30,
    sunnyDays30,
    logged30Total,
    logged30Days,
    categories,
    trend14,
    liquidBalance: r2(liquidBalance),
    totalNetWorth: r2(totalNetWorth),
  };
}
