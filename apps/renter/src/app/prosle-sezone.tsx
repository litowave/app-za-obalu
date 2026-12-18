import {
  daysText,
  findYear,
  formatEur,
  type Grid,
  HRK_PER_EUR,
  MONTH_NAMES,
  type PastDay,
  parseAmount,
  parseCsv,
  parsePastTable,
  sumByMonth,
  toEurCents,
  zagrebToday,
} from "@obala/core";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  Body,
  Button,
  Card,
  Chip,
  color,
  ErrorText,
  Field,
  fonts,
  Label,
  Row,
  Screen,
  SectionHeading,
  space,
  Title,
} from "@/components/ui";
import { useBusiness } from "@/lib/business";
import { PAID_PLANS, PAST_IMPORT } from "@/lib/plans";
import { errorMessage, supabase } from "@/lib/supabase";
import { readXlsx } from "@/lib/xlsx";

type Currency = "eur" | "hrk";
type Mode = "manual" | "file" | "photo";

const WEEKDAYS = ["ned", "pon", "uto", "sri", "čet", "pet", "sub"];
const SHORT_MONTHS = [
  "sij",
  "velj",
  "ožu",
  "tra",
  "svi",
  "lip",
  "srp",
  "kol",
  "ruj",
  "lis",
  "stu",
  "pro",
];

/** Iznos za polje: 1234.5 → "1234,5". */
const toInput = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
/** Euro centi u iznos u odabranoj valuti. */
const fromCents = (cents: number, cur: Currency) =>
  cur === "hrk" ? (cents * HRK_PER_EUR) / 100 : cents / 100;
