/**
 * Prošle sezone: pretvara tablicu (Excel, CSV, zalijepljeno ili očitano s fotografije)
 * u dnevne iznose. Prepoznaje dva oblika:
 *
 * 1. Popis: stupac s datumom i stupac s iznosom (red po danu ili po prodaji, zbraja se po danu).
 * 2. Bilježnica: redovi su dani u mjesecu (1 do 31), stupci mjeseci (7., 8., srpanj, VII...),
 *    ili obrnuto. Godina se uzima iz naziva lista, iz tablice ili je upisuje korisnik.
 */

export type Cell = string | number | Date | null | undefined;
export type Grid = Cell[][];

export interface PastDay {
  /** "YYYY-MM-DD" */
  day: string;
  cents: number;
}

export interface PastParse {
  days: PastDay[];
  layout: "list" | "notebook" | null;
  /** Tablica nema godinu, pa je mora upisati korisnik. */
  needsYear: boolean;
  /** Ćelije koje izgledaju kao iznos, a nisu se mogle pročitati. */
  skipped: number;
}

/** Tečaj konverzije kune u euro (1 € = 7,53450 kn). */
export const HRK_PER_EUR = 7.5345;

export const MONTH_NAMES = [
  "siječanj",
  "veljača",
  "ožujak",
  "travanj",
  "svibanj",
  "lipanj",
  "srpanj",
  "kolovoz",
  "rujan",
  "listopad",
  "studeni",
  "prosinac",
] as const;

/** Početak naziva mjeseca na hrvatskom, engleskom i njemačkom, te rimski broj. */
const MONTH_TOKENS: [RegExp, number][] = [
  [/^(sij|jan|jän)/, 1],
  [/^(velj|feb)/, 2],
  [/^(ožu|ozu|mar|mär)/, 3],
  [/^(tra|apr)/, 4],
  [/^(svi|may|mai|maj)/, 5],
  [/^(lip|jun)/, 6],
  [/^(srp|jul)/, 7],
  [/^(kol|aug)/, 8],
  [/^(ruj|sep)/, 9],
  [/^(lis|oct|okt)/, 10],
  [/^(stu|nov)/, 11],
  [/^(pro|dec|dez)/, 12],
];
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];

const pad = (n: number) => String(n).padStart(2, "0");

