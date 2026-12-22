import type { BusinessPlan } from "@obala/db";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { BusinessPreview } from "@/components/BusinessPreview";
import { QrCodesAdmin } from "@/components/QrCodesAdmin";
import {
  Body,
  Button,
  Card,
  color,
  ErrorText,
  Field,
  fonts,
  Label,
  Row,
  Screen,
  SectionHeading,
  Sheet,
  space,
  Title,
} from "@/components/ui";
import { useAdmin } from "@/lib/admin";
import { useBusiness } from "@/lib/business";
import { categoryLabel } from "@/lib/categories";
import { PLANS } from "@/lib/plans";
import { errorMessage, supabase } from "@/lib/supabase";
import { requestTranslation } from "@/lib/translate";

interface AdminBusiness {
  id: string;
  slug: string;
  name: string;
  place: string | null;
  category: string;
  plan: BusinessPlan;
  is_published: boolean;
  approved_at: string | null;
  subscription_until: string | null;
  created_at: string;
  owner_id: string;
  phone: string | null;
}

interface Company {
  company_name: string | null;
  company_oib: string | null;
  company_address: string | null;
}

/** Podaci o obrtu vlasnika, za provjeru u registru i za račun. */
function CompanyLine({ c }: { c: Company | undefined }) {
  const parts = [c?.company_name, c?.company_oib && `OIB ${c.company_oib}`, c?.company_address];
  if (!parts.some(Boolean)) return <Body muted>Podaci o obrtu nisu upisani.</Body>;
  return (
    <Text style={s.company} selectable>
      {parts.filter(Boolean).join(" · ")}
    </Text>
  );
}

/** Što od podataka o obrtu nedostaje (prazno = sve je upisano). */
function missingCompany(c: Company | undefined): string[] {
  const missing: string[] = [];
  if (!c?.company_name) missing.push("naziv");
  if (!c?.company_oib) missing.push("OIB");
  if (!c?.company_address) missing.push("adresa");
  return missing;
}

/** Obrt, što od podataka nedostaje i kako se javiti vlasniku; za objekt koji čeka odluku. */
function OwnerInfo({
  c,
  email,
  phone,
}: {
  c: Company | undefined;
  email: string | undefined;
  phone: string | null;
}) {
  const missing = missingCompany(c);
  const contact = [email, phone].filter(Boolean).join(" · ");
  return (
    <>
      <CompanyLine c={c} />
      {missing.length > 0 ? (
        <Text style={s.note}>{`Nedostaje: ${missing.join(", ")}. Javi se vlasniku.`}</Text>
      ) : null}
      {contact ? (
        <Text style={s.company} selectable>
          {contact}
        </Text>
      ) : null}
    </>
  );
}

const planLabel = (key: string) => PLANS.find((p) => p.key === key)?.label ?? key;

interface ChangeRow {
  business_id: string;
  changes: Record<string, unknown>;
  requested_at: string;
  business: Record<string, unknown> & { name: string; lat: number | null; lng: number | null };
}

const FIELD_LABELS: Record<string, string> = {
  name: "Naziv",
  category: "Vrsta",
  description: "Opis",
  phone: "Telefon",
  website: "Web",
  address: "Adresa",
  place: "Mjesto",
  location: "Lokacija",
  opening_hours: "Radno vrijeme",
  plan: "Paket",
  past_import: "Unos prošlih godina",
};

/** Udaljenost u metrima između dvije točke (dovoljno točno za pomak pribadače). */
function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * r * Math.asin(Math.sqrt(x)));
}

