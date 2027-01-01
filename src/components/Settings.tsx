"use client";

import { useEffect, useRef, useState } from "react";
import { sunnyLine } from "@/lib/forecast";
import { buildBillsICS } from "@/lib/ics";
import { convertStateCurrency, effectiveDaily } from "@/lib/model";
import { limitsFor, type PlanTier } from "@/lib/plans";
import { exportFile, validate } from "@/lib/store";
import type { CurrencyCode, State } from "@/lib/types";
import { cash, CURRENCY_LIST, dateLong, isCurrency, parseAmount, sym, tr, type Lang } from "@/lib/ui";
import type { SessionUser } from "./AuthSheet";

const num = parseAmount;

function Field({ id, label, value, signed, onSave }: { id: string; label: string; value: number; signed?: boolean; onSave: (n: number) => void }) {
  const [v, setV] = useState(String(value));
  useEffect(() => {
    setV(String(value));
  }, [value]);
  const n = num(v);
  const ok = v.trim() !== "" && Number.isFinite(n) && (signed || n >= 0);
  return (
    <div>
      <dt>
        <label htmlFor={id}>{label}</label>
      </dt>
      <dd>
        <span className="prefix">{sym()}</span>
        <input
          id={id}
          inputMode="decimal"
          value={v}
          onChange={(e) => setV(e.target.value)}
          onBlur={() => ok && n !== value && onSave(n)}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
      </dd>
    </div>
  );
}

