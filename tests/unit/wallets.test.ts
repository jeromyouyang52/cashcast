import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { parseCSV, parseTable, rows } from "@/lib/csv";
import { detect } from "@/lib/detect";
import { isXlsx, readXlsx, serialDate } from "@/lib/xlsx";

const fx = (f: string) => new Uint8Array(readFileSync(`tests/fixtures/${f}`));

/** Same checks as the bank fixtures: one fictional ledger, 47 real rows. */
function sameLedger(r: ReturnType<typeof parseCSV>, bank: string) {
  expect(r.bank).toBe(bank);
  // 47 real rows; neutral transfers, closed orders and full refunds are left out.
  expect(r.txns).toHaveLength(47);
  expect(r.txns.find((t) => /RENT/.test(t.desc))!.amount).toBe(-1250);
  expect(r.txns.find((t) => /PAYROLL/.test(t.desc))!.amount).toBe(1380);
  expect(r.txns[0].date).toBe("2026-08-01");
  expect(r.txns.some((t) => t.balance !== undefined)).toBe(false);
  // Card tails, account emails and order numbers never reach a description.
  expect(JSON.stringify(r.txns)).not.toMatch(/1234|example\.com|4200002026/);
  const d = detect(r.txns, "2026-11-08");
  expect(d.items.find((i) => /netflix/i.test(i.name))).toMatchObject({ kind: "sub", cadence: "monthly", amount: -16.49, next: "2026-12-05" });
  expect(d.items.find((i) => i.kind === "income")).toMatchObject({ cadence: "biweekly", amount: 1380 });
}

describe("WeChat Pay and Alipay bills", () => {
  test("WeChat Pay CSV (UTF-8, 16-line preamble, ¥ amounts)", () => sameLedger(parseCSV(fx("wechat.csv")), "微信支付"));
  test("Alipay CSV (GBK, 18-line preamble, 不计收支 rows)", () => sameLedger(parseCSV(fx("alipay.csv")), "支付宝"));

  test("neutral, closed and fully refunded rows are skipped", () => {
    const all = [...parseCSV(fx("wechat.csv")).txns, ...parseCSV(fx("alipay.csv")).txns];
    expect(all.some((t) => /某商城|某外卖|某店铺|余额宝|招商银行/.test(t.desc))).toBe(false);
  });

  test("WeChat '/' placeholders don't end up in descriptions", () => {
    expect(parseCSV(fx("wechat.csv")).txns.some((t) => t.desc.includes("/"))).toBe(false);
  });
});

// ---------- .xlsx ----------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const col = (j: number) => String.fromCharCode(65 + j);

/** A real (deflated) .xlsx with shared strings, like WeChat's export. Optional date-styled serials in column A. */
function makeXlsx(table: string[][], serialDates = false): Uint8Array {
  const strings: string[] = [];
  const sid = (s: string) => (strings.includes(s) ? strings.indexOf(s) : strings.push(s) - 1);
  const rowsXml = table
    .map((r, i) => {
      const cells = r
        .map((c, j) => {
          if (c === "") return "";
          const ref = `${col(j)}${i + 1}`;
          if (serialDates && j === 0 && /^\d{4}-\d{2}-\d{2} /.test(c)) {
            const serial = Date.parse(c.replace(" ", "T") + "Z") / 86400000 + 25569;
            return `<c r="${ref}" s="1"><v>${serial}</v></c>`;
          }
          return `<c r="${ref}" t="s"><v>${sid(c)}</v></c>`;
        })
        .join("");
      return `<row r="${i + 1}">${cells}</row>`;
    })
    .join("");
  const files: Record<string, string> = {
    "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
    "xl/worksheets/sheet1.xml": `<?xml version="1.0"?><worksheet><sheetData>${rowsXml}</sheetData></worksheet>`,
    "xl/sharedStrings.xml": `<?xml version="1.0"?><sst>${strings.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join("")}</sst>`,
    "xl/styles.xml": `<?xml version="1.0"?><styleSheet><numFmts><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>`,
  };
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameB = enc.encode(name);
    const raw = enc.encode(text);
    const data = new Uint8Array(deflateRawSync(raw));
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(8, 8, true);
    lh.setUint32(18, data.length, true);
    lh.setUint32(22, raw.length, true);
    lh.setUint16(26, nameB.length, true);
    locals.push(new Uint8Array(lh.buffer), nameB, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(10, 8, true);
    ch.setUint32(20, data.length, true);
    ch.setUint32(24, raw.length, true);
    ch.setUint16(28, nameB.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cdSize = central.reduce((s, b) => s + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const parts = [...locals, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((s, b) => s + b.length, 0));
  let p = 0;
  for (const b of parts) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}

describe("xlsx", () => {
  const table = rows(new TextDecoder().decode(fx("wechat.csv")).replace(/^﻿/, ""));

  test("WeChat Pay .xlsx reads the same as its CSV", async () => {
    const bytes = makeXlsx(table);
    expect(isXlsx(bytes)).toBe(true);
    expect(isXlsx(fx("wechat.csv"))).toBe(false);
    sameLedger(parseTable(await readXlsx(bytes)), "微信支付");
  });

  test("date-formatted cells come back as dates", async () => {
    sameLedger(parseTable(await readXlsx(makeXlsx(table, true))), "微信支付");
  });

  test("serialDate", () => {
    expect(serialDate(46265.5)).toBe("2026-08-31 12:00:00");
  });

  test("garbage is refused, not guessed", async () => {
    await expect(readXlsx(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0]))).rejects.toThrow();
  });
});
