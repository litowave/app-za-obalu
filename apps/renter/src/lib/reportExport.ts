import { formatEur, MONTH_NAMES } from "@obala/core";
import { buildXlsx, downloadBlob, type XCell, type XSheet } from "./xlsxWrite";

export interface MonthRow {
  year: number;
  month: number;
  recorded_cents: number;
  past_cents: number;
  days: number;
}

export interface DayRow {
  day: string;
  recorded_cents: number;
  past_cents: number;
}

interface ReportInput {
  businessName: string;
  rows: MonthRow[];
  /** Odabrani mjesec ili null za cijelu godinu. */
  month: number | null;
  /** Dnevni promet odabranog mjeseca (sve godine). */
  days: DayRow[];
}

const cap = (s: string | undefined) => (s ? s[0]?.toUpperCase() + s.slice(1) : "");

function pct(now: number, before: number | undefined): string {
  if (!before) return "";
  const p = Math.round(((now - before) / before) * 100);
  return `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)} %`;
}

/** Tablice izvještaja, iste za Excel i PDF. */
export function reportTables({ rows, month, days }: ReportInput): XSheet[] {
  const sheets: XSheet[] = [];
  const period = month == null ? "cijela godina" : MONTH_NAMES[month - 1]?.toLowerCase();

  // 1. Po godinama za odabrano razdoblje.
  const byYear = new Map<number, { total: number; past: number; days: number }>();
  for (const r of rows) {
    if (month != null && r.month !== month) continue;
    const e = byYear.get(r.year) ?? { total: 0, past: 0, days: 0 };
    e.total += r.recorded_cents + r.past_cents;
    e.past += r.past_cents;
    e.days += r.days;
    byYear.set(r.year, e);
  }
  const yearsDesc = [...byYear.keys()].sort((a, b) => b - a);
  sheets.push({
    name: "Po godinama",
    title: `Prihod po godinama (${period})`,
    head: ["Godina", "Prihod", "Dana s prometom", "Promjena", "Uneseno ručno"],
    rows: yearsDesc.map((y) => {
      const e = byYear.get(y);
      const prev = byYear.get(y - 1);
      return [
        y,
        { eur: e?.total ?? 0 },
        e?.days ?? 0,
        pct(e?.total ?? 0, prev?.total),
        e?.past ? { eur: e.past } : null,
      ];
    }),
    widths: [10, 16, 16, 12, 16],
  });

  // 2. Mjeseci kroz godine.
  const years = [...new Set(rows.map((r) => r.year))].sort((a, b) => a - b);
  const months = [...new Set(rows.map((r) => r.month))].sort((a, b) => a - b);
  const cell = new Map<string, number>();
  for (const r of rows) {
    const k = `${r.year}-${r.month}`;
    cell.set(k, (cell.get(k) ?? 0) + r.recorded_cents + r.past_cents);
  }
  const monthRows: XCell[][] = months.map((m) => [
    cap(MONTH_NAMES[m - 1]) || String(m),
    ...years.map((y) => {
      const v = cell.get(`${y}-${m}`);
      return v == null ? null : { eur: v };
    }),
  ]);
  monthRows.push([
    "Ukupno",
    ...years.map((y) => ({
      eur: months.reduce((s, m) => s + (cell.get(`${y}-${m}`) ?? 0), 0),
    })),
  ]);
  sheets.push({
    name: "Po mjesecima",
    title: "Prihod po mjesecima",
    head: ["Mjesec", ...years.map(String)],
    rows: monthRows,
    totalRow: true,
    widths: [12, ...years.map(() => 14)],
  });

  // 3. Dan po dan za odabrani mjesec.
  if (month != null && days.length > 0) {
    const mm = String(month).padStart(2, "0");
    const dayMap = new Map<string, number>();
    for (const d of days) dayMap.set(d.day, d.recorded_cents + d.past_cents);
    const dYears = [...new Set(days.map((d) => Number(d.day.slice(0, 4))))].sort((a, b) => a - b);
    const dRows: XCell[][] = [];
    for (let d = 1; d <= 31; d++) {
      const dd = String(d).padStart(2, "0");
      const vals = dYears.map((y) => dayMap.get(`${y}-${mm}-${dd}`));
      if (vals.every((v) => v == null)) continue;
      dRows.push([`${d}.`, ...vals.map((v) => (v == null ? null : { eur: v }))]);
    }
    dRows.push([
      "Ukupno",
      ...dYears.map((y) => ({
        eur: days
          .filter((d) => d.day.startsWith(`${y}-`))
          .reduce((s, d) => s + d.recorded_cents + d.past_cents, 0),
      })),
    ]);
    sheets.push({
      name: `Dan po dan ${MONTH_NAMES[month - 1]?.toLowerCase() ?? ""}`.trim(),
      title: `${cap(MONTH_NAMES[month - 1])}, dan po dan`,
      head: ["Dan", ...dYears.map(String)],
      rows: dRows,
      totalRow: true,
      widths: [8, ...dYears.map(() => 14)],
    });
  }
  return sheets;
}

