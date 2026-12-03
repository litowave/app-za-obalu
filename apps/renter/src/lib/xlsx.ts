import type { Grid } from "@obala/core";

/**
 * Čita .xlsx u pregledniku bez dodatne biblioteke: .xlsx je ZIP s XML datotekama.
 * Raspakira se s DecompressionStream, a XML čita DOMParser. Datumi se prepoznaju
 * po formatu ćelije i vraćaju kao Date (UTC). Staru .xls datoteku treba spremiti
 * kao .xlsx ili CSV.
 */

export interface Sheet {
  name: string;
  grid: Grid;
}

interface ZipEntry {
  method: number;
  size: number;
  offset: number;
}

function readZipDirectory(buf: ArrayBuffer): Map<string, ZipEntry> {
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Datoteka nije .xlsx. Staru .xls spremi kao .xlsx ili CSV.");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const entries = new Map<string, ZipEntry>();
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    const lNameLen = v.getUint16(local + 26, true);
    const lExtraLen = v.getUint16(local + 28, true);
    entries.set(name, { method, size, offset: local + 30 + lNameLen + lExtraLen });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readEntry(buf: ArrayBuffer, e: ZipEntry | undefined): Promise<string | null> {
  if (!e) return null;
  const data = new Uint8Array(buf, e.offset, e.size);
  if (e.method === 0) return new TextDecoder().decode(data);
  if (e.method !== 8) throw new Error("Nepoznato sažimanje u datoteci.");
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return await new Response(stream).text();
}

const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
const all = (n: Document | Element, tag: string) => Array.from(n.getElementsByTagNameNS("*", tag));

/** Ugrađeni Excel formati datuma i vlastiti formati s d/m/y. */
function dateStyles(stylesXml: string | null): Set<number> {
  const out = new Set<number>();
  if (!stylesXml) return out;
  const doc = xml(stylesXml);
  const custom = new Map<number, string>();
  for (const f of all(doc, "numFmt")) {
    custom.set(Number(f.getAttribute("numFmtId")), f.getAttribute("formatCode") ?? "");
  }
  const cellXfs = all(doc, "cellXfs")[0];
  if (!cellXfs) return out;
  all(cellXfs, "xf").forEach((xf, i) => {
    const id = Number(xf.getAttribute("numFmtId") ?? 0);
    const code = (custom.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]/g, "").toLowerCase();
    if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (custom.has(id) && /[dy]/.test(code))) {
      out.add(i);
    }
  });
  return out;
}

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Excel serijski broj u datum (UTC, sustav 1900). */
function excelDate(serial: number): Date {
  return new Date(Math.round((serial - 25569) * 86400000));
}

export async function readXlsx(file: Blob): Promise<Sheet[]> {
  const buf = await file.arrayBuffer();
  const zip = readZipDirectory(buf);
  const [wbXml, relsXml, ssXml, stXml] = await Promise.all([
    readEntry(buf, zip.get("xl/workbook.xml")),
    readEntry(buf, zip.get("xl/_rels/workbook.xml.rels")),
    readEntry(buf, zip.get("xl/sharedStrings.xml")),
    readEntry(buf, zip.get("xl/styles.xml")),
  ]);
  if (!wbXml) throw new Error("Datoteka nije Excel tablica.");
  const shared = ssXml
    ? all(xml(ssXml), "si").map((si) =>
        all(si, "t")
          .map((t) => t.textContent ?? "")
          .join(""),
      )
    : [];
  const dates = dateStyles(stXml);
  const rels = new Map<string, string>();
  if (relsXml) {
    for (const r of all(xml(relsXml), "Relationship")) {
      rels.set(r.getAttribute("Id") ?? "", r.getAttribute("Target") ?? "");
    }
  }
  const sheets: Sheet[] = [];
  for (const s of all(xml(wbXml), "sheet")) {
    const rid =
      s.getAttributeNS(
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
        "id",
      ) ??
      s.getAttribute("r:id") ??
      "";
    const target = rels.get(rid);
    if (!target) continue;
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
    const sheetXml = await readEntry(buf, zip.get(path));
    if (!sheetXml) continue;
    const grid: Grid = [];
    for (const row of all(xml(sheetXml), "row")) {
      const r = Number(row.getAttribute("r") ?? grid.length + 1) - 1;
      const cells: Grid[number] = [];
      for (const c of all(row, "c")) {
        const ref = c.getAttribute("r");
        const ci = ref ? colIndex(ref) : cells.length;
        const t = c.getAttribute("t");
        const raw = all(c, "v")[0]?.textContent ?? null;
        let value: Grid[number][number] = null;
        if (t === "s" && raw != null) value = shared[Number(raw)] ?? null;
        else if (t === "inlineStr")
          value = all(c, "t")
            .map((x) => x.textContent ?? "")
            .join("");
        else if (t === "str" || t === "e") value = raw;
        else if (t === "b") value = raw;
        else if (raw != null) {
          const n = Number(raw);
          value = dates.has(Number(c.getAttribute("s") ?? -1)) ? excelDate(n) : n;
        }
        cells[ci] = value;
      }
      grid[r] = cells;
    }
    sheets.push({ name: s.getAttribute("name") ?? "", grid: Array.from(grid, (r) => r ?? []) });
  }
  return sheets;
}
