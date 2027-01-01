/**
 * Smart incremental bill import merge & conflict-free multi-device state merge.
 *
 * 1. `mergeImportedState`: when a user imports a fresh CSV/XLSX/WeChat/Alipay statement
 *    into an existing Cashcast profile, we match existing recurring items by merchant key,
 *    detect price hikes cleanly, preserve cancelled subscriptions & manual items,
 *    update/create the target account, and import recent categorized expenses deduplicated.
 *
 * 2. `mergeCloudStates`: when two devices edited offline and collide on /api/sync (409),
 *    merge collections by id/date/hash so neither device loses logged expenses or goals.
 */
import { addDays } from "./dates";
import { merchantKey } from "./detect";
import { convert } from "./fx";
import { spendCategoryOf } from "./insights";
import { syncBalanceFromAccounts, uid } from "./model";
import type { Account, AccountType, CurrencyCode, Recurring, SpendEntry, State, Txn } from "./types";

const r2 = (x: number) => Math.round(x * 100) / 100;

export function txnHash(t: Pick<Txn, "date" | "amount" | "desc">): string {
  return `${t.date}|${Math.round(Math.abs(t.amount) * 100)}|${merchantKey(t.desc).slice(0, 20)}`;
}

/** Extract recent non-recurring outflows (last 60 days) from a bank statement as categorized SpendEntries. */
export function entriesFromTxns(
  txns: Txn[],
  recurringItems: Recurring[],
  today: string,
  currency?: CurrencyCode,
  accountId?: string,
): SpendEntry[] {
  const from = addDays(today, -60);
  const recKeys = new Set(recurringItems.map((i) => merchantKey(i.name)));
  const seen = new Map<string, number>();
  const out: SpendEntry[] = [];
  for (const t of txns) {
    if (t.amount >= 0 || t.date < from || t.date > today) continue;
    const mk = merchantKey(t.desc);
    if (recKeys.has(mk)) continue;
    const baseHash = txnHash(t);
    const seq = seen.get(baseHash) ?? 0;
    seen.set(baseHash, seq + 1);
    const hash = seq === 0 ? baseHash : `${baseHash}#${seq}`;
    out.push({
      id: uid(),
      date: t.date,
      amount: r2(-t.amount),
      category: spendCategoryOf(t.desc),
      note: t.desc.slice(0, 60),
      ...(currency ? { currency } : {}),
      ...(accountId ? { accountId } : {}),
      source: "import",
      hash,
    });
  }
  return out.slice(-250);
}

export interface MergeImportOptions {
  mode: "merge" | "replace";
  bankName?: string | null;
  accountCurrency?: CurrencyCode;
  accountType?: AccountType;
  targetAccountId?: string;
}

export function inferAccountMeta(bankName: string | null | undefined, fallbackCurrency: CurrencyCode): { name: string; type: AccountType; currency: CurrencyCode } {
  const b = (bankName ?? "").trim();
  if (/微信|wechat/i.test(b)) return { name: b || "微信支付", type: "wechat", currency: "CNY" };
  if (/支付宝|alipay/i.test(b)) return { name: b || "支付宝", type: "alipay", currency: "CNY" };
  if (/招商|工商|建设|农业|中国银行|cmb|icbc/i.test(b)) return { name: b, type: "checking", currency: "CNY" };
  if (/chase|bank of america|amex|american express|capital one|wells fargo/i.test(b)) {
    return { name: b, type: /amex|american express/i.test(b) ? "credit" : "checking", currency: "USD" };
  }
  if (/rbc|td|bmo|cibc|scotiabank|tangerine|simplii|eq bank|wealthsimple/i.test(b)) {
    return { name: b, type: "checking", currency: "CAD" };
  }
  return { name: b || "Checking", type: "checking", currency: fallbackCurrency };
}

