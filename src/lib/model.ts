/**
 * The assistant's brain. Pure functions over saved State; no React, no browser APIs.
 *
 *   fromTxns              first guess from a bank file
 *   effectiveBalance      liquid balance in base currency (sums multi-account FX when present)
 *   project               the 30-day (or 90-day Pro) forecast from today
 *   allowance             "today you can spend C$X": the most per day until next pay without dipping under the safety line
 *   savingsPlan           on payday: what's left after everything until next pay is covered, and how much to set aside
 *   reminders             bills due soon, price hikes, unfamiliar charges, categories running hot, payday savings
 *   addSpendEntry         multi-entry categorized daily logging synced with checkins
 */
import { lastBalance } from "./csv";
import { addDays, diffDays } from "./dates";
import { detect } from "./detect";
import { defaultSafety, dryFrom, forecast, occurrences } from "./forecast";
import { convert } from "./fx";
import { insights } from "./insights";
import type { CheckIn, CurrencyCode, Flow, Forecast, ForecastInput, FxRates, Note, Recurring, SpendEntry, State, Txn } from "./types";

export const DEFAULT_SAVE_PCT = 0.5;
/** How many days of the file's average a check-in history is weighed against. */
const BASE_WEIGHT = 14;
const CHECKIN_WINDOW = 28;
const r2 = (x: number) => Math.round(x * 100) / 100;

export function emptyExtras(): Pick<State, "checkins" | "entries" | "goals" | "saves" | "savePct" | "notes" | "dismissed"> {
  return { checkins: [], entries: [], goals: [], saves: [], savePct: DEFAULT_SAVE_PCT, notes: [], dismissed: [] };
}

/** Liquid balance in the user's base currency. Uses multi-account FX sum when accounts exist. */
export function effectiveBalance(s: State): number {
  if (!s.accounts || s.accounts.length === 0) return s.balance;
  const base: CurrencyCode = s.currency ?? "CAD";
  return r2(
    s.accounts
      .filter((a) => a.includeInForecast)
      .reduce((sum, a) => sum + convert(a.balance, a.currency, base, s.fxRates), 0),
  );
}

/** Recompute `state.balance` from `state.accounts` (when accounts are configured). */
export function syncBalanceFromAccounts(s: State): State {
  if (!s.accounts || s.accounts.length === 0) return s;
  return { ...s, balance: effectiveBalance(s) };
}

/** Recurring items converted to base display currency for deterministic forecasting. */
export function effectiveItems(s: State): Recurring[] {
  const base: CurrencyCode = s.currency ?? "CAD";
  return s.items.map((item) => {
    if (!item.currency || item.currency === base) return item;
    return { ...item, amount: convert(item.amount, item.currency, base, s.fxRates) };
  });
}

/** Convert an entire State's monetary values to a new base currency using FX rates. */
export function convertStateCurrency(s: State, nextCurrency: CurrencyCode): State {
  const prev: CurrencyCode = s.currency ?? "CAD";
  if (prev === nextCurrency) return s;
  const fx = (x: number) => convert(x, prev, nextCurrency, s.fxRates);
  const next: State = {
    ...s,
    currency: nextCurrency,
    balance: fx(s.balance),
    safety: fx(s.safety),
    daily: fx(s.daily),
    items: s.items.map((i) => (i.currency ? i : { ...i, amount: fx(i.amount), ...(i.prev !== undefined ? { prev: fx(i.prev) } : {}) })),
    extras: s.extras.map((e) => ({ ...e, amount: fx(e.amount) })),
    goals: s.goals.map((g) => ({ ...g, target: fx(g.target) })),
    saves: s.saves.map((sv) => ({ ...sv, amount: fx(sv.amount) })),
    checkins: s.checkins.map((c) => ({ ...c, spent: fx(c.spent) })),
    entries: s.entries?.map((e) => (e.currency ? e : { ...e, amount: fx(e.amount) })),
    updatedAt: Date.now(),
  };
  return next.accounts?.length ? syncBalanceFromAccounts(next) : next;
}

