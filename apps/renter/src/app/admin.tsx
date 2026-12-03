import type { BusinessPlan } from "@obala/db";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  Body,
  Button,
  Card,
  color,
  ErrorText,
  Field,
  fonts,
  Row,
  Screen,
  SectionHeading,
  space,
  Title,
} from "@/components/ui";
import { useBusiness } from "@/lib/business";
import { CATEGORIES } from "@/lib/categories";
import { PLANS } from "@/lib/plans";
import { errorMessage, supabase } from "@/lib/supabase";

interface AdminBusiness {
  id: string;
  name: string;
  place: string | null;
  category: string;
  plan: BusinessPlan;
  is_published: boolean;
  approved_at: string | null;
  subscription_until: string | null;
  created_at: string;
  owner_id: string;
}

interface Company {
  company_name: string | null;
  company_oib: string | null;
  company_address: string | null;
}

/** Podaci o obrtu vlasnika, za provjeru u registru i za račun. */
function CompanyLine({ c }: { c: Company | undefined }) {
  if (!c?.company_oib) return <Body muted>Podaci o obrtu nisu upisani.</Body>;
  return (
    <Text style={s.company} selectable>
      {c.company_name} · OIB {c.company_oib} · {c.company_address}
    </Text>
  );
}

const categoryLabel = (key: string) => CATEGORIES.find((c) => c.key === key)?.label ?? key;
const planLabel = (key: string) => PLANS.find((p) => p.key === key)?.label ?? key;