/** Merge a newly confirmed draft (and optional parsed txns) into an existing user State. */
export function mergeImportedState(
  existing: State,
  incoming: State,
  today: string,
  opts: MergeImportOptions = { mode: "merge" },
  rawTxns: Txn[] = [],
): State {
  const baseCur: CurrencyCode = existing.currency ?? incoming.currency ?? "CAD";
  const meta = inferAccountMeta(opts.bankName, opts.accountCurrency ?? baseCur);
  const accCur: CurrencyCode = opts.accountCurrency ?? meta.currency;

  if (opts.mode === "replace") {
    const importedEntries = rawTxns.length ? entriesFromTxns(rawTxns, incoming.items, today, accCur, opts.targetAccountId) : [];
    const mergedEntries = mergeEntryLists(existing.entries ?? [], importedEntries);
    return {
      ...incoming,
      v: 3,
      currency: baseCur,
      fxRates: existing.fxRates,
      fxUpdatedAt: existing.fxUpdatedAt,
      goals: existing.goals,
      saves: existing.saves,
      checkins: existing.checkins,
      entries: mergedEntries,
      accounts: existing.accounts,
      savePct: existing.savePct,
      dismissed: existing.dismissed,
      updatedAt: Date.now(),
    };
  }

  // Smart Merge mode: match recurring items by merchantKey + kind
  const byKey = new Map<string, Recurring>();
  const mergedItems: Recurring[] = existing.items.map((item) => ({ ...item }));
  for (const item of mergedItems) {
    byKey.set(`${item.kind}:${merchantKey(item.name)}`, item);
  }

  for (const inc of incoming.items) {
    const k = `${inc.kind}:${merchantKey(inc.name)}`;
    const hit = byKey.get(k);
    if (hit) {
      const oldAmt = hit.amount;
      const newAmt = inc.amount;
      // Record previous price if a bill/sub increased
      if (hit.kind !== "income" && Math.abs(newAmt) > Math.abs(oldAmt) + 0.01) {
        hit.prev = oldAmt;
      }
      hit.amount = newAmt;
      hit.next = inc.next;
      hit.seen = Math.max(hit.seen, inc.seen);
      hit.confidence = Math.max(hit.confidence, inc.confidence);
      if (inc.currency) hit.currency = inc.currency;
    } else {
      mergedItems.push({ ...inc, ...(accCur !== baseCur ? { currency: accCur } : {}) });
    }
  }

  // Merge accounts if multi-account exists or user imported a distinct bank/wallet
  let accounts: Account[] | undefined = existing.accounts ? existing.accounts.map((a) => ({ ...a })) : undefined;
  let targetAccountId = opts.targetAccountId;
  if (accounts && accounts.length > 0) {
    const found = targetAccountId
      ? accounts.find((a) => a.id === targetAccountId)
      : accounts.find((a) => a.name.toLowerCase() === meta.name.toLowerCase());
    if (found) {
      found.balance = incoming.balance;
      found.updatedAt = today;
      targetAccountId = found.id;
    } else if (opts.bankName) {
      const newAcc: Account = {
        id: uid(),
        name: meta.name,
        type: opts.accountType ?? meta.type,
        balance: incoming.balance,
        currency: accCur,
        includeInForecast: true,
        updatedAt: today,
      };
      accounts.push(newAcc);
      targetAccountId = newAcc.id;
    }
  }

  // Merge deduplicated spending entries
  const importedEntries = rawTxns.length ? entriesFromTxns(rawTxns, mergedItems, today, accCur, targetAccountId) : [];
  const mergedEntries = mergeEntryLists(existing.entries ?? [], importedEntries);

  // Merge notes without duplicates
  const noteIds = new Set(existing.notes.map((n) => n.id));
  const mergedNotes = [...existing.notes, ...incoming.notes.filter((n) => !noteIds.has(n.id))].slice(-50);

  // Blend daily spending safely
  const incDailyBase = convert(incoming.daily, accCur, baseCur, existing.fxRates);
  const blendedDaily = existing.daily > 0 && incDailyBase > 0 ? r2((existing.daily + incDailyBase) / 2) : incDailyBase || existing.daily;

  const base: State = {
    ...existing,
    v: 3,
    balance: accounts?.length ? existing.balance : incoming.balance,
    daily: blendedDaily,
    items: mergedItems,
    entries: mergedEntries,
    accounts,
    notes: mergedNotes,
    source: "csv",
    asOf: today,
    updatedAt: Date.now(),
  };
  return accounts?.length ? syncBalanceFromAccounts(base) : base;
}

function mergeEntryLists(a: SpendEntry[], b: SpendEntry[]): SpendEntry[] {
  const byId = new Map<string, SpendEntry>();
  const hashes = new Set<string>();
  for (const e of a) {
    byId.set(e.id, e);
    if (e.hash) hashes.add(e.hash);
  }
  for (const e of b) {
    if (byId.has(e.id)) continue;
    if (e.hash && hashes.has(e.hash)) continue;
    byId.set(e.id, e);
    if (e.hash) hashes.add(e.hash);
  }
  return [...byId.values()].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0)).slice(-600);
}

/**
 * Conflict-free merge between local State and server State when syncing multiple devices.
 * Newer scalar fields win (`updatedAt`); array records (entries, saves, goals, extras, dismissed)
 * are union-merged so offline activity on phone & laptop is never lost.
 */
export function mergeCloudStates(local: State, remote: State): State {
  const localNewer = (local.updatedAt ?? 0) >= (remote.updatedAt ?? 0);
  const primary = localNewer ? local : remote;
  const secondary = localNewer ? remote : local;

  const unionById = <T extends { id: string }>(p: T[], s: T[]): T[] => {
    const map = new Map<string, T>();
    for (const x of s) map.set(x.id, x);
    for (const x of p) map.set(x.id, x);
    return [...map.values()];
  };

  // Merge checkins by date (primary wins per date)
  const checkinMap = new Map<string, number>();
  for (const c of secondary.checkins) checkinMap.set(c.date, c.spent);
  for (const c of primary.checkins) checkinMap.set(c.date, c.spent);
  const checkins = [...checkinMap.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([date, spent]) => ({ date, spent }))
    .slice(-180);

  const entries = mergeEntryLists(primary.entries ?? [], secondary.entries ?? []);
  const dismissed = [...new Set([...secondary.dismissed, ...primary.dismissed])].slice(-500);

  const merged: State = {
    ...primary,
    v: 3,
    items: unionById(primary.items, secondary.items),
    extras: unionById(primary.extras, secondary.extras),
    goals: unionById(primary.goals, secondary.goals),
    saves: unionById(primary.saves, secondary.saves),
    notes: unionById(primary.notes, secondary.notes).slice(-60),
    accounts: primary.accounts?.length || secondary.accounts?.length ? unionById(primary.accounts ?? [], secondary.accounts ?? []) : undefined,
    checkins,
    entries,
    dismissed,
    updatedAt: Math.max(local.updatedAt ?? 0, remote.updatedAt ?? 0, Date.now()),
  };
  return merged.accounts?.length ? syncBalanceFromAccounts(merged) : merged;
}