/** First guess from a file. `balance` is NaN when the bank gave no balance column; the confirm step asks. */
export function fromTxns(txns: Txn[], today: string, source: State["source"]): State {
  const d = detect(txns, today);
  const bal = lastBalance(txns);
  const safety = defaultSafety(d.daily);
  return {
    v: 3,
    balance: bal ?? NaN,
    safety,
    daily: d.daily,
    items: d.items,
    extras: [],
    dryFrom: bal === null ? null : dryFrom(txns, bal, safety, d.to),
    source,
    asOf: today,
    ...emptyExtras(),
    notes: insights(txns, d.items),
    updatedAt: Date.now(),
  };
}

/**
 * Logged spending by date (in base currency).
 * Dates with categorized `entries` sum those entries; legacy dates fall back to `checkins`.
 */
export function actuals(
  checkins: CheckIn[],
  entries?: SpendEntry[],
  baseCurrency?: CurrencyCode,
  fxRates?: FxRates,
): Record<string, number> {
  const m: Record<string, number> = {};
  for (const c of checkins) m[c.date] = c.spent;
  if (entries && entries.length > 0) {
    const base: CurrencyCode = baseCurrency ?? "CAD";
    const byDate = new Map<string, number>();
    for (const e of entries) {
      const val = convert(Math.abs(e.amount), e.currency ?? base, base, fxRates);
      byDate.set(e.date, r2((byDate.get(e.date) ?? 0) + val));
    }
    for (const [d, sum] of byDate) m[d] = sum;
  }
  return m;
}

/** Add one categorized expense entry and keep `checkins` synchronized for that date. */
export function addSpendEntry(s: State, entry: Omit<SpendEntry, "id">): State {
  const nextEntry: SpendEntry = { ...entry, id: uid(), amount: r2(Math.abs(entry.amount)) };
  const entries = [...(s.entries ?? []), nextEntry].slice(-600);
  const base: CurrencyCode = s.currency ?? "CAD";
  const dayTotal = r2(
    entries
      .filter((e) => e.date === entry.date)
      .reduce((sum, e) => sum + convert(e.amount, e.currency ?? base, base, s.fxRates), 0),
  );
  const checkins = [...s.checkins.filter((c) => c.date !== entry.date), { date: entry.date, spent: dayTotal }].slice(-180);
  return { ...s, v: 3, entries, checkins, updatedAt: Date.now() };
}

/** Remove one categorized expense entry and keep `checkins` synchronized for that date. */
export function removeSpendEntry(s: State, id: string): State {
  const target = (s.entries ?? []).find((e) => e.id === id);
  if (!target) return s;
  const entries = (s.entries ?? []).filter((e) => e.id !== id);
  const remaining = entries.filter((e) => e.date === target.date);
  const base: CurrencyCode = s.currency ?? "CAD";
  const checkins = remaining.length
    ? [
        ...s.checkins.filter((c) => c.date !== target.date),
        {
          date: target.date,
          spent: r2(remaining.reduce((sum, e) => sum + convert(e.amount, e.currency ?? base, base, s.fxRates), 0)),
        },
      ].slice(-180)
    : s.checkins.filter((c) => c.date !== target.date);
  return { ...s, v: 3, entries, checkins, updatedAt: Date.now() };
}

/** Correct current balance (for either a specific account or single-balance mode). */
export function correctBalance(s: State, actualBalanceNow: number, today: string, accountId?: string): State {
  const act = actuals(s.checkins, s.entries, s.currency, s.fxRates);
  const spent = act[today] ?? 0;
  if (s.accounts && s.accounts.length > 0) {
    const targetId = accountId ?? s.accounts.find((a) => a.includeInForecast)?.id ?? s.accounts[0].id;
    const base: CurrencyCode = s.currency ?? "CAD";
    const accounts = s.accounts.map((a) => {
      if (a.id !== targetId) return a;
      const spentInAcc = a.includeInForecast ? convert(spent, base, a.currency, s.fxRates) : 0;
      return { ...a, balance: r2(actualBalanceNow + spentInAcc), updatedAt: today };
    });
    return syncBalanceFromAccounts({ ...s, v: 3, accounts, asOf: today, updatedAt: Date.now() });
  }
  return { ...s, balance: r2(actualBalanceNow + spent), asOf: today, updatedAt: Date.now() };
}