/** 2027-12-31 → 31. 12. 2027. */
function showDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)}. ${Number(m)}. ${y}.`;
}

/** "31.12.2027" ili "31. 12. 2027." → 2027-12-31; prazno → null; krivo → undefined. */
function parseDate(text: string): string | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const m = t.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\.?$/);
  if (!m) return undefined;
  const [, d = "", mo = "", y = ""] = m;
  const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return Number.isNaN(Date.parse(iso)) ? undefined : iso;
}

/** Administracija Lita: odobravanje objekata za kartu i upis plaćenih sezona. */
export default function Admin() {
  const router = useRouter();
  const { memberships } = useBusiness();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [list, setList] = useState<AdminBusiness[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paid, setPaid] = useState<Record<string, string>>({});
  const [companies, setCompanies] = useState<Record<string, Company>>({});

  const load = useCallback(async () => {
    const { data: isAdmin } = await supabase.rpc("is_platform_admin");
    setAllowed(!!isAdmin);
    if (!isAdmin) return;
    const { data, error: e } = await supabase
      .from("businesses")
      .select(
        "id, name, place, category, plan, is_published, approved_at, subscription_until, created_at, owner_id",
      )
      .eq("is_demo", false)
      .order("created_at", { ascending: false });
    if (e) setError(errorMessage(e));
    if (!data) return;
    setList(data as AdminBusiness[]);
    const owners = [...new Set(data.map((b) => b.owner_id))];
    if (owners.length === 0) return;
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, company_name, company_oib, company_address")
      .in("id", owners);
    setCompanies(Object.fromEntries((profiles ?? []).map((p) => [p.id, p])));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const pending = list.filter((b) => b.is_published && !b.approved_at);
  const others = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list
      .filter((b) => !(b.is_published && !b.approved_at))
      .filter(
        (b) => !q || b.name.toLowerCase().includes(q) || (b.place ?? "").toLowerCase().includes(q),
      );
  }, [list, query]);

  async function run(key: string, fn: () => PromiseLike<{ error: unknown }>) {
    setBusy(key);
    setError(null);
    const { error: e } = await fn();
    setBusy(null);
    if (e) setError(errorMessage(e));
    await load();
  }

  function savePaid(b: AdminBusiness) {
    const iso = parseDate(paid[b.id] ?? "");
    if (iso === undefined) {
      setError("Datum upiši ovako: 31.12.2027");
      return;
    }
    void run(`paid-${b.id}`, () =>
      supabase.rpc("set_subscription", { p_business_id: b.id, p_until: iso as string }),
    );
  }

  function back() {
    if (memberships.length > 0) router.replace("/postavke");
    else router.replace("/carobnjak");
  }

  if (allowed === false) {
    return (
      <Screen>
        <Title>Administracija</Title>
        <Body>Ovaj račun nije administrator.</Body>
        <Button title="Natrag" kind="glass" onPress={back} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Row>
        <Button title="Natrag" kind="text" onPress={back} />
      </Row>
      <Title>Administracija</Title>
      <ErrorText>{error}</ErrorText>

      <View style={s.block}>
        <SectionHeading>Čeka odobrenje ({pending.length})</SectionHeading>
        {pending.length === 0 ? <Body muted>Nema novih zahtjeva za kartu.</Body> : null}
        {pending.map((b) => (
          <Card key={b.id} style={s.card}>
            <Text style={s.name}>{b.name}</Text>
            <Body muted>
              {[b.place, categoryLabel(b.category), planLabel(b.plan)].filter(Boolean).join(" · ")}
            </Body>
            <Body muted>Prijavljen {showDate(b.created_at)}</Body>
            <CompanyLine c={companies[b.owner_id]} />
            <Row gap={space.s}>
              <Button
                title="Odobri"
                loading={busy === `ok-${b.id}`}
                onPress={() =>
                  void run(`ok-${b.id}`, () =>
                    supabase.rpc("approve_business", { p_business_id: b.id }),
                  )
                }
              />
              <Button
                title="Odbij"
                kind="glass"
                loading={busy === `no-${b.id}`}
                onPress={() =>
                  void run(`no-${b.id}`, () =>
                    supabase.rpc("reject_business", { p_business_id: b.id }),
                  )
                }
              />
            </Row>
          </Card>
        ))}
        <Body muted>
          Prije odobrenja provjeri obrt na pretrazivac-obrta.gov.hr ili tvrtku na
          sudreg.pravosudje.hr.
        </Body>
        <Body muted>
          Odbijeni objekt nestaje s popisa zahtjeva. Vlasnik može ispraviti podatke i ponovno
          poslati zahtjev u Postavkama.
        </Body>
      </View>

      <View style={s.block}>
        <SectionHeading>Svi objekti ({list.length - pending.length})</SectionHeading>
        <Field
          label="Traži"
          value={query}
          onChangeText={setQuery}
          placeholder="naziv ili mjesto"
          autoCapitalize="none"
        />
        {others.map((b) => (
          <Card key={b.id} style={s.card}>
            <Text style={s.name}>{b.name}</Text>
            <Body muted>
              {[b.place, planLabel(b.plan), b.approved_at ? "na karti" : "nije na karti"]
                .filter(Boolean)
                .join(" · ")}
            </Body>
            <CompanyLine c={companies[b.owner_id]} />
            {b.plan !== "map" ? (
              <>
                <Body muted>
                  {b.subscription_until
                    ? `Plaćeno do ${showDate(b.subscription_until)}`
                    : "Plaćanje nije upisano"}
                </Body>
                <Row gap={space.s}>
                  <View style={{ flex: 1, minWidth: 160 }}>
                    <Field
                      label="Plaćeno do"
                      value={paid[b.id] ?? ""}
                      onChangeText={(t) => setPaid((p) => ({ ...p, [b.id]: t }))}
                      placeholder="31.12.2027"
                      keyboardType="numbers-and-punctuation"
                    />
                  </View>
                  <Button
                    title="Spremi"
                    kind="glass"
                    loading={busy === `paid-${b.id}`}
                    onPress={() => savePaid(b)}
                  />
                </Row>
              </>
            ) : null}
          </Card>
        ))}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  block: { gap: space.m },
  card: { gap: 6 },
  name: { fontFamily: fonts.bodyStrong, fontSize: 16, color: color.text },
  company: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: color.text },
});
