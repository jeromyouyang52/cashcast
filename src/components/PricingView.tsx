"use client";

import { useEffect, useState } from "react";
import { PRICING, type BillingCycle } from "@/lib/plans";
import { initialLang, saveLang, tr, type Lang } from "@/lib/ui";
import { AuthSheet, type SessionUser } from "./AuthSheet";
import { Lock, Logo } from "./Icons";

interface BillingStatus {
  billingEnabled: boolean;
  user: SessionUser | null;
}

export function PricingView() {
  const [lang, setLangState] = useState<Lang>("en");
  const [cycle, setCycle] = useState<BillingCycle>("annual");
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [pendingCheckout, setPendingCheckout] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const t = tr(lang);

  useEffect(() => {
    setLangState(initialLang());
    fetch("/api/billing/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: BillingStatus) => setStatus(j))
      .catch(() => setStatus({ billingEnabled: false, user: null }));
  }, []);

  const setLang = (l: Lang) => {
    setLangState(l);
    saveLang(l);
  };

  const startCheckout = async (userOverride?: SessionUser) => {
    const user = userOverride ?? status?.user;
    if (!user) {
      setPendingCheckout(true);
      setAuthOpen(true);
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cycle, requestId: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) }),
      });
      const j = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (res.ok && j.url) {
        window.location.assign(j.url);
        return;
      }
      if (j.error === "BILLING_UNAVAILABLE" || j.error === "PRICE_NOT_CONFIGURED") {
        setMsg(t("Stripe billing is not yet live on this deployment. Your Free plan works fully right now.", "当前部署尚未开启 Stripe 结算，免费版功能可立即完整使用。"));
      } else {
        setMsg(t("Could not start checkout. Please try again.", "暂时无法打开支付页面，请稍后再试。"));
      }
    } catch {
      setMsg(t("Network error starting checkout.", "网络异常，请稍后重试。"));
    } finally {
      setBusy(false);
    }
  };

  const openPortal = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const j = (await res.json().catch(() => ({}))) as { url?: string };
      if (res.ok && j.url) window.location.assign(j.url);
      else setMsg(t("Billing portal unavailable right now.", "暂时无法打开账单门户。"));
    } finally {
      setBusy(false);
    }
  };

  const rows: { feature: [string, string]; free: [string, string]; pro: [string, string] }[] = [
    { feature: ["Daily safe-to-spend & 30-day weather", "今日额度与 30 天现金流天气"], free: ["Included", "包含"], pro: ["Included", "包含"] },
    { feature: ["Extended 90-day weather forecast", "90 天超长现金流预报"], free: ["—", "—"], pro: ["Included", "包含"] },
    { feature: ["Accounts & wallets", "账户与钱包数量"], free: ["1 account", "1 个账户"], pro: ["Unlimited (Bank, Credit, WeChat, Alipay)", "不限（银行卡/信用卡/微信/支付宝）"] },
    { feature: ["Multi-currency real FX conversion", "多币种实时汇率自动折算"], free: ["Symbol only", "仅换符号"], pro: ["Live FX + custom overrides", "实时汇率 + 自定义汇率"] },
    { feature: ["Categorized daily logging & smart import merge", "多笔分类记账与增量账单合并"], free: ["Included", "包含"], pro: ["Included + full 30-day analytics", "包含 + 完整 30 天消费趋势分析"] },
    { feature: ["AI Cashflow Advisor (zero-hallucination)", "零幻觉 AI 现金流顾问"], free: ["5 / month", "每月 5 次"], pro: ["Unlimited (500 / month)", "不限次数（500 次/月）"] },
    { feature: ["Multi-device cloud sync + Zero-Knowledge E2EE", "手机/电脑云同步 + 零知识加密"], free: ["Local backup file", "本地备份文件"], pro: ["Automatic encrypted cloud sync", "自动端到端加密云同步"] },
    { feature: ["Bill & payday calendar export (.ics)", "账单与发薪日历导出（.ics）"], free: ["—", "—"], pro: ["Apple / Google Calendar", "支持 Apple / Google 日历"] },
    { feature: ["Savings goals", "存钱目标"], free: ["Up to 3", "最多 3 个"], pro: ["Up to 20", "最多 20 个"] },
  ];

  const isPro = status?.user?.plan === "pro";

  return (
    <main className="shell wide pricing-page">
      <header className="land-nav">
        <a href="/" className="brand">
          <Logo /> <span className="brand-word">Cashcast</span>
        </a>
        <nav className="land-nav-links">
          <a href="/">{t("App", "进入应用")}</a>
          <a href="/privacy">{t("Privacy", "隐私")}</a>
          <button className="link" onClick={() => setLang(lang === "zh" ? "en" : "zh")} lang={lang === "zh" ? "en" : "zh"}>
            {lang === "zh" ? "English" : "中文"}
          </button>
          {status?.user ? (
            <span className="pill-badge">{status.user.plan === "pro" ? "Pro" : status.user.email}</span>
          ) : (
            <button className="btn small" onClick={() => { setPendingCheckout(false); setAuthOpen(true); }} data-testid="pricing-signin">
              {t("Sign in", "登录")}
            </button>
          )}
        </nav>
      </header>

      <section className="pricing-hero">
        <span className="tag">{t("Simple, transparent pricing", "透明定价 · 无隐藏费用")}</span>
        <h1>{t("Free forever on one device. Pro for multi-currency & sync.", "单设备核心功能永久免费，Pro 解锁跨境多账户与云同步。")}</h1>
        <p className="quiet">
          {t(
            `Start Pro with a ${PRICING.trialDays}-day free trial and ${PRICING.refundGuaranteeDays}-day money-back guarantee. Cancel in one click anytime.`,
            `Pro 首次订阅享 ${PRICING.trialDays} 天免费试用与 ${PRICING.refundGuaranteeDays} 天无理由退款保障，随时一键取消。`,
          )}
        </p>

        <div className="billing-toggle" role="radiogroup" aria-label={t("Billing cycle", "计费周期")}>
          <button type="button" role="radio" aria-checked={cycle === "monthly"} className={cycle === "monthly" ? "on" : ""} onClick={() => setCycle("monthly")} data-testid="cycle-monthly">
            {t("Monthly", "按月付")}
          </button>
          <button type="button" role="radio" aria-checked={cycle === "annual"} className={cycle === "annual" ? "on" : ""} onClick={() => setCycle("annual")} data-testid="cycle-annual">
            {t("Annual", "按年付")} <span className="save-pill">{t(`Save ${PRICING.annualSavePct}%`, `省 ${PRICING.annualSavePct}%`)}</span>
          </button>
        </div>
      </section>

      {msg && (
        <p className="pp-msg" role="status" data-testid="pricing-msg">
          {msg}
        </p>
      )}

      <div className="plan-grid">
        <article className="plan-card">
          <div className="plan-head">
            <h2>{t("Free", "免费版")}</h2>
            <p className="quiet">{t("For getting clarity on one device, zero login.", "适合单设备每日记账与 30 天预报，免注册。")}</p>
          </div>
          <div className="plan-price num">
            <strong>US$0</strong>
            <span>{t("forever", "永久免费")}</span>
          </div>
          <ul className="plan-list">
            <li>{t("Daily safe-to-spend & 30-day cashflow weather", "每日可花额度与 30 天现金流天气")}</li>
            <li>{t("WeChat Pay, Alipay & 15+ bank CSV/XLSX import", "微信、支付宝及 15+ 家海内外银行账单导入")}</li>
            <li>{t("Multi-entry categorized daily logging", "每日多笔分类记账")}</li>
            <li>{t("5 AI Cashflow Advisor checks / month", "每月 5 次零幻觉 AI 现金流顾问")}</li>
            <li>{t("Local storage + JSON backup export", "纯本地隐私存储 + JSON 备份导出")}</li>
          </ul>
          <a href="/" className="btn plan-cta">
            {t("Start free — no sign-up", "立即免费使用")}
          </a>
        </article>

        <article className="plan-card featured" data-testid="plan-pro">
          <div className="plan-head">
            <div className="plan-title-row">
              <h2>Cashcast Pro</h2>
              <span className="tag pro-tag">{t("Most popular", "最受欢迎")}</span>
            </div>
            <p className="quiet">{t("For cross-border earners, multiple wallets, and multi-device peace of mind.", "适合多卡/跨境多币种人群与手机电脑无缝同步。")}</p>
          </div>
          <div className="plan-price num">
            <strong>US${cycle === "annual" ? PRICING.annualMonthlyUsd : PRICING.monthlyUsd}</strong>
            <span>
              {cycle === "annual"
                ? t(`/ month · billed US$${PRICING.annualUsd}/yr`, `/ 月 · 年付 US$${PRICING.annualUsd}`)
                : t("/ month · cancel anytime", "/ 月 · 随时取消")}
            </span>
          </div>
          <ul className="plan-list">
            <li>{t("Everything in Free, plus:", "包含免费版全部能力，外加：")}</li>
            <li>{t("Unlimited accounts (Checking, Credit, WeChat, Alipay)", "无限多账户（储蓄卡/信用卡/微信/支付宝）")}</li>
            <li>{t("Real-time multi-currency FX conversion across 10 currencies", "10 种货币实时汇率自动折算")}</li>
            <li>{t("Automatic cloud sync + optional Zero-Knowledge E2EE", "多端自动云同步 + 可选零知识端到端加密")}</li>
            <li>{t("90-day extended cashflow forecast & full analytics", "90 天超长现金流预报 + 完整消费趋势分析")}</li>
            <li>{t("Unlimited AI Cashflow Advisor + .ics bill calendar", "不限次 AI 现金流顾问 + 账单日历导出 (.ics)")}</li>
          </ul>
          {isPro ? (
            <button className="btn primary plan-cta" disabled={busy} onClick={openPortal} data-testid="manage-billing">
              {busy ? "…" : t("Manage Pro subscription", "管理 Pro 订阅")}
            </button>
          ) : (
            <button className="btn primary shine plan-cta" disabled={busy} onClick={() => startCheckout()} data-testid="upgrade-pro">
              {busy ? "…" : t(`Start ${PRICING.trialDays}-day free trial`, `开启 ${PRICING.trialDays} 天免费试用`)}
            </button>
          )}
          <p className="quiet plan-foot">
            <Lock /> {t("Secured by Stripe · 14-day money-back guarantee", "Stripe 安全结算 · 14 天无理由退款")}
          </p>
        </article>
      </div>

      <section className="compare-section" aria-labelledby="cmp-h">
        <h2 id="cmp-h">{t("Compare plans", "方案对比")}</h2>
        <div className="compare-wrap">
          <table className="compare-table">
            <thead>
              <tr>
                <th>{t("Feature", "功能")}</th>
                <th>{t("Free", "免费版")}</th>
                <th>Pro</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.feature[0]}>
                  <td>{t(...r.feature)}</td>
                  <td className="quiet">{t(...r.free)}</td>
                  <td><strong>{t(...r.pro)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="foot">
        <span>{t("A cash-flow calculator, not financial advice.", "现金流计算工具，不构成财务建议。")}</span>
        <nav>
          <a href="/">{t("Home", "首页")}</a>
          <a href="/privacy">{t("Privacy", "隐私")}</a>
          <a href="/terms">{t("Terms", "条款")}</a>
          <a href="/refund">{t("Refunds", "退款")}</a>
        </nav>
      </footer>

      {authOpen && (
        <AuthSheet
          lang={lang}
          reason={pendingCheckout ? t("Sign in or create an account to link your Pro subscription across devices.", "请先登录或注册账号，以便在多台设备上同步你的 Pro 权益。") : undefined}
          onClose={() => { setAuthOpen(false); setPendingCheckout(false); }}
          onAuth={(user) => {
            setStatus((prev) => ({ billingEnabled: prev?.billingEnabled ?? true, user }));
            if (pendingCheckout) {
              setPendingCheckout(false);
              startCheckout(user);
            }
          }}
        />
      )}
    </main>
  );
}