/**
 * Everyday spending per day: the file's average, nudged by the last 4 weeks of check-ins.
 * Weighted like 14 days of the average plus each logged day, so one big day moves it a little.
 */
export function effectiveDaily(s: State, today: string): number {
  const from = addDays(today, -CHECKIN_WINDOW + 1);
  const recent = Object.entries(actuals(s.checkins, s.entries, s.currency, s.fxRates)).filter(([d]) => d >= from && d <= today);
  if (!recent.length) return s.daily;
  const sum = recent.reduce((t, [, v]) => t + v, 0);
  return r2((s.daily * BASE_WEIGHT + sum) / (BASE_WEIGHT + recent.length));
}

function inputs(s: State, today: string, extras = s.extras, days?: number): Omit<ForecastInput, "today" | "balance"> {
  return {
    safety: s.safety,
    daily: effectiveDaily(s, today),
    items: effectiveItems(s),
    extras,
    actuals: actuals(s.checkins, s.entries, s.currency, s.fxRates),
    saves: s.saves,
    ...(days ? { days } : {}),
  };
}

/** Balance at the start of `today`, walking forward from the last known balance. */
export function balanceAt(s: State, today: string): number {
  const startBal = effectiveBalance(s);
  const lag = Math.max(0, Math.min(365, diffDays(s.asOf, today)));
  if (!lag) return startBal;
  return forecast({ ...inputs(s, today), today: s.asOf, balance: startBal, days: lag }).days[lag - 1].end;
}

/**
 * The next 30 (or `days`, e.g. 90 for Pro) days from today. If the balance was entered days ago,
 * the days in between are projected too (with any logged spending), so the forecast stays honest.
 */
export function project(s: State, today: string, extras = s.extras, days?: number): Forecast {
  return forecast({ ...inputs(s, today, extras, days), today, balance: balanceAt(s, today) });
}

/** Days in the current dry run, counting today, or 0. */
export function dryDays(s: State, f: Forecast, today: string): number {
  if (!s.dryFrom || !f.days.length) return 0;
  if (f.days[0].weather === "rain" || f.days[0].weather === "storm") return 0;
  return diffDays(s.dryFrom, today) + 1;
}

const incomes = (s: State) => effectiveItems(s).filter((i) => i.kind === "income" && i.on && !i.cancelled);

/** First pay date strictly after today, within 60 days. */
export function nextPayday(s: State, today: string): string | null {
  const ds = incomes(s).flatMap((i) => occurrences(i, addDays(today, 1), 60));
  return ds.sort()[0] ?? null;
}

/** Most recent pay date in [today-2, today], for the payday card. */
export function recentPayday(s: State, today: string): string | null {
  const ds = incomes(s).flatMap((i) => occurrences(i, addDays(today, -2), 3));
  return ds.sort().pop() ?? null;
}

export interface Allowance {
  /** Whole dollars per day, ≥ 0. */
  perDay: number;
  /** What's left of today's allowance after today's check-in. */
  left: number;
  spentToday: number | null;
  /** Window end: next pay date (exclusive), or 30 days out. */
  until: string;
  hasPay: boolean;
  /** Balance at the start of today. */
  start: number;
  /** The day that limits the allowance, and every fixed flow up to it. */
  bind: { date: string; days: number; flows: (Flow & { date: string })[]; endBeforeSpending: number };
  /** When even spending nothing dips under the line: how far, and the best bill to move. */
  shortfall: number;
  postpone?: { label: string; date: string; amount: number };
}

