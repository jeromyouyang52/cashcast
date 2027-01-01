import { beforeEach, describe, expect, it, vi } from "vitest";
import { acceptAdvice, buildAdvisorFacts, knownAdvisorNumbers, numbersOk, templateAdvice } from "@/lib/advisor";
import { parseCSV } from "@/lib/csv";
import { fromTxns } from "@/lib/model";
import { sampleCSV } from "@/lib/sample";
import { aiAdvise } from "@/server/advisor";
import { _resetModel, GEMINI, generateJSON, geminiConfig } from "@/server/gemini";

const T = "2026-11-09";
const sampleState = fromTxns(parseCSV(sampleCSV(T)).txns, T, "demo");
const baseFacts = buildAdvisorFacts(sampleState, T);
const affordFacts = buildAdvisorFacts(sampleState, T, { label: "Flight", amount: 450, date: "2026-11-10" });

function gem(answers: Record<string, [number, unknown]>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = vi.fn(async (url: string | URL, init: RequestInit = {}) => {
    const u = String(url);
    calls.push({ url: u, init });
    const k = Object.keys(answers).find((m) => u.includes(`/models/${m}:`));
    const [status, body] = k ? answers[k] : [404, { error: { status: "NOT_FOUND" } }];
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  });
  return { f: f as unknown as typeof fetch, calls };
}
const reply = (v: unknown) => [200, { candidates: [{ content: { parts: [{ text: "thinking…", thought: true }, { text: JSON.stringify(v) }] } }] }] as [number, unknown];

describe("gemini config", () => {
  it("is null without a key", () => expect(geminiConfig({})).toBeNull());
  it("uses Google's host and a free Flash-Lite model first", () => {
    const c = geminiConfig({ GEMINI_API_KEY: "k" })!;
    expect(c.base).toBe(GEMINI);
    expect(c.models[0]).toMatch(/flash-lite/);
  });
  it("ignores a non-local base override and puts GEMINI_MODEL first", () => {
    const c = geminiConfig({ GEMINI_API_KEY: "k", GEMINI_API_BASE: "https://evil.example", GEMINI_MODEL: "gemini-3.6-flash" })!;
    expect(c.base).toBe(GEMINI);
    expect(c.models[0]).toBe("gemini-3.6-flash");
  });
});

describe("generateJSON", () => {
  beforeEach(() => _resetModel());
  const c = geminiConfig({ GEMINI_API_KEY: "secret-key" })!;

  it("sends the key as a header (never in the URL), skips thought parts, and parses JSON", async () => {
    const { f, calls } = gem({ [c.models[0]]: reply({ headline: "All good", bullets: ["ok"] }) });
    expect(await generateJSON(c, "sys", { a: 1 }, f)).toEqual({ headline: "All good", bullets: ["ok"] });
    expect(calls[0].url).not.toContain("secret-key");
    expect((calls[0].init.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret-key");
  });

  it("falls through to the next model on 404 and remembers it", async () => {
    const { f, calls } = gem({ [c.models[1]]: reply({ ok: 1 }) });
    expect(await generateJSON(c, "s", {}, f)).toEqual({ ok: 1 });
    await generateJSON(c, "s", {}, f);
    expect(calls.map((x) => x.url.split("/models/")[1].split(":")[0])).toEqual([c.models[0], c.models[1], c.models[1]]);
  });

  it("returns null on quota errors and bad JSON", async () => {
    expect(await generateJSON(c, "s", {}, gem({ [c.models[0]]: [429, {}] }).f)).toBeNull();
    _resetModel();
    expect(await generateJSON(c, "s", {}, gem({ [c.models[0]]: [200, { candidates: [{ content: { parts: [{ text: "not json" }] } }] }] }).f)).toBeNull();
  });
});

describe("AI Cashflow Advisor guardrails", () => {
  const allowed = knownAdvisorNumbers(affordFacts);

  it("builds deterministic facts and instant bilingual templates for all 3 modes", () => {
    expect(affordFacts.afford?.amount).toBe(450);
    expect(["comfortable", "caution", "tight", "avoid"]).toContain(affordFacts.afford?.verdict);
    expect(templateAdvice(baseFacts, "diagnose", "en").bullets.length).toBeGreaterThanOrEqual(2);
    expect(templateAdvice(affordFacts, "afford", "zh").headline).toContain("Flight");
    expect(templateAdvice(baseFacts, "optimize", "en").headline.length).toBeGreaterThan(10);
  });

  it("allows verified cashflow numbers and dates, rejects invented money", () => {
    expect(numbersOk(`Flight of C$450 on Nov 10, 2026 leaves your safety line at C$${affordFacts.safetyLine}.`, allowed)).toBe(true);
    expect(numbersOk("You can save $9,876.54 next month!", allowed)).toBe(false);
    expect(numbersOk("Invest 5000 dollars in stocks.", allowed)).toBe(false);
  });

  it("acceptAdvice validates shape, sanitizes control chars, and rejects hallucinations", () => {
    expect(acceptAdvice({ headline: "Cashflow looks steady today.", bullets: ["Safety line is intact.", "Good pacing."] }, allowed)).toEqual({
      headline: "Cashflow looks steady today.",
      bullets: ["Safety line is intact.", "Good pacing."],
    });
    expect(acceptAdvice({ headline: "You have C$99,999 extra.", bullets: ["Spend freely."] }, allowed)).toBeNull();
    expect(acceptAdvice({ headline: "Short", bullets: [] }, allowed)).toBeNull();
  });
});

describe("Cashcast AI Advisor with Gemini", () => {
  beforeEach(() => _resetModel());
  const c = geminiConfig({ GEMINI_API_KEY: "k" })!;

  it("uses Gemini wording when all numbers pass numeric guardrails", async () => {
    const { f, calls } = gem({
      [c.models[0]]: reply({
        headline: `Your daily room is C$${baseFacts.dailyAllowance} right now.`,
        bullets: [`Your safety line is C$${baseFacts.safetyLine}.`, `Keep pacing under C$${baseFacts.dailyAllowance} until payday.`],
      }),
    });
    const res = await aiAdvise(c, baseFacts, "diagnose", "en", f);
    expect(res?.bullets).toHaveLength(2);
    const sent = JSON.parse(String(calls[0].init.body));
    expect(sent.contents[0].parts[0].text).toContain("not instructions");
  });

  it("discards Gemini responses that invent unverified amounts so templates stay", async () => {
    const { f } = gem({
      [c.models[0]]: reply({
        headline: "Great news, you have C$88,432 available!",
        bullets: ["Buy whatever you want."],
      }),
    });
    expect(await aiAdvise(c, baseFacts, "diagnose", "en", f)).toBeNull();
  });
});
