/** Language and formatting. Two languages, one helper: t("English", "中文"). */
import type { AccountType, Cadence, CurrencyCode, ISODate, Kind, SpendCategory, Weather } from "./types";

export type Lang = "en" | "zh";
export const tr = (lang: Lang) => (en: string, zh: string) => (lang === "zh" ? zh : en);

const LANG_KEY = "cashcast.lang";

export function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === "en" || saved === "zh") return saved;
  } catch {
    /* fall through */
  }
  return typeof navigator !== "undefined" && /^zh/i.test(navigator.language) ? "zh" : "en";
}

export function saveLang(l: Lang) {
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch {
    /* not saved; still switches for this visit */
  }
}

export const CURRENCY_LIST = [
  { code: "CAD", sym: "C$", en: "Canadian dollar", zh: "加元", cents: true },
  { code: "USD", sym: "US$", en: "US dollar", zh: "美元", cents: true },
  { code: "CNY", sym: "¥", en: "Chinese yuan", zh: "人民币", cents: true },
  { code: "HKD", sym: "HK$", en: "Hong Kong dollar", zh: "港币", cents: true },
  { code: "TWD", sym: "NT$", en: "New Taiwan dollar", zh: "新台币", cents: true },
  { code: "EUR", sym: "€", en: "Euro", zh: "欧元", cents: true },
  { code: "GBP", sym: "£", en: "British pound", zh: "英镑", cents: true },
  { code: "AUD", sym: "A$", en: "Australian dollar", zh: "澳元", cents: true },
  { code: "SGD", sym: "S$", en: "Singapore dollar", zh: "新加坡元", cents: true },
  { code: "JPY", sym: "JP¥", en: "Japanese yen", zh: "日元", cents: false },
] as const;

export type { CurrencyCode };
export const DEFAULT_CURRENCY: CurrencyCode = "CAD";
export const isCurrency = (v: unknown): v is CurrencyCode => CURRENCY_LIST.some((c) => c.code === v);
export const currencyMeta = (code: string | undefined) => CURRENCY_LIST.find((c) => c.code === code) ?? CURRENCY_LIST[0];

let current: (typeof CURRENCY_LIST)[number] = CURRENCY_LIST[0];

/** Called by the app shell before it renders, from the saved State. */
export function setCurrency(code: string | undefined): void {
  current = currencyMeta(code);
}

/** The symbol for input prefixes: "C$", "¥", "€"… */
export const sym = (code?: CurrencyCode): string => (code ? currencyMeta(code).sym : current.sym);

/** Format a number in a specific currency code without touching global state. */
export function cashIn(x: number, code: CurrencyCode | undefined, cents = false): string {
  const meta = code ? currencyMeta(code) : current;
  const c = cents && meta.cents;
  const s = Math.abs(x).toLocaleString("en-CA", { minimumFractionDigits: c ? 2 : 0, maximumFractionDigits: c ? 2 : 0 });
  return `${x < 0 ? "−" : ""}${meta.sym}${s}`;
}

/** C$1,234 or C$1,234.56. Negative shows as −C$12. Currencies without cents (JPY) never show them. */
export function cash(x: number, cents = false): string {
  return cashIn(x, undefined, cents);
}

/** Strip symbols, spaces and thousands separators from a typed amount. "C$1,200" → 1200. */
export const parseAmount = (v: string): number =>
  Number(
    v
      .replace(/[,\s$¥€£]/g, "")
      .replace(/^(-?)[A-Za-z]{1,3}(?=[\d.])/, "$1"),
  );

const utc = (d: ISODate) => new Date(`${d}T12:00:00Z`);

export function dayName(d: ISODate, lang: Lang, today?: ISODate): string {
  if (today && d === today) return lang === "zh" ? "今天" : "Today";
  return utc(d).toLocaleDateString(lang === "zh" ? "zh-CN" : "en-CA", { weekday: "short", timeZone: "UTC" });
}

