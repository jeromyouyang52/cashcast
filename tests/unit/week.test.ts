import { describe, expect, it } from "vitest";
import { emptyExtras, week } from "@/lib/model";
import type { State } from "@/lib/types";

const base = (checkins: State["checkins"]): State => ({
  v: 2,
  balance: 1000,
  safety: 200,
  daily: 40,
  items: [],
  extras: [],
  dryFrom: null,
  source: "manual",
  asOf: "2026-12-01",
  ...emptyExtras(),
  checkins,
});

describe("week", () => {
  it("empty when nothing is logged", () => {
    const w = week(base([]), "2026-12-08");
    expect(w.days.map((d) => d.date)).toEqual(["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08"]);
    expect(w.days.every((d) => d.spent === null)).toBe(true);
    expect(w).toMatchObject({ usual: 40, logged: 0, total: 0, vsUsual: 0, streak: 0, underStreak: 0 });
  });

  it("totals, compares with usual, and counts streaks back from today", () => {
    const s = base([
      { date: "2026-11-30", spent: 10 }, // outside the window, still part of the streak
      { date: "2026-12-04", spent: 90 },
      { date: "2026-12-05", spent: 20 },
      { date: "2026-12-06", spent: 30 },
      { date: "2026-12-07", spent: 0 },
      { date: "2026-12-08", spent: 25 },
    ]);
    const w = week(s, "2026-12-08");
    expect(w.logged).toBe(5);
    expect(w.total).toBe(165);
    // usual blends check-ins into the 40/day file average
    expect(w.usual).toBeGreaterThan(30);
    expect(w.usual).toBeLessThan(40);
    expect(w.vsUsual).toBeCloseTo(165 - w.usual * 5, 2);
    expect(w.streak).toBe(5); // 4th..8th; the 3rd is missing
    expect(w.underStreak).toBe(4); // the 90 on the 4th breaks it
  });

  it("an unlogged today doesn't break the streak yet", () => {
    const w = week(base([{ date: "2026-12-06", spent: 5 }, { date: "2026-12-07", spent: 5 }]), "2026-12-08");
    expect(w.streak).toBe(2);
    expect(w.days.at(-1)!.spent).toBeNull();
  });

  it("latest entry for a day wins", () => {
    const w = week(base([{ date: "2026-12-08", spent: 50 }, { date: "2026-12-08", spent: 12 }]), "2026-12-08");
    expect(w.days.at(-1)!.spent).toBe(12);
  });
});
