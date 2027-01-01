"use client";

/**
 * Multi-Account Wallets & Real Multi-Currency FX Manager.
 * Combines Checking, Savings, Credit Cards, WeChat Pay, Alipay, and Cash in native currencies,
 * converting everything into the user's base currency via live (or custom) FX rates.
 */
import { useMemo, useState } from "react";
import { cleanRates, convert, pairRate } from "@/lib/fx";
import { effectiveBalance, syncBalanceFromAccounts, uid } from "@/lib/model";
import { limitsFor, type PlanTier } from "@/lib/plans";
import type { Account, AccountType, CurrencyCode, State } from "@/lib/types";
import { ACCOUNT_TYPES, cash, cashIn, CURRENCY_LIST, parseAmount, sym, tr, type Lang } from "@/lib/ui";

export function Accounts({
  state,
  today,
  lang,
  plan,
  onChange,
}: {
  state: State;
  today: string;
  lang: Lang;
  plan: PlanTier;
  onChange: (s: State) => void;
}) {
  const t = tr(lang);
  const base: CurrencyCode = state.currency ?? "CAD";
  const limits = limitsFor(plan);
  // Demo mode always allows trying multi-account freely so visitors can experience Pro value.
  const canMulti = plan === "pro" || state.source === "demo";

  const accounts: Account[] = useMemo(
    () =>
      state.accounts?.length
        ? state.accounts
        : [
            {
              id: "primary",
              name: t("Primary account", "主账户"),
              type: "checking",
              balance: state.balance,
              currency: base,
              includeInForecast: true,
              updatedAt: state.asOf,
            },
          ],
    [state.accounts, state.balance, state.asOf, base, t],
  );

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("wechat");
  const [balanceStr, setBalanceStr] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>(base === "CNY" ? "CAD" : "CNY");
  const [includeInForecast, setIncludeInForecast] = useState(true);
  const [fxBusy, setFxBusy] = useState(false);
  const [fxMsg, setFxMsg] = useState<string | null>(null);

  const liquid = effectiveBalance({ ...state, accounts });
  const netWorth = accounts.reduce((s, a) => s + convert(a.balance, a.currency, base, state.fxRates), 0);

  const commitAccounts = (nextList: Account[]) => {
    const next = syncBalanceFromAccounts({ ...state, v: 3, accounts: nextList, asOf: today, updatedAt: Date.now() });
    onChange(next);
  };

  const addAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const bal = parseAmount(balanceStr);
    if (!name.trim() || !Number.isFinite(bal)) return;
    const baseList = state.accounts?.length ? state.accounts : accounts;
    const created: Account = {
      id: uid(),
      name: name.trim().slice(0, 60),
      type,
      balance: bal,
      currency: canMulti ? currency : base,
      includeInForecast,
      updatedAt: today,
    };
    commitAccounts([...baseList, created]);
    setName("");
    setBalanceStr("");
    setAdding(false);
  };

  const updateAccount = (id: string, patch: Partial<Account>) => {
    const baseList = state.accounts?.length ? state.accounts : accounts;
    commitAccounts(baseList.map((a) => (a.id === id ? { ...a, ...patch, updatedAt: today } : a)));
  };

  const removeAccount = (id: string) => {
    const baseList = state.accounts?.length ? state.accounts : accounts;
    if (baseList.length <= 1) return;
    commitAccounts(baseList.filter((a) => a.id !== id));
  };

  const refreshFx = async () => {
    setFxBusy(true);
    setFxMsg(null);
    try {
      const res = await fetch("/api/fx", { cache: "no-store" });
      const j = (await res.json()) as { rates?: Record<string, number>; updatedAt?: string; source?: string };
      const rates = cleanRates(j.rates);
      if (Object.keys(rates).length) {
        const next: State = { ...state, v: 3, fxRates: rates, fxUpdatedAt: j.updatedAt ?? new Date().toISOString(), updatedAt: Date.now() };
        onChange(next.accounts?.length ? syncBalanceFromAccounts(next) : next);
        setFxMsg(
          j.source === "live"
            ? t("Live exchange rates updated.", "已更新实时汇率。")
            : t("Using built-in baseline rates (offline fallback).", "当前使用内置基准汇率。"),
        );
      }
    } catch {
      setFxMsg(t("Could not reach FX service; using baseline rates.", "暂时无法获取实时汇率，继续使用基准汇率。"));
    } finally {
      setFxBusy(false);
    }
  };

  const foreignCurrencies = [...new Set(accounts.map((a) => a.currency).filter((c) => c !== base))];
  const atFreeLimit = !canMulti && accounts.length >= limits.maxAccounts;

  return (
    <section className="accounts" aria-labelledby="acc-h" data-testid="accounts">
      <div className="ins-head">
        <h1 id="acc-h">{t("Accounts & FX", "账户与多币种")}</h1>
        <button className="btn small" disabled={fxBusy} onClick={refreshFx} data-testid="fx-refresh">
          {fxBusy ? "…" : t("Refresh FX", "更新汇率")}
        </button>
      </div>

      <dl className="yard-sum">
        <div>
          <dt>{t("Liquid in forecast", "计入预报可用余额")}</dt>
          <dd className="num" data-testid="acc-liquid">{cash(liquid, true)}</dd>
        </div>
        <div>
          <dt>{t("Total net worth", "全部账户净资产")}</dt>
          <dd className="num">{cash(netWorth, true)}</dd>
        </div>
      </dl>

      {fxMsg && (
        <p className="quiet" role="status" data-testid="fx-msg">
          {fxMsg}
        </p>
      )}

      <ul className="acc-list" data-testid="acc-list">
        {accounts.map((a) => {
          const typeMeta = ACCOUNT_TYPES.find((x) => x.key === a.type);
          const converted = convert(a.balance, a.currency, base, state.fxRates);
          return (
            <li key={a.id} className={`acc-card ${a.includeInForecast ? "" : "acc-off"}`} data-testid="acc-item">
              <div className="acc-top">
                <div>
                  <strong>{a.name}</strong>
                  <span className="quiet"> · {typeMeta ? t(typeMeta.en, typeMeta.zh) : a.type}</span>
                </div>
                <div className="acc-bal">
                  <strong className={`num ${a.balance < 0 ? "neg" : ""}`}>{cashIn(a.balance, a.currency, true)}</strong>
                  {a.currency !== base && <small className="quiet num">≈ {cash(converted, true)}</small>}
                </div>
              </div>
              <div className="acc-controls">
                <label className="acc-check">
                  <input
                    type="checkbox"
                    checked={a.includeInForecast}
                    onChange={(e) => updateAccount(a.id, { includeInForecast: e.target.checked })}
                  />
                  <span>{t("Include in forecast", "计入现金流预报")}</span>
                </label>
                <div className="acc-inline-edit">
                  <span className="prefix">{sym(a.currency)}</span>
                  <input
                    key={`${a.id}-${a.balance}`}
                    inputMode="decimal"
                    defaultValue={String(a.balance)}
                    aria-label={t(`Balance for ${a.name}`, `${a.name} 余额`)}
                    onBlur={(e) => {
                      const n = parseAmount(e.target.value);
                      if (Number.isFinite(n) && n !== a.balance) updateAccount(a.id, { balance: n });
                    }}
                  />
                  {accounts.length > 1 && (
                    <button className="x" onClick={() => removeAccount(a.id)} aria-label={t("Remove account", "删除账户")}>
                      ×
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {adding ? (
        <form className="fields new-goal" onSubmit={addAccount} data-testid="acc-form">
          <div>
            <label htmlFor="acc-name">{t("Account name", "账户名称")}</label>
            <input id="acc-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("WeChat Pay / TD Checking", "微信零钱 / 招行储蓄卡")} required data-testid="acc-name" />
          </div>
          <div>
            <label htmlFor="acc-type">{t("Type", "类型")}</label>
            <select id="acc-type" value={type} onChange={(e) => setType(e.target.value as AccountType)}>
              {ACCOUNT_TYPES.map((tp) => (
                <option key={tp.key} value={tp.key}>
                  {t(tp.en, tp.zh)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="acc-cur">{t("Currency", "币种")}</label>
            <select id="acc-cur" value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)} data-testid="acc-currency">
              {CURRENCY_LIST.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.sym} · {lang === "zh" ? c.zh : c.en}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="acc-bal">{t("Current balance", "当前余额")}</label>
            <span className="row-in">
              <span className="prefix">{sym(currency)}</span>
              <input id="acc-bal" inputMode="decimal" value={balanceStr} onChange={(e) => setBalanceStr(e.target.value)} placeholder="1000" required data-testid="acc-balance" />
            </span>
          </div>
          <label className="acc-check">
            <input type="checkbox" checked={includeInForecast} onChange={(e) => setIncludeInForecast(e.target.checked)} />
            <span>{t("Include in everyday cashflow forecast", "计入日常现金流预报（应急存款可取消勾选）")}</span>
          </label>
          <div className="form-actions">
            <button type="button" className="btn" onClick={() => setAdding(false)}>
              {t("Cancel", "取消")}
            </button>
            <button className="btn primary" data-testid="acc-save">
              {t("Add account", "添加账户")}
            </button>
          </div>
        </form>
      ) : atFreeLimit ? (
        <div className="upgrade-card" data-testid="acc-pro-gate">
          <p>
            <strong>{t("Multi-account & Live FX is a Pro feature", "多账户与多币种实时汇率属于 Pro 功能")}</strong>
          </p>
          <p className="quiet">
            {t(
              "Track unlimited checking, credit cards, WeChat Pay, and Alipay wallets with automatic live FX conversion into your base currency.",
              "升级 Pro 即可添加无限储蓄卡、信用卡、微信零钱与支付宝，并按实时汇率自动合并折算。",
            )}
          </p>
          <a href="/pricing" className="btn primary small">
            {t("Upgrade to Pro", "升级到 Pro")}
          </a>
        </div>
      ) : (
        <button className="link add" onClick={() => setAdding(true)} data-testid="acc-add">
          + {t("Add account / wallet", "添加账户或钱包")}
        </button>
      )}

      {foreignCurrencies.length > 0 && (
        <section className="panel-card fx-panel" aria-label={t("Active exchange rates", "当前生效汇率")}>
          <h2>{t(`Active FX rates → ${base}`, `当前换算汇率 → ${base}`)}</h2>
          <ul className="rows">
            {foreignCurrencies.map((fc) => (
              <li key={fc}>
                <span>
                  1 {fc} → {base}
                </span>
                <span className="num">{pairRate(fc, base, state.fxRates).toFixed(4)}</span>
              </li>
            ))}
          </ul>
          <p className="quiet">
            {state.fxUpdatedAt
              ? t(`Updated ${state.fxUpdatedAt.slice(0, 10)}`, `更新于 ${state.fxUpdatedAt.slice(0, 10)}`)
              : t("Using built-in baseline rates. Tap Refresh FX for live market rates.", "当前使用内置基准汇率，点右上角可拉取实时市场汇率。")}
          </p>
        </section>
      )}
    </section>
  );
}
