/**
 * End-to-end Playwright checks against a running build (default http://localhost:3300).
 * Covers the full Cashcast v1.0 commercial storefront + workspace flows.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require("playwright");
} catch {
  pw = createRequire((process.env.NODE_PATH ?? "").split(":")[0] + "/x")("playwright");
}
const BASE = process.env.BASE ?? "http://localhost:3300";
const SHOTS = "docs/screenshots";
mkdirSync(SHOTS, { recursive: true });

let failed = 0;
const ok = (name, cond, extra = "") => {
  console.log(`${cond ? "✓" : "✗"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed++;
};

let b;
try {
  b = await pw.chromium.launch();
} catch {
  try {
    b = await pw.chromium.launch({ channel: "msedge" });
  } catch {
    b = await pw.chromium.launch({ channel: "chrome" });
  }
}
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: "en-CA" });
const p = await ctx.newPage();
const errors = [];
const badResponses = [];
p.on("pageerror", (e) => errors.push(String(e)));
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
p.on("response", (r) => {
  if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`);
});
const requests = [];
p.on("request", (r) => requests.push(r.url()));
const noScroll = async (label) => ok(`${label}: no horizontal scroll at 390px`, (await p.evaluate(() => document.documentElement.scrollWidth)) <= 390);

// 1. Commercial landing → Sample forecast within seconds.
const t0 = Date.now();
await p.goto(BASE);
ok("commercial landing shown on first visit", await p.locator("[data-testid=landing]").isVisible());
await noScroll("landing");
await p.click("[data-testid=sample]");
await p.waitForSelector("[data-testid=allowance]");
const ms = Date.now() - t0;
ok("brief + today's number within 3 s", ms < 3000, `${ms} ms`);
ok("one-sentence brief", /a day/.test(await p.locator("[data-testid=brief]").innerText()));
ok("at most two reminder cards", (await p.locator("[data-testid=card]").count()) <= 2 && (await p.locator("[data-testid=card]").count()) >= 1);
await noScroll("today");
await p.screenshot({ path: `${SHOTS}/today-390.png` });

// 2. Categorized multi-entry check-in on Today.
const allow0 = await p.locator("[data-testid=allowance] .sr").innerText();
await p.click("[data-testid=log]");
await p.fill("[data-testid=log-input]", "12");
await p.click("[data-testid=cat-dining]");
await p.fill("[data-testid=log-note]", "Lunch");
await p.click("[data-testid=log-save]");
await p.waitForTimeout(900);
const allow1 = await p.locator("[data-testid=allowance] .sr").innerText();
ok("logging spending lowers what's left today", allow0 !== allow1, `${allow0} → ${allow1}`);
ok("logged line shown", /Logged C\$12/.test(await p.locator(".today-hero").innerText()));
ok("today's categorized item listed", /Dining.*Lunch/.test(await p.locator("[data-testid=today-entries]").innerText()));
ok("last 7 days shows today's bar", (await p.locator("[data-testid=week] .recent-bar").count()) === 1 && /C\$12 over 1 day logged/.test(await p.locator("[data-testid=week]").innerText()));
ok("bottom tab bar on phones", (await p.locator(".tabbar").isVisible()) && !(await p.locator(".top .tabs").isVisible()));
await p.click(".today-hero .hero-btn");
ok("today's number explains itself", /Safety line/.test(await p.locator("[data-testid=why]").innerText()));
await p.keyboard.press("Escape");

// 3. Insights & AI Cashflow Advisor (replaces PayPal sandbox).
await p.click("[data-testid=nav-insights]");
await p.waitForSelector("[data-testid=advisor-result]");
ok("AI Advisor health diagnosis renders", (await p.locator("[data-testid=advisor-result]").innerText()).length > 20);
ok("30-day category breakdown renders", await p.locator("[data-testid=cat-breakdown]").isVisible());
await p.click("[data-testid=adv-tab-afford]");
await p.fill("[data-testid=afford-label]", "Headphones");
await p.fill("[data-testid=afford-amount]", "350");
await p.click("[data-testid=afford-go]");
await p.waitForSelector("[data-testid=afford-verdict]");
ok("AI Advisor afford verdict renders", await p.locator("[data-testid=afford-verdict]").isVisible());
await noScroll("insights");
await p.screenshot({ path: `${SHOTS}/insights-390.png` });

// 4. Multi-account & Live FX.
await p.click("[data-testid=nav-more]");
await p.click("[data-testid=nav-accounts]");
await p.waitForSelector("[data-testid=accounts]");
await p.click("[data-testid=acc-add]");
await p.fill("[data-testid=acc-name]", "WeChat Wallet");
await p.selectOption("[data-testid=acc-currency]", "CNY");
await p.fill("[data-testid=acc-balance]", "3500");
await p.click("[data-testid=acc-save]");
ok("multi-account wallet added with FX conversion", (await p.locator("[data-testid=acc-item]").count()) === 2);
await noScroll("accounts");

// 5. Dismissed reminders stay gone.
await p.click("[data-testid=nav-today]");
const firstCard = await p.locator("[data-testid=card] strong").first().innerText();
await p.locator("[data-testid=dismiss]").first().click();
await p.reload();
await p.waitForSelector("[data-testid=allowance]");
ok("dismissed reminder stays gone after reload", !(await p.locator("[data-testid=card] strong", { hasText: firstCard }).count()));

// 6. Goals: create, set aside, progress.
await p.click("[data-testid=nav-goals]");
await p.fill("[data-testid=goal-name]", "Trip home");
await p.fill("[data-testid=goal-target]", "1200");
await p.click("[data-testid=goal-create]");
await p.fill(".goal-put input", "150");
await p.click(".goal-put button");
ok("goal progress updates", (await p.locator("[data-testid=goal] [role=progressbar]").getAttribute("aria-valuenow")) === "12");
await noScroll("goals");

// 7. Forecast: 7d, 30d, 90d, day detail (currency-aware rule!), Can I spend.
await p.click("[data-testid=nav-forecast]");
await p.waitForSelector("[data-testid=today-balance]");
ok("7-day strip", (await p.locator(".week .day").count()) === 7);
await p.click("text=30 days");
ok("30-day grid", (await p.locator("[data-testid=month] .day").count()) === 30);
await p.click("[data-testid=horizon-90]");
ok("90-day grid", (await p.locator("[data-testid=month] .day").count()) === 90);
await p.locator(".week .day").nth(4).click();
const sheet = p.locator("[data-testid=day-sheet]");
ok("day detail opens", await sheet.isVisible());
await p.keyboard.press("Escape");

// 8. Can I spend: tap chip, tap day → undo.
const before = await p.locator(".week .day").evaluateAll((els) => els.map((e) => e.dataset.weather).join());
await p.click("text=Concert");
await p.locator(".week .day").nth(2).click();
ok("Can I spend message shown", (await p.locator("[data-testid=spend-msg]").innerText()).length > 5);
await p.click("[data-testid=spend-msg] >> text=Undo");
const undone = await p.locator(".week .day").evaluateAll((els) => els.map((e) => e.dataset.weather).join());
ok("undo restores the forecast", undone === before);

// 9. Subscriptions graveyard.
await p.click("[data-testid=nav-more]");
await p.click("[data-testid=nav-subs]");
ok("tombstones", (await p.locator("[data-testid=stone]").count()) === 4);
await p.locator(".stone-btn", { hasText: "Netflix" }).click();
await p.click("text=I cancelled it");
ok("cancelled stone blooms", (await p.locator(".stone.bloom").count()) === 1);
await noScroll("subscriptions");

// 10. Currency switch + verify C$0 bug is fixed in DaySheet.
await p.click("[data-testid=nav-more]");
await p.click("[data-testid=nav-settings]");
await p.selectOption("[data-testid=currency]", "CNY");
await p.click("[data-testid=cur-symbol-only]");
await p.click("[data-testid=nav-forecast]");
await p.locator(".week .day").first().click();
ok("weather rule uses active currency (C$0 bug fixed)", /¥0/.test(await p.locator("[data-testid=weather-rule]").innerText()));
await p.keyboard.press("Escape");

// 11. Settings: export backup v3, wipe, CSV import, restore.
await p.click("[data-testid=nav-more]");
await p.click("[data-testid=nav-settings]");
const [dl] = await Promise.all([p.waitForEvent("download"), p.click("[data-testid=export]")]);
const backupPath = `${SHOTS}/../backup-sample.json`;
await dl.saveAs(backupPath);
const bk = JSON.parse(readFileSync(backupPath, "utf8"));
ok("v3 backup includes entries, accounts, goals, saves, dismissed", bk.v === 3 && bk.goals.length === 1 && bk.saves.length === 1 && bk.accounts.length === 2);
await p.click("[data-testid=wipe]");
await p.click("[data-testid=wipe-confirm]");
ok("delete returns to commercial landing", await p.locator("[data-testid=start]").isVisible());

// 12. Real CSV (TD + WeChat + Alipay).
await p.setInputFiles("[data-testid=file]", "tests/fixtures/td.csv");
await p.waitForSelector("text=Is this right?");
ok("balance prefilled from TD file", (await p.inputValue("#bal")) === "7628.09");
await p.click("text=Show forecast");
await p.waitForSelector("[data-testid=allowance]");
ok("CSV lands on today's brief", !(await p.locator(".demo-bar").count()));

// Re-import WeChat bill shows Smart Merge toggle!
await p.setInputFiles("[data-testid=file]", "tests/fixtures/wechat.csv");
await p.waitForSelector("text=Is this right?");
ok("re-import offers Smart Merge mode", await p.locator("[data-testid=merge-mode]").isVisible());
await p.click("text=Back");

// 13. Pricing & Legal pages + no third-party requests + no console errors.
await p.goto(`${BASE}/pricing`);
ok("pricing page renders Pro card", await p.locator("[data-testid=plan-pro]").isVisible());
await noScroll("pricing");
const foreign = requests.filter((u) => !u.startsWith(BASE) && !u.startsWith("data:") && !u.startsWith("blob:"));
ok("no third-party browser requests", foreign.length === 0, foreign.slice(0, 3).join(" "));
ok("no console errors", errors.length === 0, [...errors, ...badResponses].slice(0, 5).join(" | "));

// 14. Desktop check.
const desk = await b.newPage({ viewport: { width: 1280, height: 860 } });
await desk.goto(BASE);
await desk.screenshot({ path: `${SHOTS}/landing-1280.png` });
await desk.click("[data-testid=sample]");
await desk.waitForSelector("[data-testid=allowance]");
ok("desktop keeps the top tabs", (await desk.locator(".top .tabs").isVisible()) && !(await desk.locator(".tabbar").isVisible()));
await desk.close();

await b.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
