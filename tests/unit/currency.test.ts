import { afterEach, describe, expect, it } from "vitest";
import { validate } from "@/lib/store";
import { cash, isCurrency, parseAmount, setCurrency, sym } from "@/lib/ui";

afterEach(() => setCurrency(undefined));

describe("display currency", () => {
  it("defaults to CAD", () => {
    expect(sym()).toBe("C$");
    expect(cash(1234)).toBe("C$1,234");
    expect(cash(-12.5, true)).toBe("−C$12.50");
  });

  it("switches the symbol without converting", () => {
    setCurrency("CNY");
    expect(cash(1234.5, true)).toBe("¥1,234.50");
    setCurrency("EUR");
    expect(cash(-40)).toBe("−€40");
  });

  it("never shows cents for yen", () => {
    setCurrency("JPY");
    expect(cash(1234.56, true)).toBe("JP¥1,235");
  });

  it("falls back to CAD for unknown codes", () => {
    setCurrency("XYZ");
    expect(sym()).toBe("C$");
    expect(isCurrency("XYZ")).toBe(false);
    expect(isCurrency("USD")).toBe(true);
  });
});

describe("parseAmount", () => {
  it.each([
    ["1,200", 1200],
    ["C$1,200.50", 1200.5],
    ["US$ 99", 99],
    ["¥88", 88],
    ["€ 3.5", 3.5],
    ["-25", -25],
    ["-C$25", -25],
  ])("%s → %d", (input, want) => expect(parseAmount(input)).toBe(want));

  it("rejects text", () => expect(parseAmount("abc")).toBeNaN());
});

describe("backups keep the currency", () => {
  const base = { v: 2, balance: 100, safety: 50, daily: 20, items: [], extras: [] };
  it("keeps a known code", () => expect(validate({ ...base, currency: "GBP" })?.currency).toBe("GBP"));
  it("drops an unknown code", () => expect(validate({ ...base, currency: "<script>" })).not.toHaveProperty("currency"));
  it("old backups have none (CAD)", () => expect(validate(base)).not.toHaveProperty("currency"));
});
