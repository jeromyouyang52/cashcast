/**
 * Minimal .xlsx reader: first sheet → string[][]. Runs in the browser; nothing is uploaded.
 *
 * Enough for bill exports (WeChat Pay sends .xlsx): shared and inline strings, numbers, and
 * date-formatted cells turned back into "YYYY-MM-DD HH:MM:SS". No formulas, no styling.
 * Zip entries are inflated with the platform's DecompressionStream, so no library ships.
 */

const MAX_UNZIPPED = 60 * 1024 * 1024; // refuse zip bombs
const td = new TextDecoder("utf-8");

export const isXlsx = (b: Uint8Array) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

interface Entry {
  name: string;
  method: number;
  size: number;
  usize: number;
  offset: number;
}

function entries(b: Uint8Array): Map<string, Entry> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = new Map<string, Entry>();
  let total = 0;
  for (let k = 0; k < count; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("bad zip");
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const usize = v.getUint32(p + 24, true);
    const n = v.getUint16(p + 28, true);
    const e = v.getUint16(p + 30, true);
    const c = v.getUint16(p + 32, true);
    const offset = v.getUint32(p + 42, true);
    const name = td.decode(b.subarray(p + 46, p + 46 + n));
    total += usize;
    if (total > MAX_UNZIPPED) throw new Error("too big");
    out.set(name, { name, method, size, usize, offset });
    p += 46 + n + e + c;
  }
  return out;
}

async function read(b: Uint8Array, e: Entry): Promise<string> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (v.getUint32(e.offset, true) !== 0x04034b50) throw new Error("bad entry");
  const start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
  const raw = b.subarray(start, start + e.size);
  if (e.method === 0) return td.decode(raw);
  if (e.method !== 8) throw new Error("unsupported compression");
  const stream = new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return td.decode(await new Response(stream).arrayBuffer());
}

const unxml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&amp;/g, "&");

/** All <t> text inside one fragment (rich-text runs are several <t>s). */
const texts = (frag: string) => [...frag.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join("");

function sharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
}

/** Style index → is a date format. Built-in ids 14–22 and 45–47, or a custom code with y/m/d/h. */
function dateStyles(xml: string | null): Set<number> {
  const out = new Set<number>();
  if (!xml) return out;
  const custom = new Map<number, string>();
  for (const m of xml.matchAll(/<numFmt\s[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)) custom.set(+m[1], unxml(m[2]));
  const xfs = xml.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1] ?? "";
  [...xfs.matchAll(/<xf\s[^>]*?numFmtId="(\d+)"/g)].forEach((m, i) => {
    const id = +m[1];
    const code = (custom.get(id) ?? "").replace(/\[[^\]]*\]|"[^"]*"/g, "");
    if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || /[ymdh]/i.test(code)) out.add(i);
  });
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Excel serial (days since 1899-12-30) → "YYYY-MM-DD HH:MM:SS". */
export function serialDate(x: number): string {
  const ms = Math.round((x - 25569) * 86400) * 1000;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

const colIndex = (ref: string) => {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

function sheetRows(xml: string, shared: string[], dates: Set<number>): string[][] {
  const out: string[][] = [];
  for (const rm of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const row: string[] = [];
    let next = 0;
    for (const cm of (rm[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const body = cm[2] ?? "";
      const ref = attrs.match(/\br="([A-Z]+\d+)"/)?.[1];
      const j = ref ? colIndex(ref) : next;
      next = j + 1;
      const type = attrs.match(/\bt="(\w+)"/)?.[1];
      const style = Number(attrs.match(/\bs="(\d+)"/)?.[1] ?? -1);
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let cell = "";
      if (type === "s") cell = shared[Number(v)] ?? "";
      else if (type === "inlineStr") cell = texts(body);
      else if (type === "str" || type === "e") cell = unxml(v ?? "");
      else if (type === "b") cell = v === "1" ? "TRUE" : "FALSE";
      else if (v !== undefined) cell = dates.has(style) && Number(v) > 0 ? serialDate(Number(v)) : v;
      while (row.length < j) row.push("");
      row[j] = cell.trim();
    }
    if (row.some((c) => c !== "")) out.push(row);
  }
  return out;
}

/** The first worksheet of an .xlsx file as rows of cell text. Throws on anything that isn't one. */
export async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const zip = entries(bytes);
  const get = async (name: string) => (zip.has(name) ? read(bytes, zip.get(name)!) : null);
  let sheetPath = "xl/worksheets/sheet1.xml";
  if (!zip.has(sheetPath)) {
    const first = [...zip.keys()].filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
    if (!first) throw new Error("no sheet");
    sheetPath = first;
  }
  const [sheet, ss, styles] = await Promise.all([get(sheetPath), get("xl/sharedStrings.xml"), get("xl/styles.xml")]);
  return sheetRows(sheet!, sharedStrings(ss), dateStyles(styles));
}
