"use client";

/**
 * Commercial storefront landing page shown on `/` before the user sets up their own data.
 * Keeps Cashcast's signature zero-friction front door (Start in 30s / Import / Try Sample)
 * while clearly communicating value, privacy architecture, multi-currency capabilities, and Pro pricing.
 */
import { PRICING } from "@/lib/plans";
import type { Weather } from "@/lib/types";
import { tr, type Lang } from "@/lib/ui";
import { Lock, Logo, WeatherIcon } from "./Icons";
import { Sky } from "./Sky";
import type { SessionUser } from "./AuthSheet";

const DEMO_STRIP: { en: string; zh: string; w: Weather; balEn: string; balZh: string }[] = [
  { en: "Today", zh: "今天", w: "sunny", balEn: "C$1,790", balZh: "¥8,950" },
  { en: "Tue", zh: "周二", w: "sunny", balEn: "C$1,745", balZh: "¥8,610" },
  { en: "Wed", zh: "周三", w: "cloudy", balEn: "C$1,680", balZh: "¥8,270" },
  { en: "Thu · Rent", zh: "周四·房租", w: "rain", balEn: "C$385", balZh: "¥1,920" },
  { en: "Mon · Pay", zh: "周一·发薪", w: "sunny", balEn: "C$1,620", balZh: "¥9,850" },
];

