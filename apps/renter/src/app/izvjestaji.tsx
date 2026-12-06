import { daysText, formatEur, MONTH_NAMES } from "@obala/core";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import {
  Banner,
  Body,
  Button,
  Card,
  Chip,
  color,
  ErrorText,
  fonts,
  Row,
  Screen,
  SectionHeading,
  space,
  Title,
} from "@/components/ui";
import { useBusiness } from "@/lib/business";
import { type DayRow, exportPdf, exportXlsx, type MonthRow } from "@/lib/reportExport";
import { errorMessage, isNetworkError, supabase } from "@/lib/supabase";

const SHORT = ["sij", "velj", "ožu", "tra", "svi", "lip", "srp", "kol", "ruj", "lis", "stu", "pro"];

/** "+12 %" ili "−5 %" u odnosu na prethodnu godinu. */
function change(now: number, before: number | undefined): string | null {
  if (!before) return null;
  const p = Math.round(((now - before) / before) * 100);
  return `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)} %`;
}

/**
 * Izvještaji: prihod po godinama, usporedba istog mjeseca kroz godine i dan po dan.
 * Uključuje promet zabilježen u aplikaciji i prošle sezone unesene ručno, iz tablice ili sa slike.
 */
export default function Izvjestaji() {
  const router = useRouter();
  const { active, canManage } = useBusiness();
  const businessId = active?.business.id ?? null;
  const [rows, setRows] = useState<MonthRow[] | null>(null);
  const [month, setMonth] = useState<number | null>(null);
  const [days, setDays] = useState<DayRow[]>([]);
  const [compare, setCompare] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    if (!businessId) return;
    const { data, error: e } = await supabase.rpc("revenue_by_month", {
      p_business_id: businessId,
    });
    if (e) {
      setOffline(isNetworkError(e));
      if (!isNetworkError(e)) setError(errorMessage(e));
      return;
    }
    setOffline(false);
    setRows(
      (data ?? []).map((r) => ({
        ...r,
        recorded_cents: Number(r.recorded_cents),
        past_cents: Number(r.past_cents),
      })),
    );
  }, [businessId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Ukupno po godini za odabrani mjesec (ili cijelu godinu).
  const years = useMemo(() => {
    const map = new Map<number, { total: number; recorded: number; past: number; days: number }>();
    for (const r of rows ?? []) {
      if (month != null && r.month !== month) continue;
      const e = map.get(r.year) ?? { total: 0, recorded: 0, past: 0, days: 0 };
      e.recorded += r.recorded_cents;
      e.past += r.past_cents;
      e.total += r.recorded_cents + r.past_cents;
      e.days += r.days;
      map.set(r.year, e);
    }
    return [...map.entries()].sort((a, b) => b[0] - a[0]).map(([year, v]) => ({ year, ...v }));
  }, [rows, month]);
  const max = Math.max(1, ...years.map((y) => y.total));
  const months = useMemo(
    () => [...new Set((rows ?? []).map((r) => r.month))].sort((a, b) => a - b),
    [rows],
  );

  // Dan po dan za odabrani mjesec: zadnje dvije godine s podacima, može se mijenjati.
  // biome-ignore lint/correctness/useExhaustiveDependencies: godine za usporedbu biraju se kad se promijeni mjesec
  useEffect(() => {
    if (month == null || !businessId) return;
    setCompare(years.slice(0, 2).map((y) => y.year));
    void supabase
      .rpc("revenue_by_day", { p_business_id: businessId, p_month: month })
      .then(({ data, error: e }) => {
        if (e) setError(errorMessage(e));
        else
          setDays(
            (data ?? []).map((d) => ({
              ...d,
              recorded_cents: Number(d.recorded_cents),
              past_cents: Number(d.past_cents),
            })),
          );
      });
  }, [month, businessId]);

  const byDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of days) map.set(d.day, d.recorded_cents + d.past_cents);
    return map;
  }, [days]);

  if (!canManage) {
    return (
      <Screen>
        <Button title="‹ Natrag" kind="text" onPress={() => router.back()} />
        <Title>Izvještaji</Title>
        <Body muted>Izvještaje vide vlasnik i voditelj.</Body>
      </Screen>
    );
  }

  const shown = [...compare].sort((a, b) => a - b);

  function runExport(kind: "xlsx" | "pdf") {
    if (!rows || !active) return;
    const input = {
      businessName: active.business.name,
      rows,
      month,
      days: month != null ? days : [],
    };
    try {
      if (kind === "xlsx") exportXlsx(input);
      else exportPdf(input);
    } catch (e) {
      setError(`Izvoz nije uspio. ${errorMessage(e)}`);
    }
  }

  return (
    <Screen>
      <Button title="‹ Natrag" kind="text" onPress={() => router.back()} />
      <Title>Izvještaji</Title>
      <Body muted>Prihod po godinama, zajedno s prošlim sezonama koje si unijela.</Body>
      {offline ? <Banner>Bez veze. Izvještaji se učitavaju kad se veza vrati.</Banner> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}

      <Button
        title="Unesi prošle sezone"
        kind="glass"
        onPress={() => router.push("/prosle-sezone")}
      />

      {rows && rows.length > 0 ? (
        <View style={{ gap: space.xs }}>
          <Row gap={space.s}>
            <Button title="Izvezi u Excel" kind="glass" onPress={() => runExport("xlsx")} />
            <Button title="Izvezi u PDF" kind="glass" onPress={() => runExport("pdf")} />
          </Row>
          <Body muted>
            {month == null
              ? "Izvoz sadrži godine i mjesece. Odaberi mjesec za i tablicu dan po dan."
              : `Izvoz sadrži godine, mjesece i ${MONTH_NAMES[month - 1]?.toLowerCase()} dan po dan.`}
          </Body>
        </View>
      ) : null}

      {rows && rows.length === 0 ? (
        <Body muted>
          Još nema prometa. Bilježi prodaju na ekranu Danas ili unesi prošle godine (ručno,
          učitavanjem slike, PDF-a ili Excel tablice).
        </Body>
      ) : null}

      {months.length > 0 ? (
        <View>
          <SectionHeading>Razdoblje</SectionHeading>
          <Row>
            <Chip label="Cijela godina" selected={month == null} onPress={() => setMonth(null)} />
            {months.map((m) => (
              <Chip
                key={m}
                label={SHORT[m - 1] ?? String(m)}
                selected={month === m}
                onPress={() => setMonth(m)}
              />
            ))}
          </Row>
        </View>
      ) : null}

      {years.length > 0 ? (
        <View style={{ gap: space.s }}>
          <SectionHeading>
            {month == null
              ? "Po godinama"
              : `${(MONTH_NAMES[month - 1] ?? "").replace(/^./, (c) => c.toUpperCase())} kroz godine`}
          </SectionHeading>
          {years.map((y, i) => {
            const prev = years[i + 1];
            const diff = change(y.total, prev?.year === y.year - 1 ? prev.total : undefined);
            return (
              <Card key={y.year} style={s.yearCard}>
                <View style={s.yearHead}>
                  <Text style={s.year}>{y.year}.</Text>
                  <Text style={s.amount}>{formatEur(y.total)}</Text>
                </View>
                <View style={s.track}>
                  <View style={[s.bar, { width: `${Math.max(2, (y.total / max) * 100)}%` }]} />
                </View>
                <Text style={s.sub}>
                  {daysText(y.days)}
                  {diff ? ` · ${diff} u odnosu na ${y.year - 1}.` : ""}
                  {y.past > 0 && y.recorded > 0
                    ? " · dio uneseno ručno"
                    : y.past > 0
                      ? " · uneseno"
                      : ""}
                </Text>
              </Card>
            );
          })}
        </View>
      ) : null}

      {month != null && years.length > 0 ? (
        <View style={{ gap: space.s }}>
          <SectionHeading>Dan po dan</SectionHeading>
          <Row>
            {years.map((y) => (
              <Chip
                key={y.year}
                label={String(y.year)}
                selected={compare.includes(y.year)}
                onPress={() =>
                  setCompare((c) =>
                    c.includes(y.year)
                      ? c.filter((x) => x !== y.year)
                      : [...c, y.year].sort((a, b) => b - a).slice(0, 3),
                  )
                }
              />
            ))}
          </Row>
          <Body muted>Usporedi do tri godine.</Body>
          {shown.length > 0 ? (
            <ScrollView horizontal>
              <Card style={s.table}>
                <View style={s.tr}>
                  <Text style={[s.th, s.dayCol]}>Dan</Text>
                  {shown.map((y) => (
                    <Text key={y} style={[s.th, s.numCol]}>
                      {y}.
                    </Text>
                  ))}
                </View>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
                  const vals = shown.map((y) => {
                    const key = `${y}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                    return byDay.get(key);
                  });
                  if (vals.every((v) => v == null)) return null;
                  return (
                    <View key={d} style={s.tr}>
                      <Text style={[s.td, s.dayCol]}>{d}.</Text>
                      {vals.map((v, j) => (
                        <Text key={shown[j]} style={[s.td, s.numCol]}>
                          {v == null ? "–" : formatEur(v)}
                        </Text>
                      ))}
                    </View>
                  );
                })}
                <View style={[s.tr, s.totalRow]}>
                  <Text style={[s.th, s.dayCol]}>Ukupno</Text>
                  {shown.map((y) => (
                    <Text key={y} style={[s.th, s.numCol]}>
                      {formatEur(years.find((x) => x.year === y)?.total ?? 0)}
                    </Text>
                  ))}
                </View>
              </Card>
            </ScrollView>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  yearCard: { gap: 6 },
  yearHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  year: { fontFamily: fonts.heading, fontSize: 18, color: color.text },
  amount: { fontFamily: fonts.bodyStrong, fontSize: 18, color: color.text },
  track: { height: 10, borderRadius: 5, backgroundColor: color.surfaceSea, overflow: "hidden" },
  bar: { height: 10, borderRadius: 5, backgroundColor: color.buttonText },
  sub: { fontFamily: fonts.body, fontSize: 14, color: color.textMuted },
  table: { paddingVertical: space.s },
  tr: { flexDirection: "row", alignItems: "center", minHeight: 32 },
  totalRow: { borderTopWidth: 1, borderTopColor: color.border, marginTop: 4, paddingTop: 4 },
  th: { fontFamily: fonts.bodyStrong, fontSize: 14, color: color.text },
  td: { fontFamily: fonts.body, fontSize: 14, color: color.text },
  dayCol: { width: 56 },
  numCol: { width: 104, textAlign: "right" },
});