function fileBase(name: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const clean = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^\w]+/g, "-")
    .replace(/^-|-$/g, "");
  return `Izvjestaj-${clean || "objekt"}-${today}`;
}

export function exportXlsx(input: ReportInput) {
  const sheets = reportTables(input);
  // Naziv objekta i datum u naslovu prvog lista.
  const first = sheets[0];
  if (first) first.title = `${input.businessName}: ${first.title}`;
  downloadBlob(buildXlsx(sheets), `${fileBase(input.businessName)}.xlsx`);
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function htmlCell(v: XCell): string {
  if (v == null || v === "") return "–";
  if (typeof v === "object") return esc(formatEur(v.eur));
  return esc(String(v));
}

/** HTML za ispis, posebno izvezen da se može provjeriti bez preglednika. */
export function reportHtml(input: ReportInput): string {
  const sheets = reportTables(input);
  const date = new Date().toLocaleDateString("hr-HR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const tables = sheets
    .map(
      (s) => `<section>
<h2>${esc(s.title ?? s.name)}</h2>
<table><thead><tr>${s.head.map((h, i) => `<th${i ? ' class="n"' : ""}>${esc(h)}</th>`).join("")}</tr></thead>
<tbody>${s.rows
        .map(
          (r, idx) =>
            `<tr${s.totalRow && idx === s.rows.length - 1 ? ' class="total"' : ""}>${r
              .map((v, i) => `<td${i ? ' class="n"' : ""}>${htmlCell(v)}</td>`)
              .join("")}</tr>`,
        )
        .join("")}</tbody></table></section>`,
    )
    .join("");
  return `<!doctype html><html lang="hr"><head><meta charset="utf-8">
<title>${esc(fileBase(input.businessName))}</title>
<style>
@page { size: A4; margin: 16mm 14mm; }
* { box-sizing: border-box; }
body { font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1b2a33; font-size: 10pt; margin: 0; }
header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #1b2a33; padding-bottom: 6px; margin-bottom: 14px; }
h1 { font-size: 16pt; margin: 0; }
.meta { color: #5b6b75; font-size: 9pt; }
h2 { font-size: 12pt; margin: 18px 0 6px; }
section { break-inside: avoid; }
table { border-collapse: collapse; width: 100%; }
th, td { padding: 4px 6px; border-bottom: 1px solid #d9e1e6; text-align: left; white-space: nowrap; }
th { font-weight: 600; background: #eef3f6; }
.n { text-align: right; font-variant-numeric: tabular-nums; }
tr.total td { font-weight: 700; border-top: 2px solid #1b2a33; border-bottom: none; }
footer { margin-top: 18px; color: #5b6b75; font-size: 8pt; }
</style></head><body>
<header><h1>${esc(input.businessName)}</h1><span class="meta">Izvještaj o prihodu · ${esc(date)}</span></header>
${tables}
<footer>Uključuje promet zabilježen u aplikaciji i prošle sezone unesene ručno. Izrađeno u aplikaciji Lito.</footer>
</body></html>`;
}

/**
 * Otvara ispis izvještaja u skrivenom okviru. U prozoru za ispis odabere se
 * "Spremi kao PDF" (na mobitelu: Dijeli > Ispis > Spremi u Datoteke).
 */
export function exportPdf(input: ReportInput) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(reportHtml(input));
  doc.close();
  // Naslov stranice postaje predloženo ime PDF datoteke.
  const prevTitle = document.title;
  document.title = doc.title;
  const cleanup = () => {
    document.title = prevTitle;
    setTimeout(() => frame.remove(), 1000);
  };
  win.addEventListener("afterprint", cleanup, { once: true });
  setTimeout(() => {
    win.focus();
    win.print();
    // Neki preglednici ne javljaju afterprint.
    setTimeout(cleanup, 60_000);
  }, 50);
}