export function isoDay(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * Iznos iz ćelije. Razumije "1.234,50", "1234,5", "1,234.50", "120 €", "900 kn".
 * Točka ili zarez iza kojih su točno tri znamenke smatraju se tisućicama.
 */
export function parseAmount(c: Cell): number | null {
  if (typeof c === "number") return Number.isFinite(c) ? c : null;
  if (typeof c !== "string") return null;
  let s = c
    .trim()
    .toLowerCase()
    .replace(/€|eur|kn|hrk|kune?/g, "")
    .replace(/[\s ']/g, "");
  if (s === "" || s === "-") return null;
  const neg = s.startsWith("-");
  if (neg) s = s.slice(1);
  if (!/^[\d.,]+$/.test(s)) return null;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  let n: number;
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? "." : ",";
    const thou = dec === "." ? "," : ".";
    n = Number(s.split(thou).join("").replace(dec, "."));
  } else {
    const sep = lastDot >= 0 ? "." : lastComma >= 0 ? "," : null;
    if (!sep) n = Number(s);
    else {
      const parts = s.split(sep);
      const thousands = parts.length > 2 || (parts.length === 2 && parts[1]?.length === 3);
      n = thousands ? Number(parts.join("")) : Number(parts.join("."));
    }
  }
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

/** Puni datum iz ćelije: Date, "1.7.2024.", "01.07.24", "2024-07-01", "1/7/2024". */
export function parseDate(c: Cell): { y: number | null; m: number; d: number } | null {
  const r = parseDateRaw(c);
  if (!r || r.m < 1 || r.m > 12 || r.d < 1 || r.d > 31) return null;
  if (r.y != null && (r.y < 1980 || r.y > 2100)) return null;
  return r;
}

function parseDateRaw(c: Cell): { y: number | null; m: number; d: number } | null {
  if (c instanceof Date) {
    if (Number.isNaN(c.getTime())) return null;
    return { y: c.getUTCFullYear(), m: c.getUTCMonth() + 1, d: c.getUTCDate() };
  }
  if (typeof c !== "string") return null;
  const s = c.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})\.?$/.exec(s);
  if (m) {
    const y = Number(m[3]);
    return { y: y < 100 ? 2000 + y : y, m: Number(m[2]), d: Number(m[1]) };
  }
  m = /^(\d{1,2})\.\s?(\d{1,2})\.$/.exec(s);
  if (m) return { y: null, m: Number(m[2]), d: Number(m[1]) };
  return null;
}

/** Mjesec iz zaglavlja: "7", "7.", "07", "VII", "srpanj", "Srpanj 2024", "7. mjesec". */
export function parseMonth(c: Cell): number | null {
  if (typeof c === "number") return Number.isInteger(c) && c >= 1 && c <= 12 ? c : null;
  if (typeof c !== "string") return null;
  const s = c.trim().toLowerCase();
  let m = /^(\d{1,2})\.?(\s*(mj|mjesec))?\.?$/.exec(s);
  if (m) {
    const n = Number(m[1]);
    return n >= 1 && n <= 12 ? n : null;
  }
  m = /^([ivx]+)\.?$/.exec(s);
  if (m) {
    const i = ROMAN.indexOf(m[1] ?? "");
    return i >= 0 ? i + 1 : null;
  }
  const word =
    s
      .replace(/[^a-zčćžšđäöü]/g, " ")
      .trim()
      .split(/\s+/)[0] ?? "";
  if (word.length < 3) return null;
  for (const [re, n] of MONTH_TOKENS) if (re.test(word)) return n;
  return null;
}

/** Dan u mjesecu iz ćelije: 1 do 31, "1." je također dan. */
function parseDayNumber(c: Cell): number | null {
  const n =
    typeof c === "number" ? c : typeof c === "string" ? Number(c.trim().replace(/\.$/, "")) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
}

/** Godina napisana u naslovu ili nazivu lista: "2024", "Sezona 2019.", "Cabane 2021". */
export function findYear(text: string | null | undefined): number | null {
  if (!text) return null;
  const m = /(?:^|\D)(19[89]\d|20\d\d)(?:\D|$)/.exec(text);
  return m ? Number(m[1]) : null;
}

const TOTAL_HEADER = /ukupn|iznos|promet|total|suma|zbroj|uteržak|uterzak|prihod|utržak|utrzak/i;

function addDay(map: Map<string, number>, day: string | null, amount: number) {
  if (!day) return;
  map.set(day, (map.get(day) ?? 0) + amount);
}

function finish(
  map: Map<string, number>,
  layout: PastParse["layout"],
  needsYear: boolean,
  skipped: number,
): PastParse {
  const days = [...map.entries()]
    .map(([day, v]) => ({ day, cents: Math.round(v * 100) }))
    .filter((d) => d.cents > 0)
    .sort((a, b) => a.day.localeCompare(b.day));
  return { days, layout, needsYear, skipped };
}

/** Oblik 1: stupac s datumima i stupac s iznosima. */
function parseList(grid: Grid, year: number | null): PastParse | null {
  const width = Math.max(0, ...grid.map((r) => r.length));
  let dateCol = -1;
  let best = 0;
  for (let c = 0; c < width; c++) {
    const n = grid.filter((r) => parseDate(r[c])).length;
    if (n > best) {
      best = n;
      dateCol = c;
    }
  }
  if (best < 3) return null;
  const rows = grid.filter((r) => parseDate(r[dateCol]));
  // Stupac iznosa: onaj sa zaglavljem "ukupno/iznos/promet", inače prvi brojčani desno od datuma.
  const numeric = (c: number) => rows.filter((r) => parseAmount(r[c]) != null).length;
  const header = grid.find(
    (r) => !parseDate(r[dateCol]) && r.some((x) => typeof x === "string" && TOTAL_HEADER.test(x)),
  );
  let amountCol = -1;
  if (header) {
    amountCol = header.findIndex(
      (x, i) => i !== dateCol && typeof x === "string" && TOTAL_HEADER.test(x) && numeric(i) > 0,
    );
  }
  if (amountCol < 0) {
    for (let c = 0; c < width; c++) {
      if (c === dateCol) continue;
      if (numeric(c) >= rows.length / 2) {
        amountCol = c;
        if (c > dateCol) break;
      }
    }
  }
  if (amountCol < 0) return null;
  const map = new Map<string, number>();
  let needsYear = false;
  let skipped = 0;
  for (const r of rows) {
    const d = parseDate(r[dateCol]);
    const a = parseAmount(r[amountCol]);
    if (!d) continue;
    if (a == null) {
      if (r[amountCol] != null && String(r[amountCol]).trim() !== "") skipped++;
      continue;
    }
    const y = d.y ?? year;
    if (y == null) {
      needsYear = true;
      continue;
    }
    addDay(map, isoDay(y, d.m, d.d), a);
  }
  return finish(map, "list", needsYear, skipped);
}

/** Oblik 2: redovi su dani 1 do 31, stupci mjeseci (zaglavlje bilo gdje iznad). */
function parseNotebook(grid: Grid, year: number | null): PastParse | null {
  const width = Math.max(0, ...grid.map((r) => r.length));
  // Stupac s danima: najviše različitih brojeva 1..31 po redu.
  let dayCol = -1;
  let best = 0;
  for (let c = 0; c < width; c++) {
    const seen = new Set(grid.map((r) => parseDayNumber(r[c])).filter((x) => x != null));
    if (seen.size > best) {
      best = seen.size;
      dayCol = c;
    }
  }
  if (best < 5) return null;
  const firstDayRow = grid.findIndex((r) => parseDayNumber(r[dayCol]) != null);
  // Zaglavlje: red iznad dana s najviše prepoznatih mjeseci.
  let headerRow = -1;
  let months: (number | null)[] = [];
  for (let r = 0; r < firstDayRow; r++) {
    const ms = Array.from({ length: width }, (_, c) =>
      c === dayCol ? null : parseMonth(grid[r]?.[c]),
    );
    if (ms.filter((x) => x != null).length > months.filter((x) => x != null).length) {
      months = ms;
      headerRow = r;
    }
  }
  if (headerRow < 0) return null;
  const titleYear =
    year ??
    findYear(
      grid
        .slice(0, firstDayRow)
        .flat()
        .filter((x) => typeof x === "string" || typeof x === "number")
        .join(" "),
    );
  if (titleYear == null) return { days: [], layout: "notebook", needsYear: true, skipped: 0 };
  const map = new Map<string, number>();
  let skipped = 0;
  for (let r = firstDayRow; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const d = parseDayNumber(row[dayCol]);
    if (d == null) continue;
    months.forEach((m, c) => {
      if (m == null) return;
      const cell = row[c];
      const a = parseAmount(cell);
      if (a == null) {
        if (cell != null && String(cell).trim() !== "" && String(cell).trim() !== "-") skipped++;
        return;
      }
      addDay(map, isoDay(titleYear, m, d), a);
    });
  }
  return finish(map, "notebook", false, skipped);
}

function transpose(grid: Grid): Grid {
  const width = Math.max(0, ...grid.map((r) => r.length));
  return Array.from({ length: width }, (_, c) => grid.map((r) => r[c]));
}

/**
 * Glavna funkcija. year: godina za tablice bez godine (iz naziva lista ili od korisnika).
 * Vraća iznose u eurima pretvorene u cente; kune pretvara pozivatelj (toEurCents).
 */
export function parsePastTable(grid: Grid, year: number | null = null): PastParse {
  const tries = [
    parseList(grid, year),
    parseNotebook(grid, year),
    parseNotebook(transpose(grid), year),
  ];
  const found = tries.filter((t): t is PastParse => t != null);
  if (found.length === 0) return { days: [], layout: null, needsYear: false, skipped: 0 };
  // Najviše pročitanih dana; ako nijedan nema dane, javi da treba godina.
  found.sort((a, b) => b.days.length - a.days.length || Number(b.needsYear) - Number(a.needsYear));
  return found[0] as PastParse;
}

/** Iznos u kunama (u "centima" kune, tj. lipama) pretvara u euro cente. */
export function toEurCents(cents: number, currency: "eur" | "hrk"): number {
  return currency === "hrk" ? Math.round(cents / HRK_PER_EUR) : cents;
}

/** Zbroj po mjesecu za pregled prije spremanja: [{ month: "2024-07", days, cents }]. */
export function sumByMonth(days: PastDay[]): { month: string; days: number; cents: number }[] {
  const map = new Map<string, { days: number; cents: number }>();
  for (const d of days) {
    const k = d.day.slice(0, 7);
    const e = map.get(k) ?? { days: 0, cents: 0 };
    e.days++;
    e.cents += d.cents;
    map.set(k, e);
  }
  return [...map.entries()].sort().map(([month, v]) => ({ month, ...v }));
}

/** CSV ili tekst zalijepljen iz Excela u tablicu. Sam prepoznaje ; , ili tabulator. */
export function parseCsv(text: string): Grid {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const sample = lines.slice(0, 20).join("\n");
  const count = (ch: string) => sample.split(ch).length;
  const delim = count("\t") > 1 ? "\t" : count(";") >= count(",") ? ";" : ",";
  const grid: Grid = [];
  for (const line of lines) {
    if (line.trim() === "") continue;
    const row: string[] = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) {
        row.push(cur);
        cur = "";
      } else cur += ch;
    }
    row.push(cur);
    grid.push(row);
  }
  return grid;
}

/** "1 dan", "2 dana", "21 dan", "11 dana". */
export function daysText(n: number): string {
  return `${n} ${n % 10 === 1 && n % 100 !== 11 ? "dan" : "dana"}`;
}