function showValue(field: string, v: unknown): string {
  if (v == null || v === "") return "(prazno)";
  if (field === "category") return categoryLabel(String(v));
  if (field === "plan") return planLabel(String(v));
  if (field === "past_import") return v ? "uključen" : "isključen";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** Jedan redak promjene: staro → novo. */
function changeLine(field: string, next: unknown, b: ChangeRow["business"]): string {
  const label = FIELD_LABELS[field] ?? field;
  if (field === "location") {
    const n = next as { lat: number; lng: number };
    if (b.lat == null || b.lng == null)
      return `${label}: nova (${n.lat.toFixed(5)}, ${n.lng.toFixed(5)})`;
    return `${label}: pomaknuta za ${metersBetween({ lat: b.lat, lng: b.lng }, n)} m (${n.lat.toFixed(5)}, ${n.lng.toFixed(5)})`;
  }
  return `${label}: ${showValue(field, b[field])} → ${showValue(field, next)}`;
}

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
/** Samostalni ekran, za administratora bez vlastitog objekta. */
export default function Admin() {
  return <AdminView />;
}

/** Administracija; u donjem izborniku (inTab) bez gumba Natrag. */
export function AdminView({ inTab = false }: { inTab?: boolean }) {
  const router = useRouter();
  const { memberships } = useBusiness();
  const { refresh: refreshCount } = useAdmin();
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [list, setList] = useState<AdminBusiness[]>([]);
  const [query, setQuery] = useState("");
  // Objekt otvoren za pregled prije odluke.
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paid, setPaid] = useState<Record<string, string>>({});
  const [companies, setCompanies] = useState<Record<string, Company>>({});
  const [changes, setChanges] = useState<ChangeRow[]>([]);
  const [profileChanges, setProfileChanges] = useState<
    { user_id: string; changes: Record<string, string>; requested_at: string }[]
  >([]);

  const load = useCallback(async () => {
    const { data: isAdmin } = await supabase.rpc("is_platform_admin");
    setAllowed(!!isAdmin);
    if (!isAdmin) return;
    const { data, error: e } = await supabase
      .from("businesses")
      .select(
        "id, slug, name, place, category, plan, is_published, approved_at, subscription_until, created_at, owner_id, phone",
      )
      .eq("is_demo", false)
      // Samo poslani na pregled ili već odobreni: objekti u izradi i odbijeni se ne vide.
      .or("is_published.eq.true,approved_at.not.is.null")
      .order("created_at", { ascending: false });
    if (e) setError(errorMessage(e));
    const { data: ch } = await supabase
      .from("business_changes")
      .select(
        "business_id, changes, requested_at, business:businesses(name, category, plan, description, phone, website, address, place, opening_hours, past_import, lat, lng)",
      )
      .order("requested_at");
    setChanges((ch ?? []) as unknown as ChangeRow[]);
    const { data: pc } = await supabase
      .from("profile_changes")
      .select("user_id, changes, requested_at")
      .order("requested_at");
    setProfileChanges((pc ?? []) as typeof profileChanges);
    if (!data) return;
    setList(data as AdminBusiness[]);
    const owners = [
      ...new Set([...data.map((b) => b.owner_id), ...(pc ?? []).map((x) => x.user_id)]),
    ];
    if (owners.length === 0) return;
    const [{ data: profiles }, { data: mails }] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, company_name, company_oib, company_address")
        .in("id", owners),
      supabase.rpc("admin_owner_emails", { p_owner_ids: owners }),
    ]);
    setCompanies(Object.fromEntries((profiles ?? []).map((p) => [p.id, p])));
    setEmails(Object.fromEntries((mails ?? []).map((m) => [m.id, m.email])));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // U kartici se popis osvježi svaki put kad se otvori.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Red čekanja: samo objekti koje je vlasnik poslao na pregled ("Pošalji na pregled").
  const pending = list.filter((b) => b.is_published && !b.approved_at);
  const preview = pending.find((b) => b.id === previewId) ?? null;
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
    await refreshCount();
  }

  async function approve(b: AdminBusiness) {
    await run(`ok-${b.id}`, () => {
      requestTranslation(b.id);
      return supabase.rpc("approve_business", { p_business_id: b.id });
    });
    setPreviewId(null);
  }

  async function reject(b: AdminBusiness) {
    await run(`no-${b.id}`, () => supabase.rpc("reject_business", { p_business_id: b.id }));
    setPreviewId(null);
  }

  /** Odluka o objektu, ista na kartici i na dnu pregleda. */
  function decision(b: AdminBusiness) {
    return (
      <Row gap={space.s}>
        <Button title="Odobri" loading={busy === `ok-${b.id}`} onPress={() => void approve(b)} />
        <Button
          title="Odbij"
          kind="glass"
          loading={busy === `no-${b.id}`}
          onPress={() => void reject(b)}
        />
      </Row>
    );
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
      {!inTab ? (
        <Row>
          <Button title="Natrag" kind="text" onPress={back} />
        </Row>
      ) : null}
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
            <OwnerInfo c={companies[b.owner_id]} email={emails[b.owner_id]} phone={b.phone} />
            <Button title="Pregledaj" kind="glass" block onPress={() => setPreviewId(b.id)} />
            {decision(b)}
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
        <SectionHeading>
          Promjene za pregled ({changes.length + profileChanges.length})
        </SectionHeading>
        {changes.length + profileChanges.length === 0 ? (
          <Body muted>Nema promjena koje čekaju.</Body>
        ) : null}
        {changes.map((c) => (
          <Card key={c.business_id} style={s.card}>
            <Text style={s.name}>{c.business.name}</Text>
            <Body muted>Poslano {showDate(c.requested_at)}</Body>
            {Object.entries(c.changes).map(([field, next]) => (
              <Text key={field} style={s.company}>
                {changeLine(field, next, c.business)}
              </Text>
            ))}
            <Row gap={space.s}>
              <Button
                title="Potvrdi"
                loading={busy === `cok-${c.business_id}`}
                onPress={() =>
                  void run(`cok-${c.business_id}`, async () => {
                    const r = await supabase.rpc("approve_business_changes", {
                      p_business_id: c.business_id,
                    });
                    requestTranslation(c.business_id);
                    return r;
                  })
                }
              />
              <Button
                title="Odbij"
                kind="glass"
                loading={busy === `cno-${c.business_id}`}
                onPress={() =>
                  void run(`cno-${c.business_id}`, () =>
                    supabase.rpc("reject_business_changes", { p_business_id: c.business_id }),
                  )
                }
              />
            </Row>
          </Card>
        ))}
        {profileChanges.map((c) => (
          <Card key={c.user_id} style={s.card}>
            <Text style={s.name}>Podaci o obrtu</Text>
            <Body muted>Poslano {showDate(c.requested_at)}. Sada:</Body>
            <CompanyLine c={companies[c.user_id]} />
            <Body muted>Novo:</Body>
            <Text style={s.company} selectable>
              {[
                c.changes.company_name,
                c.changes.company_oib && `OIB ${c.changes.company_oib}`,
                c.changes.company_address,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <Row gap={space.s}>
              <Button
                title="Potvrdi"
                loading={busy === `pok-${c.user_id}`}
                onPress={() =>
                  void run(`pok-${c.user_id}`, () =>
                    supabase.rpc("approve_profile_changes", { p_user_id: c.user_id }),
                  )
                }
              />
              <Button
                title="Odbij"
                kind="glass"
                loading={busy === `pno-${c.user_id}`}
                onPress={() =>
                  void run(`pno-${c.user_id}`, () =>
                    supabase.rpc("reject_profile_changes", { p_user_id: c.user_id }),
                  )
                }
              />
            </Row>
          </Card>
        ))}
        <Body muted>Do potvrde turisti na karti vide stare podatke.</Body>
      </View>

      <QrCodesAdmin />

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
              {[b.place, planLabel(b.plan), b.is_published ? "na karti" : "odobren, nije na karti"]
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

      <Sheet visible={!!preview} onClose={() => setPreviewId(null)}>
        {preview ? (
          <View style={s.preview}>
            <BusinessPreview slug={preview.slug} />
            <View>
              <Label>Obrt ili tvrtka</Label>
              <OwnerInfo
                c={companies[preview.owner_id]}
                email={emails[preview.owner_id]}
                phone={preview.phone}
              />
            </View>
            {decision(preview)}
            <Button title="Zatvori" kind="text" onPress={() => setPreviewId(null)} />
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const s = StyleSheet.create({
  block: { gap: space.m },
  card: { gap: 6 },
  preview: { gap: space.l },
  name: { fontFamily: fonts.bodyStrong, fontSize: 16, color: color.text },
  company: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: color.text },
  note: { fontFamily: fonts.bodyStrong, fontSize: 14, lineHeight: 20, color: color.text },
});
