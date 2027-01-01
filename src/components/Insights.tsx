"use client";

/**
 * Insights & AI Cashflow Advisor:
 *   1. Zero-hallucination AI Cashflow Advisor (Health diagnosis / Can I afford? / Optimize)
 *   2. Monthly Cashflow KPIs (Income, Bills, Net Surplus, Savings Rate, Runway)
 *   3. 30-day Projected Balance Curve (inline SVG with safety line & zero reference)
 *   4. 30-day Categorized Spending Breakdown + recent categorized entries
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { buildAdvisorFacts, templateAdvice, type AdvisorMode, type AdvisorResult, type AffordQuery } from "@/lib/advisor";
import { computeAnalytics } from "@/lib/analytics";
import { project, removeSpendEntry } from "@/lib/model";
import type { PlanTier } from "@/lib/plans";
import type { State } from "@/lib/types";
import { cash, cashIn, dateLong, parseAmount, SPEND_CATEGORIES, sym, tr, type Lang } from "@/lib/ui";

export function Insights({
  state,
  today,
  lang,
  plan,
  initialAfford,
  onClearInitialAfford,
  onChange,
}: {
  state: State;
  today: string;
  lang: Lang;
  plan: PlanTier;
  initialAfford?: AffordQuery | null;
  onClearInitialAfford?: () => void;
  onChange: (s: State) => void;
}) {
  const t = tr(lang);
  const analytics = useMemo(() => computeAnalytics(state, today), [state, today]);
  const forecast30 = useMemo(() => project(state, today, state.extras, 30), [state, today]);

  const [mode, setMode] = useState<AdvisorMode>(initialAfford ? "afford" : "diagnose");
  const [affordLabel, setAffordLabel] = useState(initialAfford?.label ?? "");
  const [affordAmount, setAffordAmount] = useState(initialAfford ? String(initialAfford.amount) : "");
  const [affordDate, setAffordDate] = useState(initialAfford?.date ?? today);
  const [submittedAfford, setSubmittedAfford] = useState<AffordQuery | undefined>(initialAfford ?? undefined);

  const [result, setResult] = useState<AdvisorResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    if (initialAfford) {
      setMode("afford");
      setAffordLabel(initialAfford.label);
      setAffordAmount(String(initialAfford.amount));
      setAffordDate(initialAfford.date);
      setSubmittedAfford(initialAfford);
      onClearInitialAfford?.();
    }
  }, [initialAfford, onClearInitialAfford]);

  const facts = useMemo(
    () => buildAdvisorFacts(state, today, mode === "afford" ? submittedAfford : undefined),
    [state, today, mode, submittedAfford],
  );

  const instant = useMemo(() => templateAdvice(facts, mode, lang), [facts, mode, lang]);

  const askAi = useCallback(
    async (runMode: AdvisorMode, query?: AffordQuery) => {
      const f = buildAdvisorFacts(state, today, runMode === "afford" ? query : undefined);
      const local = templateAdvice(f, runMode, lang);
      setResult(local);
      setLoading(true);
      setQuotaExceeded(false);
      try {
        const res = await fetch("/api/advisor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: runMode, lang, facts: f }),
        });
        if (!res.ok) return;
        const j = (await res.json()) as AdvisorResult & { quotaExceeded?: boolean };
        if (j.headline && Array.isArray(j.bullets)) {
          setResult(j);
          setQuotaExceeded(!!j.quotaExceeded);
        }
      } catch {
        /* deterministic template already shown */
      } finally {
        setLoading(false);
      }
    },
    [state, today, lang],
  );

  // Run advisor cleanly when switching to diagnose / optimize or when initialAfford arrives
  useEffect(() => {
    if (mode === "afford" && !submittedAfford) {
      setResult(null);
      return;
    }
    askAi(mode, submittedAfford);
  }, [mode, submittedAfford, askAi]);

  const shown = result ?? (mode === "afford" && !submittedAfford ? null : instant);

  const parsedAfford = parseAmount(affordAmount);
  const affordValid = Number.isFinite(parsedAfford) && parsedAfford > 0;

  const submitAfford = (e: React.FormEvent) => {
    e.preventDefault();
    if (!affordValid) return;
    setSubmittedAfford({
      label: affordLabel.trim() || t("Purchase", "消费"),
      amount: parsedAfford,
      date: affordDate >= today ? affordDate : today,
    });
  };

  // Build SVG path for 30-day balance trajectory
  const chart = useMemo(() => {
    const pts = forecast30.days;
    if (!pts.length) return null;
    const W = 480;
    const H = 140;
    const padY = 14;
    const vals = [...pts.map((d) => d.end), state.safety, 0];
    const min = Math.min(...vals);
    const max = Math.max(...vals, state.safety + 1);
    const span = Math.max(1, max - min);
    const xOf = (i: number) => (pts.length === 1 ? W / 2 : (i / (pts.length - 1)) * W);
    const yOf = (v: number) => H - padY - ((v - min) / span) * (H - padY * 2);
    const line = pts.map((d, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(d.end).toFixed(1)}`).join(" ");
    const area = `${line} L${W},${H} L0,${H} Z`;
    return { W, H, line, area, safetyY: yOf(state.safety), zeroY: yOf(0), min, max };
  }, [forecast30.days, state.safety]);

  const recentEntries = useMemo(() => [...(state.entries ?? [])].slice(-12).reverse(), [state.entries]);

  const verdictLabel = (v: NonNullable<AdvisorResult["verdict"]>) =>
    v === "comfortable"
      ? t("Comfortable", "放心可买")
      : v === "caution"
        ? t("Workable with care", "可买但偏紧")
        : v === "tight"
          ? t("Dips below safety line", "会破安全线")
          : t("Risk of overdraft", "有透支风险");

  return (
    <section className="insights" aria-labelledby="ins-h" data-testid="insights">
      <div className="ins-head">
        <h1 id="ins-h">{t("Insights & AI Advisor", "分析与 AI 顾问")}</h1>
        <span className="tag">{plan === "pro" ? "Pro" : t("Free", "免费版")}</span>
      </div>

      {/* Part 1: Zero-Hallucination AI Cashflow Advisor */}
      <section className="advisor-card" aria-labelledby="adv-h" data-testid="advisor">
        <div className="advisor-top">
          <div>
            <h2 id="adv-h">{t("Cashcast AI Advisor", "Cashcast 现金流 AI 顾问")}</h2>
            <p className="quiet">{t("Every number is computed deterministically; AI never invents figures.", "每个数字均由现金流引擎精确算出，AI 只做清晰解读，绝不编造金额。")}</p>
          </div>
          <span className="tag" data-testid="advisor-source">
            {loading ? t("Thinking…", "分析中…") : shown?.source === "gemini" ? "Gemini · Verified" : t("Verified math", "确定性引擎")}
          </span>
        </div>

        <div className="seg advisor-tabs" role="tablist">
          {(
            [
              ["diagnose", "Health check", "现金流诊断"],
              ["afford", "Can I afford?", "大额消费评估"],
              ["optimize", "Optimize", "省钱与挪期"],
            ] as [AdvisorMode, string, string][]
          ).map(([m, en, zh]) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              data-testid={`adv-tab-${m}`}
            >
              {t(en, zh)}
            </button>
          ))}
        </div>

        {mode === "afford" && (
          <form className="afford-form" onSubmit={submitAfford} data-testid="afford-form">
            <input
              value={affordLabel}
              onChange={(e) => setAffordLabel(e.target.value)}
              placeholder={t("What are you buying? (e.g. Flight, Laptop)", "打算买什么？（如：机票、电脑）")}
              aria-label={t("Item name", "消费项目")}
              data-testid="afford-label"
            />
            <div className="afford-row">
              <label className="money-in afford-amt">
                <span aria-hidden="true">{sym()}</span>
                <input
                  inputMode="decimal"
                  value={affordAmount}
                  onChange={(e) => setAffordAmount(e.target.value)}
                  placeholder="300"
                  aria-label={t("Amount", "金额")}
                  data-testid="afford-amount"
                />
              </label>
              <input
                type="date"
                value={affordDate}
                min={today}
                onChange={(e) => e.target.value && setAffordDate(e.target.value)}
                aria-label={t("Date", "日期")}
                data-testid="afford-date"
              />
              <button className="btn primary small" disabled={!affordValid || loading} data-testid="afford-go">
                {t("Check", "评估")}
              </button>
            </div>
          </form>
        )}

        {shown && (
          <div className="advisor-body" data-testid="advisor-result">
            {shown.verdict && (
              <span className={`verdict v-${shown.verdict}`} data-testid="afford-verdict">
                {verdictLabel(shown.verdict)}
              </span>
            )}
            <p className="advisor-headline">{shown.headline}</p>
            <ul className="advisor-bullets">
              {shown.bullets.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
            <div className="advisor-meta">
              {shown.quota && (
                <span className="quiet">
                  {t(
                    `AI checks this month: ${shown.quota.used} / ${shown.quota.limit}`,
                    `本月 AI 次数：${shown.quota.used} / ${shown.quota.limit}`,
                  )}
                </span>
              )}
              {quotaExceeded && (
                <a href="/pricing" className="link">
                  {t("Upgrade to Pro for unlimited AI →", "升级 Pro 解锁不限次 AI 顾问 →")}
                </a>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Part 2: Monthly Cashflow KPI Grid */}
      <section className="kpi-grid" aria-label={t("Monthly overview", "月度概览")}>
        <div className="kpi">
          <span className="quiet">{t("Monthly income", "月均收入")}</span>
          <strong className="num in">{cash(analytics.monthlyIncome)}</strong>
        </div>
        <div className="kpi">
          <span className="quiet">{t("Bills & subs", "固定账单与订阅")}</span>
          <strong className="num">{cash(analytics.monthlyBills + analytics.monthlySubs)}</strong>
        </div>
        <div className="kpi">
          <span className="quiet">{t("Projected net / mo", "预计月净结余")}</span>
          <strong className={`num ${analytics.monthlyNet >= 0 ? "in" : "neg"}`}>{cash(analytics.monthlyNet)}</strong>
        </div>
        <div className="kpi">
          <span className="quiet">{t("Savings rate / Runway", "储蓄率 / 续航")}</span>
          <strong className="num">
            {analytics.monthlyIncome > 0 ? `${analytics.savingsRate}%` : `${analytics.runwayDays}${t("d", "天")}`}
          </strong>
        </div>
      </section>

      {/* Part 3: 30-day Projected Balance Trajectory */}
      {chart && (
        <section className="panel-card" aria-labelledby="curve-h">
          <div className="panel-head">
            <h2 id="curve-h">{t("30-day balance trajectory", "未来 30 天余额走势")}</h2>
            <span className="quiet num">
              {t(`Low: ${cash(analytics.lowestBalance)} on ${dateLong(analytics.lowestDate, lang)}`, `最低 ${cash(analytics.lowestBalance)}（${dateLong(analytics.lowestDate, lang)}）`)}
            </span>
          </div>
          <svg className="curve-svg" viewBox={`0 0 ${chart.W} ${chart.H}`} preserveAspectRatio="none" role="img" aria-label={t("30-day projected balance chart", "未来 30 天余额曲线图")}>
            <defs>
              <linearGradient id="ccCurveFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--rain)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--rain)" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            <line x1="0" y1={chart.safetyY} x2={chart.W} y2={chart.safetyY} stroke="var(--sun)" strokeWidth="1.5" strokeDasharray="5 4" />
            {chart.min < 0 && <line x1="0" y1={chart.zeroY} x2={chart.W} y2={chart.zeroY} stroke="var(--danger)" strokeWidth="1.2" strokeDasharray="3 3" />}
            <path d={chart.area} fill="url(#ccCurveFill)" />
            <path d={chart.line} fill="none" stroke="var(--rain)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div className="curve-legend quiet">
            <span>
              <i className="leg-dot leg-line" /> {t("Projected balance", "预计余额")}
            </span>
            <span>
              <i className="leg-dot leg-safe" /> {t(`Safety line (${cash(state.safety)})`, `安全线（${cash(state.safety)}）`)}
            </span>
          </div>
        </section>
      )}

      {/* Part 4: 30-day Category Breakdown */}
      <section className="panel-card" aria-labelledby="cat-h">
        <div className="panel-head">
          <h2 id="cat-h">{t("Spending by category (30 days)", "近 30 天分类花销")}</h2>
          <span className="quiet num">{cash(analytics.logged30Total)}</span>
        </div>
        {analytics.categories.length > 0 ? (
          <ul className="cat-bars" data-testid="cat-breakdown">
            {analytics.categories.map((c) => {
              const meta = SPEND_CATEGORIES.find((x) => x.key === c.category) ?? SPEND_CATEGORIES[SPEND_CATEGORIES.length - 1];
              return (
                <li key={c.category}>
                  <div className="cat-bar-top">
                    <span>
                      <i className="cat-dot" style={{ background: meta.color }} />
                      {t(meta.en, meta.zh)}
                      <small className="quiet"> · {c.count}</small>
                    </span>
                    <span className="num">
                      {cash(c.total)} <small className="quiet">{c.pct}%</small>
                    </span>
                  </div>
                  <div className="cat-track">
                    <span style={{ width: `${Math.max(4, c.pct)}%`, background: meta.color }} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="quiet">
            {t(
              "Log categorized spending on Today or import a statement to see your category breakdown.",
              "在「今天」记几笔带分类的花销，或导入账单，这里会自动汇总近 30 天消费结构。",
            )}
          </p>
        )}

        {recentEntries.length > 0 && (
          <details className="entry-details">
            <summary>{t(`Recent logged expenses (${recentEntries.length})`, `最近记录的花销（${recentEntries.length} 笔）`)}</summary>
            <ul className="tried">
              {recentEntries.map((e) => {
                const meta = SPEND_CATEGORIES.find((x) => x.key === e.category);
                return (
                  <li key={e.id}>
                    <span>
                      {dateLong(e.date, lang)} · {meta ? t(meta.en, meta.zh) : e.category}
                      {e.note ? ` · ${e.note}` : ""}{" "}
                      <strong className="num">{cashIn(e.amount, e.currency ?? state.currency, true)}</strong>
                    </span>
                    <button className="x" onClick={() => onChange(removeSpendEntry(state, e.id))} aria-label={t("Remove", "删除")}>
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </section>
    </section>
  );
}