export function Landing({
  lang,
  setLang,
  preview,
  over,
  errorText,
  importOpen,
  user,
  onStart,
  onImport,
  onSample,
  onOpenAuth,
}: {
  lang: Lang;
  setLang: (l: Lang) => void;
  preview: Weather;
  over: boolean;
  errorText: string | null;
  importOpen: boolean;
  user: SessionUser | null;
  onStart: () => void;
  onImport: () => void;
  onSample: () => void;
  onOpenAuth: () => void;
}) {
  const t = tr(lang);

  return (
    <div className="landing" data-testid="landing">
      <header className="land-nav">
        <span className="brand">
          <Logo /> <span className="brand-word">Cashcast</span>
        </span>
        <nav className="land-nav-links">
          <a href="/pricing" data-testid="nav-pricing">
            {t("Pricing", "定价")}
          </a>
          <a href="/privacy">{t("Privacy", "隐私")}</a>
          <button className="link" onClick={() => setLang(lang === "zh" ? "en" : "zh")} lang={lang === "zh" ? "en" : "zh"}>
            {lang === "zh" ? "English" : "中文"}
          </button>
          {user ? (
            <span className="pill-badge">{user.plan === "pro" ? "Pro" : user.email}</span>
          ) : (
            <button className="btn small" onClick={onOpenAuth} data-testid="land-signin">
              {t("Sign in", "登录")}
            </button>
          )}
        </nav>
      </header>

      <section className={`drop land-hero ${over ? "over" : ""}`} aria-labelledby="drop-h">
        <Sky w={over ? "rain" : preview} full />
        <span className="tag hero-pill">{t("v1.0 · Local-first · No bank login", "v1.0 · 本地优先 · 无需登录银行")}</span>
        <h1 id="drop-h">{t("How much can I spend today?", "今天能放心花多少？")}</h1>
        <p className="hero-sub">
          {t(
            "Cashcast turns your balances, paydays, bills, and everyday spending into one safe daily number and a 30-to-90-day cashflow weather forecast.",
            "根据余额、工资、账单和日常花销，每天给你一个放心可花的数字，并把未来 30–90 天现金流画成一目了然的天气预报。",
          )}
        </p>

        <div className="drop-actions">
          <button className="btn primary shine" onClick={onStart} data-testid="start">
            {t("Start in 30 seconds", "30 秒开始")}
          </button>
          <button className="btn" onClick={onImport} data-testid="import">
            {t("Import bank / WeChat / Alipay", "导入银行 / 微信 / 支付宝账单")}
          </button>
        </div>

        <div className="drop-links">
          <button className="link" onClick={onSample} data-testid="sample">
            {t("Try interactive sample →", "先体验交互示例 →")}
          </button>
        </div>

        {errorText && !importOpen && (
          <p className="error" role="alert">
            {errorText}
          </p>
        )}

        <div className="hero-preview" aria-hidden="true">
          <div className="hero-preview-top">
            <div>
              <span className="quiet">{t("Today you can spend", "今天还能花")}</span>
              <strong className="num">{t("C$68", "¥340")}</strong>
            </div>
            <span className="tag">{t("Safe until payday", "发薪前不破安全线")}</span>
          </div>
          <div className="hero-preview-strip">
            {DEMO_STRIP.map((d) => (
              <div key={d.en} className={`mini-day w-${d.w}`}>
                <span>{t(d.en, d.zh)}</span>
                <WeatherIcon w={d.w} size={20} />
                <strong className="num">{t(d.balEn, d.balZh)}</strong>
              </div>
            ))}
          </div>
        </div>

        <p className="quiet trust-line">
          <Lock /> {t("Files parse inside your browser. Zero bank credentials ever.", "账单全程在浏览器本地解析，绝不索要银行密码。")}
        </p>
      </section>

      <section className="land-formats" aria-label={t("Supported sources", "支持的账单来源")}>
        <p className="quiet">{t("Works out of the box with", "开箱即用支持")}</p>
        <div className="format-pills">
          {["WeChat Pay 微信", "Alipay 支付宝", "RBC · TD · BMO · CIBC · Wealthsimple", "Chase · BofA · Amex · Wise", "CMB 招行 · ICBC 工行", "10 Currencies + Live FX"].map((x) => (
            <span key={x}>{x}</span>
          ))}
        </div>
      </section>

      <section className="land-bento" aria-labelledby="bento-h">
        <h2 id="bento-h" className="section-kicker">{t("Built for real daily money decisions", "为每天真实的消费决策而生")}</h2>
        <div className="bento-grid">
          <article className="bento-card">
            <WeatherIcon w="sunny" size={28} />
            <h3>{t("One honest number every morning", "每天一个透明可查的数字")}</h3>
            <p className="quiet">
              {t(
                "Know the highest daily spend until payday that keeps every single day above your safety line. Tap to inspect the exact math.",
                "精确算出到下次发薪前每天不跌破安全线的上限，点开即看完整算式，3 秒记一笔自动校准。",
              )}
            </p>
          </article>
          <article className="bento-card">
            <WeatherIcon w="rain" size={28} />
            <h3>{t("30–90 day weather & “Can I spend?”", "30–90 天天气预报与模拟消费")}</h3>
            <p className="quiet">
              {t(
                "Spot rent crunches and subscription hikes weeks ahead. Drag any planned purchase onto a day to see if the sky turns rainy.",
                "提前几周预警房租或涨价导致的偏紧日期；把计划中的大额消费拖到任意一天，立刻看到会不会变天。",
              )}
            </p>
          </article>
          <article className="bento-card">
            <WeatherIcon w="cloudy" size={28} />
            <h3>{t("Multi-account & real FX conversion", "多账户汇总与真实多币种汇率")}</h3>
            <p className="quiet">
              {t(
                "Combine Canadian/US checking, credit cards, WeChat Pay, and Alipay in one unified forecast with live exchange rates.",
                "把海外银行卡、信用卡、微信零钱、支付宝统一折算成主币种，跨境生活现金流一眼看清。",
              )}
            </p>
          </article>
          <article className="bento-card">
            <WeatherIcon w="storm" size={28} />
            <h3>{t("Zero-hallucination AI Cashflow Advisor", "零幻觉 AI 现金流顾问")}</h3>
            <p className="quiet">
              {t(
                "Ask if you can afford a trip or how to fix a tight week. Cashcast computes every number deterministically; AI never invents figures.",
                "一键诊断现金流、评估大额消费、识别涨价与订阅浪费。所有数字均由确定性引擎算出，AI 绝不编造金额。",
              )}
            </p>
          </article>
        </div>
      </section>

      <section className="land-cta-banner">
        <div>
          <h2>{t("Free local-first core. Pro when you want more.", "核心永久免费，进阶按需升级 Pro")}</h2>
          <p className="quiet">
            {t(
              `Free forever on this device. Upgrade to Pro (US$${PRICING.annualMonthlyUsd}/mo billed annually, ${PRICING.trialDays}-day free trial) for multi-account FX, encrypted cloud sync, 90-day forecast, and unlimited AI Advisor.`,
              `单设备永久免费；升级 Pro（年付折合 US$${PRICING.annualMonthlyUsd}/月，享 ${PRICING.trialDays} 天免费试用）解锁多账户实时汇率、加密云同步、90 天预报与不限次 AI 顾问。`,
            )}
          </p>
        </div>
        <div className="banner-actions">
          <button className="btn primary" onClick={onStart}>
            {t("Start free", "免费开始")}
          </button>
          <a href="/pricing" className="btn">
            {t("See pricing", "查看定价")}
          </a>
        </div>
      </section>

      <section className="land-faq" aria-labelledby="faq-h">
        <h2 id="faq-h" className="section-kicker">{t("Frequently asked questions", "常见问题")}</h2>
        <details>
          <summary>{t("Do I have to connect my bank account?", "需要绑定银行账号或提供网银密码吗？")}</summary>
          <p className="quiet">
            {t(
              "Never. You can answer 4 quick questions in 30 seconds or drop a CSV/Excel statement (WeChat Pay, Alipay, Canadian/US banks). Parsing runs 100% inside your browser.",
              "完全不需要。30 秒回答 4 个问题就能开始，或者直接拖入微信/支付宝/银行账单文件，解析 100% 在本地浏览器完成。",
            )}
          </p>
        </details>
        <details>
          <summary>{t("How does multi-device cloud sync stay private?", "多端云同步如何保护我的隐私？")}</summary>
          <p className="quiet">
            {t(
              "Free users stay 100% local. Pro users can enable optional Zero-Knowledge encryption in Settings — your browser encrypts your data with AES-GCM-256 before uploading so even our server cannot read it.",
              "免费版全程纯本地；Pro 用户可在设置中开启零知识端到端加密，数据在离开浏览器前即用 AES-GCM-256 加密，服务器也无法查看明文。",
            )}
          </p>
        </details>
        <details>
          <summary>{t("Can I cancel Pro anytime? What happens to my data?", "Pro 可以随时取消吗？取消后数据会丢吗？")}</summary>
          <p className="quiet">
            {t(
              "Cancel anytime in one click via Stripe Billing Portal, plus a 14-day hassle-free refund guarantee. Your data stays completely intact and exportable on your device.",
              "随时在设置中通过 Stripe 官方门户一键取消，并享 14 天无理由退款保障。取消后你的所有本地数据完整保留，随时可导出备份。",
            )}
          </p>
        </details>
      </section>
    </div>
  );
}