export function allowance(s: State, today: string): Allowance {
  const pay = nextPayday(s, today);
  const until = pay ?? addDays(today, 30);
  const days = Math.max(1, diffDays(today, until));
  const act = actuals(s.checkins, s.entries, s.currency, s.fxRates);
  const spentToday = act[today] ?? null;
  delete act[today]; // today is the day we're budgeting
  const extras = s.extras.filter((x) => x.date >= today);
  const start = balanceAt(s, today);
  const f = forecast({ today, balance: start, safety: s.safety, daily: 0, items: effectiveItems(s), extras, actuals: act, saves: s.saves, days });

  let best = Infinity;
  let at = 0;
  let free = 0;
  let freeAt = 1;
  for (let k = 0; k < days; k++) {
    if (act[f.days[k].date] === undefined) free++;
    if (!free) continue;
    const a = (f.days[k].end - s.safety) / free;
    if (a < best) {
      best = a;
      at = k;
      freeAt = free;
    }
  }
  if (!Number.isFinite(best)) best = 0;
  const flows = f.days
    .slice(0, at + 1)
    .flatMap((d) => d.flows.filter((x) => x.kind !== "daily").map((x) => ({ ...x, date: d.date })));
  const perDay = Math.max(0, Math.floor(best));
  const shortfall = best < 0 ? r2(-best * freeAt) : 0;
  let postpone: Allowance["postpone"];
  if (shortfall > 0) {
    const c = flows.filter((x) => (x.kind === "bill" || x.kind === "sub") && x.amount < 0).sort((a, b) => a.amount - b.amount)[0];
    if (c) postpone = { label: c.label, date: c.date, amount: -c.amount };
  }
  return {
    perDay,
    left: Math.max(0, perDay - (spentToday ?? 0)),
    spentToday,
    until,
    hasPay: !!pay,
    start,
    bind: { date: f.days[at].date, days: freeAt, flows, endBeforeSpending: f.days[at].end },
    shortfall,
    postpone,
  };
}

export interface SavingsPlan {
  id: string;
  payday: string;
  /** Lowest the balance gets before next pay, minus the safety line. */
  surplus: number;
  suggest: number;
}

/** On (or just after) payday, if nothing was set aside yet this cycle. */
export function savingsPlan(s: State, today: string): SavingsPlan | null {
  const payday = recentPayday(s, today);
  if (!payday) return null;
  if (s.saves.some((x) => x.date >= payday)) return null;
  const until = nextPayday(s, today) ?? addDays(today, 30);
  const days = Math.max(1, diffDays(today, until));
  const f = project(s, today);
  const low = Math.min(...f.days.slice(0, days).map((d) => d.end));
  const surplus = Math.floor(low - s.safety);
  const suggest = Math.floor((surplus * s.savePct) / 10) * 10;
  if (suggest < 10) return null;
  return { id: `save:${payday}`, payday, surplus, suggest };
}

export function savedFor(s: State, goalId: string): number {
  return r2(s.saves.filter((x) => x.goalId === goalId).reduce((t, x) => t + x.amount, 0));
}

export type Reminder =
  | { id: string; kind: "save"; plan: SavingsPlan }
  | { id: string; kind: "bill"; name: string; date: string; amount: number }
  | { id: string; kind: "note"; note: Note };

/** Everything worth a card, most useful first, minus anything swiped away. */
export function reminders(s: State, today: string): Reminder[] {
  const out: Reminder[] = [];
  const plan = savingsPlan(s, today);
  if (plan) out.push({ id: plan.id, kind: "save", plan });
  const bills = effectiveItems(s)
    .filter((i) => i.kind !== "income" && i.on && !i.cancelled)
    .flatMap((i) => occurrences(i, today, 4).map((date) => ({ id: `bill:${i.id}:${date}`, kind: "bill" as const, name: i.name, date, amount: Math.abs(i.amount) })))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.amount - a.amount));
  out.push(...bills);
  const order = { hike: 0, new: 1, category: 2 };
  out.push(...[...s.notes].sort((a, b) => order[a.kind] - order[b.kind]).map((note) => ({ id: note.id, kind: "note" as const, note })));
  const gone = new Set(s.dismissed);
  return out.filter((r) => !gone.has(r.id));
}

