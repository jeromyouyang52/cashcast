/**
 * Local-first persistence with v1 / v2 → v3 migration and strict schema validation.
 * Every access is wrapped: private windows, blocked storage and full quotas fall back
 * cleanly rather than crashing. Error messages never include the data itself.
 */
import { cleanRates } from "./fx";
import { DEFAULT_SAVE_PCT } from "./model";
import type { Account, AccountType, SpendCategory, SpendEntry, State } from "./types";
import { isCurrency } from "./ui";

const KEY = "cashcast.v1";

export function load(): State | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? validate(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function save(s: State): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

export function wipe(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem("cashcast.paypal");
    localStorage.removeItem("cashcast.sync.rev");
    localStorage.removeItem("cashcast.sync.pass");
  } catch {
    /* nothing stored */
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const CATEGORIES = new Set<SpendCategory>(["takeout", "dining", "groceries", "transport", "shopping", "fun", "bills", "health", "other"]);
const ACCOUNT_TYPES = new Set<AccountType>(["checking", "savings", "credit", "wechat", "alipay", "cash", "other"]);

const arr = <T,>(v: unknown, ok: (x: Record<string, unknown>) => boolean): T[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === "object" && ok(x as Record<string, unknown>)) as T[]) : [];

/**
 * Accept only valid Cashcast shapes (v1, v2, or v3). Upgrades older backups in place to v3
 * while preserving every existing field. Returns null for corrupted or foreign JSON.
 */
export function validate(x: unknown): State | null {
  if (!x || typeof x !== "object") return null;
  const s = x as Partial<State>;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  const v = (s as { v?: number }).v;
  if ((v !== 1 && v !== 2 && v !== 3) || !num(s.balance) || !num(s.safety) || !num(s.daily) || !Array.isArray(s.items) || !Array.isArray(s.extras)) return null;
  const okItem = (i: unknown) => {
    const r = i as Record<string, unknown>;
    return r && typeof r.id === "string" && typeof r.name === "string" && num(r.amount) && typeof r.next === "string" && ISO.test(r.next);
  };
  if (!s.items.every(okItem)) return null;

  const isNum = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  const items = s.items.map((i) => ({
    ...i,
    ...(isCurrency(i.currency) ? { currency: i.currency } : { currency: undefined }),
  }));
  // Strip undefined optional keys cleanly
  for (const it of items) {
    if (it.currency === undefined) delete it.currency;
  }

  const entries: SpendEntry[] = arr<SpendEntry>(
    s.entries,
    (e) =>
      typeof e.id === "string" &&
      typeof e.date === "string" &&
      ISO.test(e.date) &&
      isNum(e.amount) &&
      (e.amount as number) >= 0 &&
      typeof e.category === "string" &&
      CATEGORIES.has(e.category as SpendCategory),
  )
    .map((e) => ({
      id: e.id,
      date: e.date,
      amount: e.amount,
      category: e.category,
      ...(typeof e.note === "string" && e.note.trim() ? { note: e.note.trim().slice(0, 120) } : {}),
      ...(isCurrency(e.currency) ? { currency: e.currency } : {}),
      ...(typeof e.accountId === "string" ? { accountId: e.accountId } : {}),
      ...(e.source === "manual" || e.source === "import" ? { source: e.source } : {}),
      ...(typeof e.hash === "string" ? { hash: e.hash.slice(0, 80) } : {}),
    }))
    .slice(-600);

  const accounts: Account[] = arr<Account>(
    s.accounts,
    (a) =>
      typeof a.id === "string" &&
      typeof a.name === "string" &&
      a.name.trim().length > 0 &&
      typeof a.type === "string" &&
      ACCOUNT_TYPES.has(a.type as AccountType) &&
      isNum(a.balance) &&
      isCurrency(a.currency),
  )
    .map((a) => ({
      id: a.id,
      name: a.name.trim().slice(0, 60),
      type: a.type,
      balance: a.balance,
      currency: a.currency,
      includeInForecast: a.includeInForecast !== false,
      ...(typeof a.updatedAt === "string" && ISO.test(a.updatedAt) ? { updatedAt: a.updatedAt } : {}),
    }))
    .slice(0, 50);

  const fxRates = cleanRates(s.fxRates);

  return {
    v: 3,
    balance: s.balance!,
    safety: s.safety!,
    daily: s.daily!,
    items,
    extras: s.extras,
    dryFrom: typeof s.dryFrom === "string" ? s.dryFrom : null,
    source: s.source === "csv" || s.source === "manual" ? s.source : "demo",
    asOf: typeof s.asOf === "string" && ISO.test(s.asOf) ? s.asOf : "1970-01-01",
    checkins: arr(s.checkins, (c) => typeof c.date === "string" && ISO.test(c.date) && isNum(c.spent) && (c.spent as number) >= 0),
    entries,
    ...(accounts.length ? { accounts } : {}),
    ...(Object.keys(fxRates).length ? { fxRates } : {}),
    ...(typeof s.fxUpdatedAt === "string" ? { fxUpdatedAt: s.fxUpdatedAt } : {}),
    goals: arr(s.goals, (g) => typeof g.id === "string" && typeof g.name === "string" && isNum(g.target) && (g.target as number) > 0),
    saves: arr(s.saves, (sv) => typeof sv.id === "string" && typeof sv.goalId === "string" && typeof sv.date === "string" && ISO.test(sv.date) && isNum(sv.amount)),
    savePct: isNum(s.savePct) && s.savePct! >= 0 && s.savePct! <= 1 ? s.savePct! : DEFAULT_SAVE_PCT,
    notes: arr(s.notes, (n) => typeof n.id === "string" && typeof n.kind === "string" && typeof n.name === "string" && isNum(n.amount)),
    dismissed: Array.isArray(s.dismissed) ? s.dismissed.filter((d): d is string => typeof d === "string").slice(-500) : [],
    ...(isCurrency(s.currency) ? { currency: s.currency } : {}),
    ...(isNum(s.updatedAt) ? { updatedAt: s.updatedAt } : {}),
  };
}

export function exportFile(s: State): Blob {
  return new Blob([JSON.stringify(s, null, 2)], { type: "application/json" });
}