const monthLabel = (ym: string) => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}.`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

interface Stored {
  day: string;
  category: string;
  amount_cents: number;
}

/**
 * Prošle sezone: dnevni iznosi iz vremena prije aplikacije, za usporedbu u izvještajima.
 * Ručno po mjesecu (kao bilježnica) ili iz Excel/CSV tablice. Kune se pretvaraju u eure.
 */
export default function ProsleSezone() {
  const router = useRouter();
  const { active, canManage, refresh } = useBusiness();
  const [adding, setAdding] = useState(false);
  const businessId = active?.business.id ?? null;
  const thisYear = Number(zagrebToday().slice(0, 4));

  const [mode, setMode] = useState<Mode>("manual");
  const [category, setCategory] = useState("");
  const [stored, setStored] = useState<Stored[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!businessId) return;
    // Poslužitelj vraća najviše 1000 redaka odjednom, pa se čita po stranicama.
    const all: Stored[] = [];
    for (let from = 0; from < 100000; from += 1000) {
      const { data, error: e } = await supabase
        .from("past_revenue")
        .select("day, category, amount_cents")
        .eq("business_id", businessId)
        .order("day")
        .range(from, from + 999);
      if (e) return setError(errorMessage(e));
      all.push(...(data ?? []));
      if ((data ?? []).length < 1000) break;
    }
    setStored(all);
  }, [businessId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const categories = useMemo(
    () => [...new Set(stored.map((r) => r.category).filter(Boolean))].sort(),
    [stored],
  );

  if (!canManage) {
    return (
      <Screen>
        <Button title="‹ Natrag" kind="text" onPress={() => router.back()} />
        <Title>Prošle sezone</Title>
        <Body muted>Prošle sezone unose vlasnik i voditelj.</Body>
      </Screen>
    );
  }

  const biz = active?.business;
  if (biz && !biz.past_import && !biz.is_demo) {
    const addPastImport = async () => {
      setAdding(true);
      setError(null);
      const { error: e } = await supabase.rpc("add_past_import", { p_business_id: biz.id });
      setAdding(false);
      if (e) return void setError(errorMessage(e));
      await refresh();
    };
    return (
      <Screen>
        <Button title="‹ Izvještaji" kind="text" onPress={() => router.back()} />
        <Title>Prošle sezone</Title>
        <Body muted>
          Promet iz godina prije aplikacije unosiš ručno, iz Excel tablice, sa slike ili PDF-a
          bilježnice. Izvještaji ga onda uspoređuju s ovom sezonom.
        </Body>
        {PAID_PLANS ? <Body>{`${PAST_IMPORT.label}, ${PAST_IMPORT.price}.`}</Body> : null}
        {biz.plan === "notebook" ? (
          <Button
            title={
              PAID_PLANS
                ? `Dodaj unos prošlih godina, ${PAST_IMPORT.price}`
                : "Dodaj unos prošlih godina"
            }
            onPress={() => void addPastImport()}
            loading={adding}
            block
          />
        ) : (
          <Body muted>Unos prošlih godina dodaje se uz paket Bilježnica, u Postavkama.</Body>
        )}
        {error ? <ErrorText>{error}</ErrorText> : null}
      </Screen>
    );
  }

  return (
    <Screen>
      <Button title="‹ Izvještaji" kind="text" onPress={() => router.back()} />
      <Title>Prošle sezone</Title>
      <Body muted>
        Promet iz godina prije aplikacije, dan po dan. Služi samo za usporedbu u izvještajima i vodi
        se odvojeno od prometa zabilježenog u aplikaciji.
      </Body>

      <Row>
        <Chip
          label="Ručno po mjesecu"
          selected={mode === "manual"}
          onPress={() => setMode("manual")}
        />
        <Chip
          label="Iz Excela ili CSV-a"
          selected={mode === "file"}
          onPress={() => setMode("file")}
        />
        <Chip
          label="Sa slike ili PDF-a"
          selected={mode === "photo"}
          onPress={() => setMode("photo")}
        />
      </Row>

      <View>
        <Field
          label="Na što se odnosi (neobavezno)"
          value={category}
          onChangeText={setCategory}
          placeholder="prazno = cijeli objekt, ili npr. Cabane"
          maxLength={40}
        />
        {categories.length > 0 ? (
          <Row>
            <Chip
              label="Cijeli objekt"
              selected={category.trim() === ""}
              onPress={() => setCategory("")}
            />
            {categories.map((c) => (
              <Chip
                key={c}
                label={c}
                selected={category.trim() === c}
                onPress={() => setCategory(c)}
              />
            ))}
          </Row>
        ) : null}
      </View>

      {notice ? <Body>{notice}</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}

      {businessId && mode === "manual" ? (
        <ManualMonth
          businessId={businessId}
          category={category.trim()}
          stored={stored}
          thisYear={thisYear}
          onSaved={(msg) => {
            setNotice(msg);
            setError(null);
            void load();
          }}
          onError={setError}
        />
      ) : null}
      {businessId && mode === "file" ? (
        <FileImport
          businessId={businessId}
          category={category.trim()}
          stored={stored}
          onSaved={(msg) => {
            setNotice(msg);
            setError(null);
            void load();
          }}
          onError={setError}
        />
      ) : null}

      {businessId && mode === "photo" ? (
        <PhotoImport
          businessId={businessId}
          category={category.trim()}
          stored={stored}
          thisYear={thisYear}
          onSaved={(msg) => {
            setNotice(msg);
            setError(null);
            void load();
          }}
          onError={setError}
        />
      ) : null}

      {businessId ? (
        <StoredYears businessId={businessId} stored={stored} onChanged={load} onError={setError} />
      ) : null}
    </Screen>
  );
}

function CurrencyPicker({ value, onChange }: { value: Currency; onChange: (c: Currency) => void }) {
  return (
    <View>
      <Label>Iznosi su u</Label>
      <Row>
        <Chip label="eurima (€)" selected={value === "eur"} onPress={() => onChange("eur")} />
        <Chip label="kunama (kn)" selected={value === "hrk"} onPress={() => onChange("hrk")} />
      </Row>
      {value === "hrk" ? <Body muted>Spremaju se u eurima po tečaju 1 € = 7,53450 kn.</Body> : null}
    </View>
  );
}

/** Ručni unos: godina, mjesec i iznos za svaki dan, kao u bilježnici. */
function ManualMonth({
  businessId,
  category,
  stored,
  thisYear,
  onSaved,
  onError,
}: {
  businessId: string;
  category: string;
  stored: Stored[];
  thisYear: number;
  onSaved: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [year, setYear] = useState(String(thisYear - 1));
  const [month, setMonth] = useState(7);
  const y = Number(year);
  const validYear = Number.isInteger(y) && y >= 1980 && y <= thisYear;
  const [currency, setCurrency] = useState<Currency>(y <= 2022 ? "hrk" : "eur");
  const [inputs, setInputs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const today = zagrebToday();
  const n = validYear ? daysIn(y, month) : 0;

  // Spremljeni iznosi za odabrani mjesec i kategoriju, u eurocentima.
  const saved = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of stored) if (r.category === category) map.set(r.day, r.amount_cents);
    return map;
  }, [stored, category]);

  // Kod promjene godine predloži valutu: do 2022. kune, od 2023. euri.
  const lastYear = useRef(y);
  useEffect(() => {
    if (validYear && lastYear.current !== y) {
      lastYear.current = y;
      setCurrency(y <= 2022 ? "hrk" : "eur");
    }
  }, [y, validYear]);

  useEffect(() => {
    if (!validYear) return setInputs([]);
    setInputs(
      Array.from({ length: n }, (_, i) => {
        const c = saved.get(iso(y, month, i + 1));
        return c == null ? "" : toInput(fromCents(c, currency));
      }),
    );
  }, [validYear, y, month, n, saved, currency]);

  const total = inputs.reduce((a, s) => a + (parseAmount(s) ?? 0), 0);
  const filled = inputs.filter((s) => parseAmount(s) != null).length;

  async function save() {
    onError(null);
    const days: { day: string; amount_cents: number | null }[] = [];
    for (let i = 0; i < n; i++) {
      const day = iso(y, month, i + 1);
      const s = inputs[i]?.trim() ?? "";
      const before = saved.get(day) ?? null;
      if (s === "") {
        if (before != null) days.push({ day, amount_cents: null });
        continue;
      }
      const a = parseAmount(s);
      if (a == null || a < 0) return onError(`${i + 1}. dan: "${s}" nije iznos.`);
      const cents = toEurCents(Math.round(a * 100), currency);
      if (cents !== before) days.push({ day, amount_cents: cents });
    }
    if (days.some((d) => d.day >= today)) return onError("Ovdje se unose samo prošli dani.");
    if (days.length === 0) return onSaved("Nema promjena za spremiti.");
    setBusy(true);
    const { error } = await supabase.rpc("save_past_revenue", {
      p_business_id: businessId,
      p_days: days,
      p_category: category,
      p_source: "manual",
    });
    setBusy(false);
    if (error) return onError(errorMessage(error));
    onSaved(`Spremljeno: ${MONTH_NAMES[month - 1]} ${y}.`);
  }

  return (
    <View style={{ gap: space.m }}>
      <Row gap={space.m}>
        <View style={{ width: 120 }}>
          <Field
            label="Godina"
            value={year}
            onChangeText={setYear}
            keyboardType="number-pad"
            maxLength={4}
          />
        </View>
        <View style={{ flex: 1, minWidth: 180 }}>
          <CurrencyPicker value={currency} onChange={setCurrency} />
        </View>
      </Row>
      <Row>
        {SHORT_MONTHS.map((m, i) => (
          <Chip key={m} label={m} selected={month === i + 1} onPress={() => setMonth(i + 1)} />
        ))}
      </Row>
      {!validYear ? <ErrorText>Upiši godinu od 1980. do {thisYear}.</ErrorText> : null}
      {validYear ? (
        <Card style={{ gap: 2 }}>
          <Text style={s.cardTitle}>
            {MONTH_NAMES[month - 1]} {y}.
          </Text>
          {inputs.map((v, i) => {
            const day = iso(y, month, i + 1);
            const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
            const future = day >= today;
            return (
              <View key={day} style={s.dayRow}>
                <Text style={[s.dayLabel, wd === 0 || wd === 6 ? s.weekend : null]}>
                  {i + 1}. {WEEKDAYS[wd]}
                </Text>
                <TextInput
                  value={v}
                  editable={!future}
                  onChangeText={(t) => setInputs((prev) => prev.map((p, j) => (j === i ? t : p)))}
                  keyboardType="decimal-pad"
                  placeholder={future ? "" : currency === "hrk" ? "kn" : "€"}
                  placeholderTextColor={color.textMuted}
                  accessibilityLabel={`${i + 1}. ${MONTH_NAMES[month - 1]}`}
                  style={s.dayInput}
                />
              </View>
            );
          })}
          <Text style={s.total}>
            {daysText(filled)} · ukupno {toInput(total)} {currency === "hrk" ? "kn" : "€"}
            {currency === "hrk"
              ? ` (${formatEur(toEurCents(Math.round(total * 100), "hrk"))})`
              : ""}
          </Text>
        </Card>
      ) : null}
      <Button title="Spremi mjesec" onPress={save} loading={busy} disabled={!validYear} block />
    </View>
  );
}

/** Uvoz iz Excela (.xlsx), CSV-a ili teksta zalijepljenog iz tablice, s pregledom prije spremanja. */
function FileImport({
  businessId,
  category,
  stored,
  onSaved,
  onError,
}: {
  businessId: string;
  category: string;
  stored: Stored[];
  onSaved: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [sheets, setSheets] = useState<{ name: string; grid: Grid }[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [pasted, setPasted] = useState("");
  const [year, setYear] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);
  const today = zagrebToday();

  async function pick(file: File) {
    onError(null);
    setFileName(file.name);
    try {
      if (/\.xls$/i.test(file.name)) {
        throw new Error("Stari .xls format: u Excelu odaberi Spremi kao, pa .xlsx ili CSV.");
      }
      if (/\.(csv|txt|tsv)$/i.test(file.name)) {
        setSheets([{ name: file.name, grid: parseCsv(await file.text()) }]);
      } else {
        setSheets(await readXlsx(file));
      }
    } catch (e) {
      setSheets(null);
      onError(e instanceof Error ? e.message : "Datoteku nije moguće pročitati.");
    }
  }

  const source = useMemo(
    () => sheets ?? (pasted.trim() ? [{ name: "", grid: parseCsv(pasted) }] : null),
    [sheets, pasted],
  );

  const result = useMemo(() => {
    if (!source) return null;
    const userYear = Number(year) >= 1980 ? Number(year) : null;
    const map = new Map<string, number>();
    let needsYear = false;
    let skipped = 0;
    let found = false;
    for (const sh of source) {
      const r = parsePastTable(sh.grid, findYear(sh.name) ?? userYear);
      if (!r.layout) continue;
      found = true;
      needsYear ||= r.needsYear;
      skipped += r.skipped;
      for (const d of r.days) map.set(d.day, (map.get(d.day) ?? 0) + d.cents);
    }
    const days: PastDay[] = [...map.entries()].sort().map(([day, cents]) => ({ day, cents }));
    return { days, needsYear, skipped, found };
  }, [source, year]);

  const days = (result?.days ?? []).filter((d) => d.day < today);
  const future = (result?.days.length ?? 0) - days.length;
  const notes = [
    result && result.skipped > 0
      ? `${result.skipped} ćelija nije prepoznato kao iznos i preskočeno je.`
      : "",
    future > 0 ? `Budući dani se ne spremaju (${daysText(future)}).` : "",
  ].filter(Boolean);

  return (
    <View style={{ gap: space.m }}>
      <Body muted>
        Prepoznaje dva oblika: stupac s datumom i stupac s iznosom, ili bilježnicu u kojoj su redovi
        dani (1 do 31), a stupci mjeseci (7., 8., srpanj...). Ako je svaka godina na svom listu,
        nazovi listove po godini (npr. 2019).
      </Body>
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.csv,.txt,.tsv,.xls"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void pick(f);
          e.target.value = "";
        }}
      />
      <Button
        title={fileName ? `Datoteka: ${fileName}` : "Odaberi Excel ili CSV datoteku"}
        kind="glass"
        onPress={() => fileRef.current?.click()}
      />
      {!sheets ? (
        <View>
          <Label>Ili zalijepi stupce iz Excela</Label>
          <TextInput
            value={pasted}
            onChangeText={setPasted}
            multiline
            placeholder={"Datum\tIznos\n1.7.2019.\t1250"}
            placeholderTextColor={color.textMuted}
            style={s.paste}
            accessibilityLabel="Zalijepljena tablica"
          />
        </View>
      ) : (
        <Button
          title="Makni datoteku"
          kind="text"
          onPress={() => {
            setSheets(null);
            setFileName("");
          }}
        />
      )}

      {result && !result.found ? (
        <ErrorText>
          U tablici nisu pronađeni ni datumi ni dani s mjesecima. Pošalji mi primjer tablice pa ću
          dodati taj oblik.
        </ErrorText>
      ) : null}
      {result?.needsYear ? (
        <View style={{ width: 160 }}>
          <Field
            label="Za koju godinu?"
            value={year}
            onChangeText={setYear}
            keyboardType="number-pad"
            maxLength={4}
            hint="Tablica nema godinu."
          />
        </View>
      ) : null}

      {days.length > 0 ? (
        <ReviewTable
          key={`${fileName}|${year}|${pasted.length}`}
          days={days}
          notes={notes}
          businessId={businessId}
          category={category}
          stored={stored}
          source="import"
          onSaved={(msg) => {
            setSheets(null);
            setPasted("");
            setFileName("");
            onSaved(msg);
          }}
          onError={onError}
        />
      ) : null}
    </View>
  );
}

/** Pregled i ispravak prije spremanja: zbroj po mjesecu, dodir otvara dane za ispravak. */
function ReviewTable({
  days,
  notes,
  businessId,
  category,
  stored,
  source,
  suggestedCurrency,
  onSaved,
  onError,
}: {
  /** Iznosi u valuti tablice (centi ili lipe). */
  days: PastDay[];
  notes: string[];
  businessId: string;
  category: string;
  stored: Stored[];
  source: "import" | "photo";
  suggestedCurrency?: Currency;
  onSaved: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [currency, setCurrency] = useState<Currency>(
    suggestedCurrency ?? (days.every((d) => d.day < "2023-01-01") ? "hrk" : "eur"),
  );
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(days.map((d) => [d.day, toInput(d.cents / 100)])),
  );
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const rows = Object.entries(values)
    .map(([day, v]) => ({ day, amount: parseAmount(v) }))
    .sort((a, b) => a.day.localeCompare(b.day));
  const invalid = rows.filter((r) => values[r.day]?.trim() && r.amount == null);
  const eurDays = rows
    .filter((r) => r.amount != null && r.amount > 0)
    .map((r) => ({ day: r.day, cents: toEurCents(Math.round((r.amount ?? 0) * 100), currency) }));
  const months = sumByMonth(eurDays);
  const existing = new Set(stored.filter((r) => r.category === category).map((r) => r.day));
  const overwrite = eurDays.filter((d) => existing.has(d.day)).length;

  async function save() {
    onError(null);
    if (invalid.length > 0) {
      return onError(
        `Ispravi iznos za ${invalid.map((r) => r.day.split("-").reverse().join(".")).join(", ")}.`,
      );
    }
    setBusy(true);
    for (let i = 0; i < eurDays.length; i += 2000) {
      const { error } = await supabase.rpc("save_past_revenue", {
        p_business_id: businessId,
        p_days: eurDays.slice(i, i + 2000).map((d) => ({ day: d.day, amount_cents: d.cents })),
        p_category: category,
        p_source: source,
      });
      if (error) {
        setBusy(false);
        return onError(errorMessage(error));
      }
    }
    setBusy(false);
    onSaved(`Spremljeno: ${daysText(eurDays.length)}.`);
  }

  return (
    <View style={{ gap: space.m }}>
      <CurrencyPicker value={currency} onChange={setCurrency} />
      <SectionHeading>Pregled prije spremanja</SectionHeading>
      <Body muted>Dodirni mjesec za ispravak pojedinih dana. Obriši iznos da dan ne spremiš.</Body>
      <Card style={{ gap: 6 }}>
        {months.map((m) => (
          <View key={m.month}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: open === m.month }}
              onPress={() => setOpen(open === m.month ? null : m.month)}
              style={s.previewRow}
            >
              <Text style={s.previewMonth}>
                {open === m.month ? "▾ " : "▸ "}
                {monthLabel(m.month)}
              </Text>
              <Text style={s.previewDays}>{daysText(m.days)}</Text>
              <Text style={s.previewSum}>{formatEur(m.cents)}</Text>
            </Pressable>
            {open === m.month
              ? rows
                  .filter((r) => r.day.startsWith(m.month))
                  .map((r) => (
                    <View key={r.day} style={s.dayRow}>
                      <Text style={s.dayLabel}>{Number(r.day.slice(8))}.</Text>
                      <TextInput
                        value={values[r.day] ?? ""}
                        onChangeText={(t) => setValues((v) => ({ ...v, [r.day]: t }))}
                        keyboardType="decimal-pad"
                        accessibilityLabel={`Iznos za ${r.day}`}
                        style={[
                          s.dayInput,
                          values[r.day]?.trim() && r.amount == null ? s.bad : null,
                        ]}
                      />
                    </View>
                  ))
              : null}
          </View>
        ))}
        <View style={[s.previewRow, s.previewTotal]}>
          <Text style={s.previewMonth}>Ukupno</Text>
          <Text style={s.previewDays}>{daysText(eurDays.length)}</Text>
          <Text style={s.previewSum}>{formatEur(eurDays.reduce((a, d) => a + d.cents, 0))}</Text>
        </View>
      </Card>
      {notes.map((n) => (
        <Body key={n} muted>
          {n}
        </Body>
      ))}
      {overwrite > 0 ? (
        <Body muted>Već uneseno, bit će zamijenjeno: {daysText(overwrite)}.</Body>
      ) : null}
      <Button
        title={`Spremi: ${daysText(eurDays.length)}`}
        onPress={save}
        loading={busy}
        disabled={eurDays.length === 0}
        block
      />
    </View>
  );
}

const MAX_SIDE = 1600;

function canvasJpeg(canvas: HTMLCanvasElement): string {
  const url = canvas.toDataURL("image/jpeg", 0.85);
  return url.slice(url.indexOf(",") + 1);
}

/** Smanjuje fotografiju na najviše 1600 px po duljoj strani i vraća JPEG u base64. */
async function shrinkImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Slika se ne može obraditi.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvasJpeg(canvas);
}

interface PdfPage {
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }): {
    promise: Promise<void>;
  };
}
interface PdfDoc {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
}

const MAX_PDF_PAGES = 100;

/**
 * Otvara PDF pomoću pdf.js (dist/pdfjs/, učitava se tek sada). Svaka stranica se čita kao
 * slika, isto kao fotografija bilježnice.
 */
async function openPdf(file: File): Promise<PdfDoc> {
  // Uvoz s adrese, mimo paketa aplikacije.
  const load = new Function("u", "return import(u)") as (u: string) => Promise<{
    GlobalWorkerOptions: { workerSrc: string };
    getDocument(o: { data: Uint8Array }): { promise: Promise<PdfDoc> };
  }>;
  let lib: Awaited<ReturnType<typeof load>>;
  try {
    lib = await load(`${location.origin}/pdfjs/pdf.min.mjs`);
  } catch {
    throw new Error("PDF se ne može otvoriti bez interneta. Pokušaj ponovno kad imaš signal.");
  }
  lib.GlobalWorkerOptions.workerSrc = `${location.origin}/pdfjs/pdf.worker.min.mjs`;
  try {
    return await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  } catch {
    throw new Error("PDF se ne može otvoriti. Možda je zaključan lozinkom ili oštećen.");
  }
}

async function pdfPageJpeg(doc: PdfDoc, n: number): Promise<string> {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({
    scale: Math.min(4, MAX_SIDE / Math.max(base.width, base.height)),
  });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Stranica se ne može obraditi.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvasJpeg(canvas);
}

const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

interface ReadResult {
  entries: { year: number; month: number; day: number; amount: number }[];
  currency: "eur" | "hrk" | "unknown";
  note: string;
  truncated?: boolean;
}

/** Fotografije bilježnice: AI pročita svaku stranicu, korisnik pregleda i spremi. */
function PhotoImport({
  businessId,
  category,
  stored,
  thisYear,
  onSaved,
  onError,
}: {
  businessId: string;
  category: string;
  stored: Stored[];
  thisYear: number;
  onSaved: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [year, setYear] = useState("");
  const [pages, setPages] = useState<{ name: string; result: ReadResult }[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const today = zagrebToday();
  const userYear = Number(year) >= 1980 && Number(year) <= thisYear ? Number(year) : null;

  async function read(files: File[]) {
    onError(null);
    // Svaka slika je jedna stranica, a PDF se rastavi na stranice.
    const jobs: { name: string; data: () => Promise<string> }[] = [];
    try {
      for (const f of files) {
        if (isPdf(f)) {
          setProgress(`Otvaram ${f.name}…`);
          const doc = await openPdf(f);
          if (doc.numPages > MAX_PDF_PAGES) {
            throw new Error(`${f.name} ima ${doc.numPages} stranica, najviše je ${MAX_PDF_PAGES}.`);
          }
          for (let n = 1; n <= doc.numPages; n++) {
            jobs.push({
              name: doc.numPages > 1 ? `${f.name}, str. ${n}` : f.name,
              data: () => pdfPageJpeg(doc, n),
            });
          }
        } else {
          jobs.push({ name: f.name, data: () => shrinkImage(f) });
        }
      }
    } catch (e) {
      setProgress(null);
      onError(e instanceof Error ? e.message : "PDF se ne može otvoriti.");
      return;
    }
    const done: { name: string; result: ReadResult }[] = [];
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      if (!job) continue;
      setProgress(
        `Čitam ${jobs.length > 1 ? `${i + 1}. od ${jobs.length} stranica` : "stranicu"}…`,
      );
      try {
        const data = await job.data();
        const { data: res, error } = await supabase.functions.invoke<ReadResult>("read-notebook", {
          body: {
            business_id: businessId,
            media_type: "image/jpeg",
            data,
            year: userYear ?? undefined,
          },
        });
        if (error) {
          let msg = "Čitanje nije uspjelo.";
          try {
            const body = await (error as { context?: Response }).context?.json();
            if (body?.error) msg = body.error;
          } catch {}
          throw new Error(msg);
        }
        if (res) done.push({ name: job.name, result: res });
      } catch (e) {
        onError(`${job.name}: ${e instanceof Error ? e.message : "čitanje nije uspjelo"}`);
        break;
      }
    }
    setProgress(null);
    setPages((p) => [...p, ...done]);
    setRound((r) => r + 1);
  }

  const merged = useMemo(() => {
    const map = new Map<string, number>();
    let noYear = 0;
    let dup = 0;
    for (const p of pages) {
      for (const e of p.result.entries) {
        const y = e.year > 0 ? e.year : userYear;
        if (!y) {
          noYear++;
          continue;
        }
        const day = `${y}-${String(e.month).padStart(2, "0")}-${String(e.day).padStart(2, "0")}`;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)) || day >= today)
          continue;
        if (map.has(day)) dup++;
        map.set(day, (map.get(day) ?? 0) + Math.round(e.amount * 100));
      }
    }
    const days: PastDay[] = [...map.entries()].sort().map(([day, cents]) => ({ day, cents }));
    return { days, noYear, dup };
  }, [pages, userYear, today]);

  const currencies = new Set(pages.map((p) => p.result.currency).filter((c) => c !== "unknown"));
  const suggested: Currency | undefined =
    currencies.size === 1 ? ([...currencies][0] as Currency) : undefined;
  const notes = [
    ...pages.filter((p) => p.result.note).map((p) => `${p.name}: ${p.result.note}`),
    ...pages
      .filter((p) => p.result.truncated)
      .map((p) => `${p.name}: stranica je preduga, provjeri zadnje dane.`),
    merged.dup > 0 ? `Na više stranica, iznosi zbrojeni: ${daysText(merged.dup)}.` : "",
  ].filter(Boolean);

  return (
    <View style={{ gap: space.m }}>
      <Body muted>
        Slikaj ili odaberi stranice bilježnice ili ispisane tablice, može ih više odjednom, ili
        odaberi PDF (do 100 stranica). Oblik zapisa nije bitan. Prije spremanja vidiš što je
        pročitano i možeš ispraviti.
      </Body>
      <View style={{ width: 200 }}>
        <Field
          label="Godina (ako nije na stranici)"
          value={year}
          onChangeText={setYear}
          keyboardType="number-pad"
          maxLength={4}
        />
      </View>
      <input
        ref={fileRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        multiple
        style={{ display: "none" }}
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (list.length) void read(list);
        }}
      />
      <Button
        title={pages.length ? "Dodaj još stranica" : "Slikaj ili odaberi stranice ili PDF"}
        kind="glass"
        loading={progress != null}
        onPress={() => fileRef.current?.click()}
      />
      {progress ? <Body muted>{progress} Jedna stranica traje do pola minute.</Body> : null}
      {pages.length > 0 ? (
        <Body muted>
          Pročitano stranica: {pages.length}.{" "}
          <Text style={s.link} onPress={() => setPages([])}>
            Kreni ispočetka
          </Text>
        </Body>
      ) : null}
      {merged.noYear > 0 ? (
        <ErrorText>Na stranicama nema godine. Upiši godinu gore pa se dani prikazuju.</ErrorText>
      ) : null}
      {merged.days.length > 0 ? (
        <ReviewTable
          key={`${round}|${userYear}`}
          days={merged.days}
          notes={notes}
          businessId={businessId}
          category={category}
          stored={stored}
          source="photo"
          suggestedCurrency={suggested}
          onSaved={(msg) => {
            setPages([]);
            onSaved(msg);
          }}
          onError={onError}
        />
      ) : null}
    </View>
  );
}

/** Što je već uneseno, po godini i kategoriji, s mogućnošću brisanja cijele godine. */
function StoredYears({
  businessId,
  stored,
  onChanged,
  onError,
}: {
  businessId: string;
  stored: Stored[];
  onChanged: () => void;
  onError: (msg: string | null) => void;
}) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const rows = useMemo(() => {
    const map = new Map<string, { year: number; category: string; days: number; cents: number }>();
    for (const r of stored) {
      const year = Number(r.day.slice(0, 4));
      const k = `${year}|${r.category}`;
      const e = map.get(k) ?? { year, category: r.category, days: 0, cents: 0 };
      e.days++;
      e.cents += r.amount_cents;
      map.set(k, e);
    }
    return [...map.values()].sort(
      (a, b) => b.year - a.year || a.category.localeCompare(b.category),
    );
  }, [stored]);

  if (rows.length === 0) return null;

  async function remove(year: number, category: string) {
    const { error } = await supabase.rpc("delete_past_year", {
      p_business_id: businessId,
      p_year: year,
      p_category: category,
    });
    setConfirm(null);
    if (error) return onError(errorMessage(error));
    onChanged();
  }

  return (
    <View style={{ gap: space.s }}>
      <SectionHeading>Uneseno</SectionHeading>
      {rows.map((r) => {
        const k = `${r.year}|${r.category}`;
        return (
          <Card key={k} style={s.storedRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.storedYear}>
                {r.year}.{r.category ? ` · ${r.category}` : ""}
              </Text>
              <Text style={s.storedSub}>
                {daysText(r.days)} · {formatEur(r.cents)}
              </Text>
            </View>
            {confirm === k ? (
              <Row>
                <Button title="Odustani" kind="text" onPress={() => setConfirm(null)} />
                <Button
                  title="Obriši"
                  kind="glass"
                  onPress={() => void remove(r.year, r.category)}
                />
              </Row>
            ) : (
              <Button title="Obriši godinu" kind="text" onPress={() => setConfirm(k)} />
            )}
          </Card>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  cardTitle: { fontFamily: fonts.heading, fontSize: 18, color: color.text, marginBottom: space.s },
  dayRow: { flexDirection: "row", alignItems: "center", gap: space.m, minHeight: 44 },
  dayLabel: { width: 64, fontFamily: fonts.body, fontSize: 15, color: color.text },
  weekend: { color: color.textMuted },
  dayInput: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: color.seaLight,
    backgroundColor: color.surface,
    paddingHorizontal: 12,
    fontFamily: fonts.body,
    fontSize: 16,
    color: color.text,
    textAlign: "right",
  },
  total: { fontFamily: fonts.bodyStrong, fontSize: 15, color: color.text, marginTop: space.s },
  paste: {
    minHeight: 120,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: color.seaLight,
    backgroundColor: color.surface,
    padding: 12,
    fontFamily: fonts.body,
    fontSize: 15,
    color: color.text,
    textAlignVertical: "top",
  },
  bad: { borderColor: "#B4533A" },
  link: { color: color.link, fontFamily: fonts.bodyStrong },
  previewRow: { flexDirection: "row", alignItems: "center", gap: space.m },
  previewTotal: { borderTopWidth: 1, borderTopColor: color.border, paddingTop: 6, marginTop: 2 },
  previewMonth: { flex: 1, fontFamily: fonts.bodyStrong, fontSize: 15, color: color.text },
  previewDays: { fontFamily: fonts.body, fontSize: 14, color: color.textMuted },
  previewSum: {
    width: 110,
    textAlign: "right",
    fontFamily: fonts.bodyStrong,
    fontSize: 15,
    color: color.text,
  },
  storedRow: { flexDirection: "row", alignItems: "center", gap: space.m },
  storedYear: { fontFamily: fonts.bodyStrong, fontSize: 16, color: color.text },
  storedSub: { fontFamily: fonts.body, fontSize: 14, color: color.textMuted },
});