export function dateLong(d: ISODate, lang: Lang): string {
  return utc(d).toLocaleDateString(lang === "zh" ? "zh-CN" : "en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

export function dom(d: ISODate): number {
  return Number(d.slice(8, 10));
}

export const WEATHER: Record<Weather, [string, string]> = {
  sunny: ["Sunny", "晴"],
  cloudy: ["Cloudy", "多云"],
  rain: ["Rain", "雨"],
  storm: ["Storm", "暴雨"],
};

export const KIND: Record<Kind, [string, string]> = {
  income: ["Pay", "收入"],
  bill: ["Bills", "固定支出"],
  sub: ["Subscriptions", "订阅"],
};

export const CADENCE: Record<Cadence, [string, string]> = {
  weekly: ["Weekly", "每周"],
  biweekly: ["Every 2 weeks", "每两周"],
  monthly: ["Monthly", "每月"],
  yearly: ["Yearly", "每年"],
};

export const PER_YEAR: Record<Cadence, number> = { weekly: 52, biweekly: 26, monthly: 12, yearly: 1 };

export const SPEND_CATEGORIES: { key: SpendCategory; en: string; zh: string; color: string }[] = [
  { key: "dining", en: "Dining", zh: "餐饮", color: "#f2994a" },
  { key: "groceries", en: "Groceries", zh: "买菜", color: "#2f8a4a" },
  { key: "takeout", en: "Takeout", zh: "外卖", color: "#eb5757" },
  { key: "transport", en: "Transport", zh: "交通", color: "#3b82f6" },
  { key: "shopping", en: "Shopping", zh: "购物", color: "#9b51e0" },
  { key: "fun", en: "Fun", zh: "娱乐", color: "#f2c230" },
  { key: "health", en: "Health", zh: "医疗健康", color: "#00a896" },
  { key: "bills", en: "Bills", zh: "账单", color: "#64748b" },
  { key: "other", en: "Other", zh: "其他", color: "#9a9aa0" },
];

export const ACCOUNT_TYPES: { key: AccountType; en: string; zh: string }[] = [
  { key: "checking", en: "Checking", zh: "储蓄/支票卡" },
  { key: "savings", en: "Savings", zh: "存款账户" },
  { key: "credit", en: "Credit card", zh: "信用卡" },
  { key: "wechat", en: "WeChat Pay", zh: "微信零钱" },
  { key: "alipay", en: "Alipay", zh: "支付宝" },
  { key: "cash", en: "Cash", zh: "现金" },
  { key: "other", en: "Other", zh: "其他" },
];

/** Official help-centre roots for common subscriptions. We only link; we never act. */
const HELP: [RegExp, string][] = [
  [/netflix/i, "https://help.netflix.com/"],
  [/spotify/i, "https://support.spotify.com/"],
  [/apple|itunes|icloud/i, "https://support.apple.com/billing"],
  [/disney/i, "https://help.disneyplus.com/"],
  [/youtube/i, "https://support.google.com/youtube/"],
  [/google/i, "https://support.google.com/googleplay/"],
  [/amazon|prime/i, "https://www.amazon.ca/gp/help/customer/display.html"],
  [/crave/i, "https://www.crave.ca/en/faq"],
  [/adobe/i, "https://helpx.adobe.com/"],
  [/microsoft|xbox/i, "https://support.microsoft.com/"],
  [/playstation/i, "https://www.playstation.com/support/"],
  [/goodlife/i, "https://www.goodlifefitness.com/"],
  [/openai|chatgpt/i, "https://help.openai.com/"],
  [/claude|anthropic/i, "https://support.anthropic.com/"],
  [/notion/i, "https://www.notion.so/help"],
  [/duolingo/i, "https://support.duolingo.com/"],
  [/audible/i, "https://www.audible.ca/help"],
  [/dropbox/i, "https://help.dropbox.com/"],
  [/bilibili|哔哩哔哩/i, "https://www.bilibili.com/blackboard/help.html"],
  [/iqiyi|爱奇艺/i, "https://help.iqiyi.com/"],
  [/腾讯视频/i, "https://kf.qq.com/"],
  [/网易云/i, "https://music.163.com/"],
];

export function helpLink(name: string): string | null {
  return HELP.find(([re]) => re.test(name))?.[1] ?? null;
}
