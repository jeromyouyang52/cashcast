/**
 * Generate an RFC 5545 .ics calendar file for active recurring bills, subscriptions and paydays
 * over the next 12 months, with a 2-day advance reminder for bills/subscriptions.
 */
import { occurrences } from "./forecast";
import type { State } from "./types";
import { cash, setCurrency, type Lang } from "./ui";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const ymd = (iso: string) => iso.replace(/-/g, "");

export function buildBillsICS(state: State, today: string, lang: Lang, horizonDays = 365): string {
  setCurrency(state.currency);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Cashcast//Cashflow Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${lang === "zh" ? "Cashcast 账单与发薪日历" : "Cashcast Bills & Paydays"}`,
  ];

  const active = state.items.filter((i) => i.on && !i.cancelled);
  for (const item of active) {
    const dates = occurrences(item, today, horizonDays);
    for (const date of dates) {
      const uid = `${item.id.replace(/[^a-zA-Z0-9_-]/g, "")}-${date}@cashcast.app`;
      const isIncome = item.kind === "income";
      const amt = cash(Math.abs(item.amount), true);
      const summary = isIncome
        ? lang === "zh"
          ? `发薪：${item.name} (+${amt})`
          : `Payday: ${item.name} (+${amt})`
        : lang === "zh"
          ? `账单：${item.name} (−${amt})`
          : `Bill due: ${item.name} (−${amt})`;
      const desc = isIncome
        ? lang === "zh"
          ? `预计入账 ${amt}（来自 Cashcast 现金流预报）`
          : `Expected income of ${amt} (from Cashcast)`
        : lang === "zh"
          ? `预计扣款 ${amt}（来自 Cashcast 现金流预报）`
          : `Scheduled outflow of ${amt} (from Cashcast)`;

      lines.push(
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${ymd(date)}`,
        `SUMMARY:${esc(summary)}`,
        `DESCRIPTION:${esc(desc)}`,
      );
      if (!isIncome) {
        lines.push(
          "BEGIN:VALARM",
          "TRIGGER:-P2D",
          "ACTION:DISPLAY",
          `DESCRIPTION:${esc(summary)}`,
          "END:VALARM",
        );
      }
      lines.push("END:VEVENT");
    }
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
