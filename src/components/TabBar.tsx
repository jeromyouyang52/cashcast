"use client";

/**
 * Phone navigation: a 5-item bottom bar within thumb reach (Today, Forecast, AI/Insights,
 * Goals, More). "More" holds Accounts & FX, Subscriptions, Settings, Pro pricing, and Language.
 * Wider screens keep the top tabs; CSS decides which one shows.
 */
import { useState } from "react";
import { tr, type Lang } from "@/lib/ui";
import { Gear } from "./Icons";
import { Sheet } from "./Today";

export type View = "today" | "forecast" | "insights" | "goals" | "accounts" | "subs" | "settings";
const MORE: View[] = ["accounts", "subs", "settings"];

const ico = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

const TodayIcon = () => (
  <svg {...ico}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  </svg>
);
const ForecastIcon = () => (
  <svg {...ico}>
    <path d="M7 17.5h10a3.6 3.6 0 0 0 .5-7.17A5.2 5.2 0 0 0 7.5 9.2 4.15 4.15 0 0 0 7 17.5Z" />
    <path d="M8 21h.01M12 21h.01M16 21h.01" strokeWidth="2.4" />
  </svg>
);
const InsightsIcon = () => (
  <svg {...ico}>
    <path d="M4 19h16M7 15v-4M12 15V7M17 15v-6" />
  </svg>
);
const GoalsIcon = () => (
  <svg {...ico}>
    <path d="M7 7h10l1.2 2.4A6 6 0 0 1 19 12.3V18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5.7a6 6 0 0 1 .8-2.9Z" />
    <path d="M8 4h8M12 11v5M9.8 13.2h4.4" />
  </svg>
);
const MoreIcon = () => (
  <svg {...ico}>
    <circle cx="5.5" cy="12" r="1.2" fill="currentColor" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    <circle cx="18.5" cy="12" r="1.2" fill="currentColor" />
  </svg>
);

export function TabBar({ view, go, lang, setLang }: { view: View; go: (v: View) => void; lang: Lang; setLang: (l: Lang) => void }) {
  const t = tr(lang);
  const [more, setMore] = useState(false);
  const tab = (v: View, label: string, icon: React.ReactNode) => (
    <button key={v} aria-current={view === v ? "page" : undefined} onClick={() => go(v)} data-testid={`nav-${v}`}>
      {icon}
      <span>{label}</span>
    </button>
  );
  const pick = (v: View) => {
    setMore(false);
    go(v);
  };
  return (
    <>
      <nav className="tabbar" aria-label={t("Views", "视图")}>
        {tab("today", t("Today", "今天"), <TodayIcon />)}
        {tab("forecast", t("Forecast", "预报"), <ForecastIcon />)}
        {tab("insights", t("AI & Stats", "分析 AI"), <InsightsIcon />)}
        {tab("goals", t("Goals", "存钱"), <GoalsIcon />)}
        <button aria-current={MORE.includes(view) ? "page" : undefined} aria-haspopup="dialog" onClick={() => setMore(true)} data-testid="nav-more">
          <MoreIcon />
          <span>{t("More", "更多")}</span>
        </button>
      </nav>
      {more && (
        <Sheet title={t("More", "更多")} lang={lang} onClose={() => setMore(false)}>
          <ul className="more-list">
            <li>
              <button onClick={() => pick("accounts")} data-testid="nav-accounts" aria-current={view === "accounts" ? "page" : undefined}>
                <span>{t("Accounts & FX", "账户与多币种")}</span>
                <small>{t("Banks, WeChat, Alipay, live exchange rates", "多账户汇总与实时汇率")}</small>
              </button>
            </li>
            <li>
              <button onClick={() => pick("subs")} data-testid="nav-subs" aria-current={view === "subs" ? "page" : undefined}>
                <span>{t("Subscriptions", "订阅")}</span>
                <small>{t("Yearly cost, cancel help", "一年花多少、怎么退订")}</small>
              </button>
            </li>
            <li>
              <button onClick={() => pick("settings")} data-testid="nav-settings" aria-current={view === "settings" ? "page" : undefined}>
                <span className="more-row-ico">
                  <Gear /> {t("Settings", "设置")}
                </span>
                <small>{t("Account, cloud sync, currency, backup", "账号、云同步、货币、备份")}</small>
              </button>
            </li>
            <li>
              <a href="/pricing" className="more-link">
                <span>{t("Cashcast Pro", "升级 Cashcast Pro")}</span>
                <small>{t("Multi-currency FX, 90-day forecast, encrypted sync", "多币种汇率、90 天预报、加密云同步")}</small>
              </a>
            </li>
            <li>
              <button onClick={() => setLang(lang === "zh" ? "en" : "zh")} lang={lang === "zh" ? "en" : "zh"}>
                <span>{lang === "zh" ? "English" : "中文"}</span>
                <small>{t("Language", "语言")}</small>
              </button>
            </li>
          </ul>
        </Sheet>
      )}
    </>
  );
}
