"use client";

/**
 * The last 7 days of check-ins as small bars against "usual". A quiet feedback loop for the
 * daily log: what you spent, whether it beat your usual, and any streak. Nothing to act on.
 */
import type { Week } from "@/lib/model";
import { cash, dayName, tr, type Lang } from "@/lib/ui";
import { weekLines } from "@/lib/voice";

export function WeekCard({ w, today, lang, onLog }: { w: Week; today: string; lang: Lang; onLog: () => void }) {
  const t = tr(lang);
  const [first, second] = weekLines(w, t);
  // Bars share one scale: twice the usual day, or the biggest day if that's higher.
  const top = Math.max(w.usual * 2, ...w.days.map((d) => d.spent ?? 0), 1);
  const line = Math.min(100, (w.usual / top) * 100);
  return (
    <section className="recent" aria-labelledby="recent-h" data-testid="week">
      <h2 id="recent-h">{t("Last 7 days", "最近 7 天")}</h2>
      <ol className="recent-bars" style={{ "--usual": `${line}%` } as React.CSSProperties}>
        {w.days.map((d) => {
          const label = dayName(d.date, lang, today);
          const h = d.spent === null ? 0 : Math.max(3, (d.spent / top) * 100);
          const cls = d.spent === null ? "none" : d.spent > w.usual ? "over" : "under";
          const said = d.spent === null ? t("not logged", "没记") : cash(d.spent);
          return (
            <li key={d.date} className={cls}>
              <span className="sr">{`${label}: ${said}`}</span>
              <span className="recent-col">
                {d.spent === null && d.date === today ? (
                  <button className="recent-add" onClick={onLog} aria-label={t("Log today's spending", "记一下今天花了多少")}>
                    +
                  </button>
                ) : d.spent === null ? (
                  <i className="recent-dot" aria-hidden="true" />
                ) : (
                  <i className="recent-bar" style={{ height: `${h}%` }} aria-hidden="true" />
                )}
              </span>
              <span className="recent-day" aria-hidden="true">
                {label}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="recent-line">{first}</p>
      {second && <p className="recent-streak">{second}</p>}
    </section>
  );
}