export interface Week {
  /** Oldest first, ending today. `spent` is null on days nothing was logged. */
  days: { date: string; spent: number | null }[];
  /** Usual everyday spending per day, the yardstick for each bar. */
  usual: number;
  /** Days logged in the window, and what they add up to. */
  logged: number;
  total: number;
  /** Logged total minus `usual` × logged days: negative means spent less than usual. */
  vsUsual: number;
  /** Consecutive logged days ending today (or yesterday, if today isn't logged yet). */
  streak: number;
  /** Consecutive logged days, same end, each at or under `usual`. */
  underStreak: number;
}

/** The last `n` days of check-ins, for the small history on Today. */
export function week(s: State, today: string, n = 7): Week {
  const act = actuals(s.checkins, s.entries, s.currency, s.fxRates);
  const usual = effectiveDaily(s, today);
  const days = Array.from({ length: n }, (_, k) => {
    const date = addDays(today, k - n + 1);
    return { date, spent: act[date] ?? null };
  });
  const loggedDays = days.filter((d) => d.spent !== null);
  const total = r2(loggedDays.reduce((t, d) => t + d.spent!, 0));
  // Streaks run back from today; an unlogged today doesn't break them yet.
  let streak = 0;
  let underStreak = 0;
  let under = true;
  for (let k = 0; k < 400; k++) {
    const date = addDays(today, -k);
    const v = act[date];
    if (v === undefined) {
      if (k === 0) continue;
      break;
    }
    streak++;
    if (under && v <= usual) underStreak++;
    else under = false;
  }
  return { days, usual, logged: loggedDays.length, total, vsUsual: r2(total - usual * loggedDays.length), streak, underStreak };
}

/** 8 random base-36 characters for local ids (goals, savings, extras, entries, accounts). */
export function uid(): string {
  const b = new Uint8Array(8);
  globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => (x % 36).toString(36)).join("");
}

/** The four quick-setup answers. Everything else is learned from daily check-ins. */
export interface Answers {
  balance: number;
  /** Everyday spending per week (food, shopping, getting around). */
  weekly: number;
  currency?: CurrencyCode;
  pay?: { amount: number; next: string; cadence: "weekly" | "biweekly" | "monthly"; name?: string };
  rent?: { amount: number; day: number; name?: string };
  bills: { key: string; name: string; amount: number; day: number; kind: "bill" | "sub" }[];
}

/** Next date on or after `today` that falls on day-of-month `day` (clamped to short months). */
export function nextOnDay(today: string, day: number): string {
  const [y, m, d] = today.split("-").map(Number);
  const dim = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  if (Math.min(day, dim(y, m)) >= d) return `${y}-${pad(m)}-${pad(Math.min(day, dim(y, m)))}`;
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return `${ny}-${pad(nm)}-${pad(Math.min(day, dim(ny, nm)))}`;
}

export function fromAnswers(a: Answers, today: string): State {
  const daily = Math.round((a.weekly / 7) * 100) / 100;
  const items: State["items"] = [];
  const base = { confidence: 1, on: true, seen: 0 };
  if (a.pay) items.push({ id: "pay", name: a.pay.name ?? "Pay", amount: Math.abs(a.pay.amount), kind: "income", cadence: a.pay.cadence, next: a.pay.next, ...base });
  if (a.rent) items.push({ id: "rent", name: a.rent.name ?? "Rent", amount: -Math.abs(a.rent.amount), kind: "bill", cadence: "monthly", next: nextOnDay(today, a.rent.day), ...base });
  for (const b of a.bills) items.push({ id: b.key, name: b.name, amount: -Math.abs(b.amount), kind: b.kind, cadence: "monthly", next: nextOnDay(today, b.day), ...base });
  return {
    v: 3,
    balance: a.balance,
    safety: defaultSafety(daily),
    daily,
    items,
    extras: [],
    dryFrom: null,
    source: "manual",
    asOf: today,
    ...emptyExtras(),
    ...(a.currency ? { currency: a.currency } : {}),
    updatedAt: Date.now(),
  };
}