export function Settings({
  state,
  lang,
  today,
  user,
  plan,
  syncStatus,
  syncPass,
  onSetSyncPass,
  onSyncNow,
  onOpenAuth,
  onSignOut,
  onDeleteAccount,
  onChange,
  onEdit,
  onImportCSV,
  onWipe,
}: {
  state: State;
  lang: Lang;
  today: string;
  user: SessionUser | null;
  plan: PlanTier;
  syncStatus: string | null;
  syncPass: string;
  onSetSyncPass: (pass: string) => void;
  onSyncNow: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => Promise<void>;
  onChange: (s: State) => void;
  onEdit: () => void;
  onImportCSV: () => void;
  onWipe: () => void;
}) {
  const t = tr(lang);
  const [sure, setSure] = useState(false);
  const [sureAcct, setSureAcct] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendingCur, setPendingCur] = useState<CurrencyCode | null>(null);
  const [passInput, setPassInput] = useState(syncPass);
  const [portalBusy, setPortalBusy] = useState(false);
  const backup = useRef<HTMLInputElement>(null);
  const limits = limitsFor(plan);

  const download = () => {
    const url = URL.createObjectURL(exportFile(state));
    const a = document.createElement("a");
    a.href = url;
    a.download = `cashcast-backup-${today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadICS = () => {
    if (!limits.icsExport && state.source !== "demo") {
      setMsg(t("Bill calendar export (.ics) is a Pro feature.", "账单日历导出（.ics）属于 Pro 功能。"));
      return;
    }
    const blob = new Blob([buildBillsICS(state, today, lang)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cashcast-bills-${today}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg(t("Calendar file (.ics) exported. Open it in Apple or Google Calendar.", "已导出 .ics 日历文件，可直接导入 Apple 或 Google 日历。"));
  };

  const openBillingPortal = async () => {
    setPortalBusy(true);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const j = (await res.json().catch(() => ({}))) as { url?: string };
      if (res.ok && j.url) window.location.assign(j.url);
      else setMsg(t("Could not open Stripe billing portal right now.", "暂时无法打开账单管理页面。"));
    } finally {
      setPortalBusy(false);
    }
  };

  const restore = async (f: File) => {
    try {
      const s = validate(JSON.parse(await f.text()));
      if (!s) throw new Error("shape");
      onChange({ ...s, updatedAt: Date.now() });
      setMsg(t("Backup restored.", "备份已恢复。"));
    } catch {
      setMsg(t("That isn't a Cashcast backup.", "这不是 Cashcast 的备份文件。"));
    }
  };

  const cur = state.currency ?? "CAD";

  return (
    <section className="settings" aria-labelledby="s-h">
      <h1 id="s-h">{t("Settings", "设置")}</h1>

      {/* Account, Plan & Cloud Sync Card */}
      <section className="panel-card account-panel" aria-label={t("Account and sync", "账号与云同步")} data-testid="account-panel">
        <div className="panel-head">
          <h2>{t("Account & Cloud Sync", "账号与多端云同步")}</h2>
          <span className={`tag ${plan === "pro" ? "pro-tag" : ""}`}>{plan === "pro" ? "Pro" : t("Free", "免费版")}</span>
        </div>
        {user ? (
          <>
            <p className="acct-email" data-testid="acct-email">
              <strong>{user.email}</strong>
              {user.currentPeriodEnd && (
                <small className="quiet">
                  {" "}
                  · {t(`Renews ${user.currentPeriodEnd.slice(0, 10)}`, `有效期至 ${user.currentPeriodEnd.slice(0, 10)}`)}
                </small>
              )}
            </p>
            <div className="acct-actions">
              {plan === "pro" ? (
                <>
                  <button className="btn small primary" onClick={onSyncNow} data-testid="sync-now">
                    {t("Sync now", "立即云同步")}
                  </button>
                  {user.hasBillingPortal && (
                    <button className="btn small" disabled={portalBusy} onClick={openBillingPortal}>
                      {portalBusy ? "…" : t("Manage billing", "管理订阅")}
                    </button>
                  )}
                </>
              ) : (
                <a href="/pricing" className="btn small primary" data-testid="settings-upgrade">
                  {t("Upgrade to Pro (Cloud Sync + FX + AI)", "升级 Pro（云同步 + 汇率 + AI）")}
                </a>
              )}
              <button className="btn small" onClick={onSignOut} data-testid="sign-out">
                {t("Sign out", "退出登录")}
              </button>
            </div>
            {syncStatus && (
              <p className="quiet" role="status" data-testid="sync-status">
                {syncStatus}
              </p>
            )}
            {plan === "pro" && (
              <details className="e2ee-box">
                <summary>{t("Zero-Knowledge sync passphrase (optional)", "零知识端到端加密口令（可选）")}</summary>
                <p className="quiet">
                  {t(
                    "Encrypts your synced snapshot with AES-GCM-256 in your browser before upload. Keep this passphrase safe — we cannot recover it.",
                    "开启后数据会在本地浏览器通过 AES-GCM-256 加密再上传，服务器无法查看明文。请务必牢记口令。",
                  )}
                </p>
                <div className="e2ee-row">
                  <input
                    type="password"
                    value={passInput}
                    onChange={(e) => setPassInput(e.target.value)}
                    placeholder={t("Leave blank for standard cloud sync", "留空为标准云同步")}
                    aria-label={t("Sync passphrase", "加密口令")}
                    data-testid="e2ee-pass"
                  />
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => {
                      onSetSyncPass(passInput.trim());
                      setMsg(passInput.trim() ? t("Zero-knowledge passphrase saved on this device.", "加密口令已保存在本机。") : t("Encryption passphrase cleared.", "已取消端到端加密口令。"));
                    }}
                  >
                    {t("Save", "保存")}
                  </button>
                </div>
              </details>
            )}
          </>
        ) : (
          <>
            <p className="quiet">
              {t(
                "Using Cashcast locally on this device (no account required). Sign in to enable Pro multi-device cloud sync.",
                "当前为纯本地隐私模式（免注册）。登录账号即可订阅 Pro 并开启手机/电脑多端云同步。",
              )}
            </p>
            <div className="acct-actions">
              <button className="btn small primary" onClick={onOpenAuth} data-testid="settings-signin">
                {t("Sign in / Create account", "登录 / 注册账号")}
              </button>
              <a href="/pricing" className="btn small">
                {t("See Pro plans", "查看 Pro 方案")}
              </a>
            </div>
          </>
        )}
      </section>

      <dl className="fields">
        <Field
          id="s-bal"
          signed
          label={t(`Balance on ${dateLong(state.asOf, lang)}`, `${dateLong(state.asOf, lang)} 的余额`)}
          value={state.balance}
          onSave={(n) => onChange({ ...state, balance: n, asOf: today, updatedAt: Date.now() })}
        />
        <Field id="s-safe" label={t("Safety line", "安全线")} value={state.safety} onSave={(n) => onChange({ ...state, safety: n, updatedAt: Date.now() })} />
        <Field id="s-daily" label={t("Everyday spending per day", "每天日常花销")} value={state.daily} onSave={(n) => onChange({ ...state, daily: n, updatedAt: Date.now() })} />
        <div>
          <dt>
            <label htmlFor="s-pct">{t("Payday: suggest saving", "发薪日建议存下多余的")}</label>
          </dt>
          <dd>
            <select id="s-pct" value={Math.round(state.savePct * 100)} onChange={(e) => onChange({ ...state, savePct: Number(e.target.value) / 100, updatedAt: Date.now() })}>
              {[0, 25, 50, 75, 100].map((p) => (
                <option key={p} value={p}>
                  {p}%
                </option>
              ))}
            </select>
          </dd>
        </div>
        <div>
          <dt>
            <label htmlFor="s-cur">{t("Base currency", "主显示货币")}</label>
          </dt>
          <dd>
            <select
              id="s-cur"
              data-testid="currency"
              value={pendingCur ?? cur}
              onChange={(e) => {
                if (!isCurrency(e.target.value)) return;
                const nextCur = e.target.value;
                if (nextCur === cur) {
                  setPendingCur(null);
                  return;
                }
                setPendingCur(nextCur);
              }}
            >
              {CURRENCY_LIST.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.sym} · {lang === "zh" ? c.zh : c.en}
                </option>
              ))}
            </select>
          </dd>
        </div>
      </dl>

      {pendingCur && pendingCur !== cur ? (
        <div className="cur-prompt" data-testid="currency-mode">
          <p className="quiet">
            {t(`Switch from ${cur} to ${pendingCur}:`, `从 ${cur} 切换到 ${pendingCur}：`)}
          </p>
          <div className="acct-actions">
            <button
              className="btn small"
              onClick={() => {
                onChange({ ...state, currency: pendingCur, updatedAt: Date.now() });
                setPendingCur(null);
              }}
              data-testid="cur-symbol-only"
            >
              {t("Symbol only", "只换符号")}
            </button>
            <button
              className="btn small primary"
              onClick={() => {
                onChange(convertStateCurrency(state, pendingCur));
                setPendingCur(null);
              }}
              data-testid="cur-fx-convert"
            >
              {t("Convert amounts via FX", "按汇率换算全部金额")}
            </button>
            <button className="link" onClick={() => setPendingCur(null)}>
              {t("Cancel", "取消")}
            </button>
          </div>
        </div>
      ) : (
        <p className="quiet">
          {t("Switch currency anytime — keep symbols only or convert every amount with live FX.", "可随时切换主货币，支持「只换符号」或「按实时汇率换算金额」。")}
        </p>
      )}

      <ul className="rows">
        <li>
          <span>{t("Pay, bills and subscriptions", "收入、固定支出和订阅")}</span>
          <button className="link" onClick={onEdit}>
            {t("Edit", "编辑")}
          </button>
        </li>
        <li>
          <span>{t("Bank / WeChat / Alipay history", "导入银行 / 微信 / 支付宝账单")}</span>
          <button className="link" onClick={onImportCSV}>
            {t("Import", "导入")}
          </button>
        </li>
        <li>
          <span>{t("Bills & paydays calendar (.ics)", "账单与发薪日历（.ics）")}</span>
          <button className="link" onClick={downloadICS} data-testid="export-ics">
            {t("Export .ics", "导出日历")}
          </button>
        </li>
        <li>
          <span>{t("Backup file", "备份文件")}</span>
          <span className="row-actions">
            <button className="link" onClick={download} data-testid="export">
              {t("Export", "导出")}
            </button>
            <button className="link" onClick={() => backup.current?.click()}>
              {t("Restore", "恢复")}
            </button>
          </span>
        </li>
        <li>
          <span>{t("Everything on this device", "本机上的所有数据")}</span>
          {sure ? (
            <span className="row-actions">
              <button className="link" onClick={() => setSure(false)}>
                {t("Keep", "保留")}
              </button>
              <button className="link danger" onClick={onWipe} data-testid="wipe-confirm">
                {t("Delete now", "立即删除")}
              </button>
            </span>
          ) : (
            <button className="link danger" onClick={() => setSure(true)} data-testid="wipe">
              {t("Delete", "删除")}
            </button>
          )}
        </li>
        {user && (
          <li>
            <span>{t("Cloud account & synced data", "云端账号与同步数据")}</span>
            {sureAcct ? (
              <span className="row-actions">
                <button className="link" onClick={() => setSureAcct(false)}>
                  {t("Keep", "保留")}
                </button>
                <button className="link danger" onClick={onDeleteAccount} data-testid="delete-acct-confirm">
                  {t("Delete permanently", "永久注销")}
                </button>
              </span>
            ) : (
              <button className="link danger" onClick={() => setSureAcct(true)} data-testid="delete-acct">
                {t("Delete account", "注销账号")}
              </button>
            )}
          </li>
        )}
      </ul>
      {msg && (
        <p className="quiet" role="status">
          {msg}
        </p>
      )}
      <input
        ref={backup}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="restore"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) restore(f);
          e.target.value = "";
        }}
      />
      <p className="quiet">
        {t(`Sunny days above ${cash(sunnyLine(state.safety, effectiveDaily(state, today)))}.`, `余额高于 ${cash(sunnyLine(state.safety, effectiveDaily(state, today)))} 为晴。`)}
      </p>
    </section>
  );
}
