import type { Business, BusinessCategory, BusinessPlan, MemberRole } from "@obala/db";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  BookingRulesEditor,
  draftFromRules,
  type RulesDraft,
  rulesFromDraft,
} from "@/components/BookingRulesEditor";
import { CategoryPicker } from "@/components/CategoryPicker";
import { LegalLinks } from "@/components/LegalLinks";
import { LocationPicker, PRECISE_ZOOM } from "@/components/location/LocationPicker";
import type { PickedLocation } from "@/components/location/mapHtml";
import { PlanPicker } from "@/components/PlanPicker";
import {
  Body,
  Button,
  Card,
  Chip,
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
import { useAdmin } from "@/lib/admin";
import { useAuth } from "@/lib/auth";
import { useBusiness } from "@/lib/business";
import { isOnMap, openOnMap } from "@/lib/mapLink";
import { oibValid } from "@/lib/oib";
import { PLANS, PRICING_NOTE, planFeatures } from "@/lib/plans";
import { type PushState, usePushSettings } from "@/lib/push";
import { errorMessage, supabase } from "@/lib/supabase";
import { requestTranslation } from "@/lib/translate";

interface Member {
  user_id: string;
  role: MemberRole;
  full_name: string | null;
  email: string | null;
}

const ROLE_LABELS: Record<MemberRole, string> = {
  owner: "vlasnik",
  manager: "voditelj",
  staff: "djelatnik",
};

const FIELD_LABELS: Record<string, string> = {
  name: "naziv",
  category: "vrsta",
  description: "opis",
  phone: "telefon",
  website: "web",
  address: "adresa",
  place: "mjesto",
  location: "lokacija",
  opening_hours: "radno vrijeme",
  plan: "paket",
  past_import: "unos prošlih godina",
};

interface PendingChanges {
  name?: string;
  category?: BusinessCategory;
  description?: string | null;
  phone?: string | null;
  website?: string | null;
  address?: string | null;
  place?: string | null;
  location?: { lat: number; lng: number };
  plan?: BusinessPlan;
  past_import?: boolean;
}

interface Invite {
  id: string;
  email: string;
  accepted_at: string | null;
  role: MemberRole;
}

function publicationStatus(b: Business): string {
  if (b.is_demo) return "Demo objekt nikad nije na karti.";
  if (!b.is_published) return "Objekt nije na karti.";
  if (!b.approved_at)
    return "Zahtjev za objavu je poslan. Objekt se pojavljuje turistima nakon odobrenja.";
  return "Na karti i u QR vodiču za turiste.";
}

/** 2027-12-31 → 31. 12. 2027. */
const planName = (key: BusinessPlan) => PLANS.find((p) => p.key === key)?.label ?? key;

function paidText(b: Business): string {
  if (b.plan === "map") return "Karta je besplatna.";
  if (!b.subscription_until) return PRICING_NOTE;
  const until = b.subscription_until.split("-").reverse().join(". ");
  return b.subscription_until < new Date().toISOString().slice(0, 10)
    ? `Plaćeno do ${until}. Pretplata je istekla.`
    : `Plaćeno do ${until}.`;
}

export default function Postavke() {
  const { session, isAnonymous } = useAuth();
  const { active, memberships, setActive, isOwner, canManage, refresh } = useBusiness();
  const router = useRouter();
  const b = active?.business;
  const [form, setForm] = useState({
    name: "",
    phone: "",
    address: "",
    place: "",
    description: "",
    website: "",
  });
  const [category, setCategory] = useState<BusinessCategory>("beach");
  const [picked, setPicked] = useState<PickedLocation | null>(null);
  const [locSaved, setLocSaved] = useState(false);
  // Spremljena lokacija je zaključana; mijenja se samo nakon "Promijeni lokaciju".
  const [locEditing, setLocEditing] = useState(false);
  const [locVersion, setLocVersion] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorFor, setErrorFor] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"staff" | "manager">("staff");
  const [handover, setHandover] = useState<Invite | null>(null);
  const [handoverEmail, setHandoverEmail] = useState("");
  const [handoverConfirm, setHandoverConfirm] = useState(false);
  const { isAdmin } = useAdmin();
  const [company, setCompany] = useState({ name: "", oib: "", address: "" });
  const [hasCompany, setHasCompany] = useState(false);
  const [companySaved, setCompanySaved] = useState(false);
  const [companyPending, setCompanyPending] = useState(false);
  // Promjene odobrenog objekta koje čekaju potvrdu administratora.
  const [pending, setPending] = useState<PendingChanges | null>(null);
  // Dodatak čeka da se spremi paket odabran istim dodirom (plusić na drugom paketu).
  const planChange = useRef<Promise<void>>(Promise.resolve());
  const [resEnabled, setResEnabled] = useState(false);
  const [resNote, setResNote] = useState("");
  const [rules, setRules] = useState<RulesDraft | null>(null);
  const [resSaved, setResSaved] = useState(false);

  const loadPending = useCallback(async () => {
    if (!b) return;
    const { data } = await supabase
      .from("business_changes")
      .select("changes")
      .eq("business_id", b.id)
      .maybeSingle();
    setPending((data?.changes as PendingChanges | undefined) ?? null);
  }, [b]);

  useEffect(() => {
    void loadPending();
  }, [loadPending]);

  useEffect(() => {
    if (!b) return;
    // U obrascu se vide podaci koje je vlasnik zadnje upisao, i dok čekaju odobrenje.
    const v = { ...b, ...(pending ?? {}) };
    setForm({
      name: v.name,
      phone: v.phone ?? "",
      address: v.address ?? "",
      place: v.place ?? "",
      description: v.description ?? "",
      website: v.website ?? "",
    });
    setCategory(v.category);
    setResEnabled(b.reservations_enabled);
    setResNote(b.reservation_note ?? "");
    setRules(
      draftFromRules({
        hold_until: b.reservation_hold_until,
        opens_days_before: b.booking_opens_days_before,
        opens_at: b.booking_opens_at,
        closes_at: b.booking_closes_at,
      }),
    );
  }, [b, pending]);

  const loadTeam = useCallback(async () => {
    if (!b || !canManage) return;
    const [m, i] = await Promise.all([
      supabase.rpc("team_members", { p_business_id: b.id }),
      supabase
        .from("business_invites")
        .select("id, email, accepted_at, role")
        .eq("business_id", b.id)
        .is("accepted_at", null),
    ]);
    if (m.data) setMembers(m.data);
    if (i.data) {
      setInvites(i.data.filter((x) => x.role !== "owner"));
      setHandover(i.data.find((x) => x.role === "owner") ?? null);
    }
  }, [b, canManage]);

  useEffect(() => {
    void loadTeam();
  }, [loadTeam]);

  // Podaci o obrtu su vlasnikovi (vrijede za sve njegove poslovnice).
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    void (async () => {
      const [{ data }, { data: ch }] = await Promise.all([
        supabase
          .from("profiles")
          .select("company_name, company_oib, company_address")
          .eq("id", userId)
          .maybeSingle(),
        supabase.from("profile_changes").select("changes").eq("user_id", userId).maybeSingle(),
      ]);
      if (!data) return;
      // Dok promjena čeka potvrdu, u obrascu se vide novi podaci.
      const c = (ch?.changes ?? {}) as Record<string, string>;
      setCompanyPending(!!ch);
      setCompany({
        name: c.company_name ?? data.company_name ?? "",
        oib: c.company_oib ?? data.company_oib ?? "",
        address: c.company_address ?? data.company_address ?? "",
      });
      setHasCompany(!!(data.company_name && data.company_oib && data.company_address));
    })();
  }, [userId]);

  if (!b) return null;
  const hasLocation = b.lat != null && b.lng != null;
  // Promjene odobrenog objekta idu na provjeru (administrator ih radi odmah).
  const reviewed = !!b.approved_at && !b.is_demo && !isAdmin;
  // Paket zatražen nakon odobrenja; vrijedi stari dok ga administrator ne potvrdi.
  const features = planFeatures(b);
  const requestedPlan = pending?.plan && pending.plan !== b.plan ? pending.plan : null;

  async function update(key: string, patch: Partial<Business>) {
    if (!b) return;
    setBusy(key);
    setError(null);
    setErrorFor(key);
    const { error: e } = await supabase
      .from("businesses")
      .update(patch as never)
      .eq("id", b.id);
    setBusy(null);
    if (e) {
      setError(errorMessage(e));
      return false;
    }
    // Prijevod za kartu; promjene na provjeri prevode se kad ih administrator potvrdi.
    if (!reviewed) requestTranslation(b.id);
    await refresh();
    await loadPending();
    return true;
  }

  async function changePlan(plan: BusinessPlan) {
    if (!b || plan === b.plan) return;
    if (!isAdmin) {
      await update("plan", { plan });
      return;
    }
    setBusy("plan");
    setError(null);
    setErrorFor("plan");
    const { error: e } = await supabase.rpc("admin_set_plan", {
      p_business_id: b.id,
      p_plan: plan,
    });
    setBusy(null);
    if (e) return void setError(errorMessage(e));
    await refresh();
  }

  async function setPastImport(on: boolean) {
    if (!b) return;
    await planChange.current;
    setBusy("plan");
    setError(null);
    setErrorFor("plan");
    const { error: e } = await supabase.rpc("set_past_import", { p_business_id: b.id, p_on: on });
    setBusy(null);
    if (e) return void setError(errorMessage(e));
    await Promise.all([refresh(), loadPending()]);
  }

  async function saveProfile() {
    const ok = await update("profile", {
      name: form.name.trim(),
      phone: form.phone.trim() || null,
      address: form.address.trim() || null,
      place: form.place.trim() || null,
      description: form.description.trim() || null,
      website: form.website.trim() || null,
      category,
    });
    if (ok) {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
  }

  async function saveReservations() {
    if (!rules) return;
    const parsed = rulesFromDraft(rules);
    if ("error" in parsed) {
      setErrorFor("reservations");
      setError(parsed.error);
      return;
    }
    const r = parsed.rules;
    const ok = await update("reservations", {
      reservations_enabled: resEnabled,
      reservation_hold_until: r.holdUntil,
      booking_opens_days_before: r.opensDaysBefore,
      booking_opens_at: r.opensAt,
      booking_closes_at: r.closesAt,
      reservation_note: resNote.trim() || null,
    });
    if (ok) {
      setResSaved(true);
      setTimeout(() => setResSaved(false), 2000);
    }
  }

  async function saveLocation() {
    if (!picked) return;
    const ok = await update("location", {
      location: `SRID=4326;POINT(${picked.lng.toFixed(6)} ${picked.lat.toFixed(6)})`,
    } as never);
    if (ok) {
      setPicked(null);
      setLocEditing(false);
      setLocSaved(true);
      setTimeout(() => setLocSaved(false), 2000);
    }
  }

  async function invite() {
    if (!b) return;
    setBusy("invite");
    setError(null);
    setErrorFor(null);
    const { error: e } = await supabase.from("business_invites").insert({
      business_id: b.id,
      email: inviteEmail.trim().toLowerCase(),
      role: isOwner ? inviteRole : "staff",
    });
    setBusy(null);
    if (e) {
      setError(e.code === "23505" ? "Taj e-mail je već pozvan." : errorMessage(e));
      return;
    }
    setInviteEmail("");
    setInviteRole("staff");
    await loadTeam();
  }

  async function setMemberRole(userId: string, role: "staff" | "manager") {
    if (!b) return;
    const { error: e } = await supabase
      .from("business_members")
      .update({ role })
      .eq("business_id", b.id)
      .eq("user_id", userId);
    setErrorFor(null);
    if (e) setError(errorMessage(e));
    await loadTeam();
  }

  async function removeMember(userId: string) {
    if (!b) return;
    const { error: e } = await supabase
      .from("business_members")
      .delete()
      .eq("business_id", b.id)
      .eq("user_id", userId);
    setErrorFor(null);
    if (e) setError(errorMessage(e));
    await loadTeam();
  }

  async function saveCompany() {
    if (!userId) return;
    const name = company.name.trim();
    const oib = company.oib.replace(/\s/g, "");
    const address = company.address.trim();
    setErrorFor("company");
    if (name.length < 2 || address.length < 5) {
      setError("Upiši naziv obrta ili tvrtke i adresu sjedišta.");
      return;
    }
    if (!oibValid(oib)) {
      setError("OIB nije ispravan. Provjeri 11 znamenki.");
      return;
    }
    setBusy("company");
    setError(null);
    const { error: e } = await supabase
      .from("profiles")
      .update({
        company_name: name,
        company_oib: oib,
        company_address: address,
      })
      .eq("id", userId);
    setBusy(null);
    if (e) {
      setError(errorMessage(e));
      return;
    }
    setCompany({ name, oib, address });
    setHasCompany(true);
    const { data: ch } = await supabase
      .from("profile_changes")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    setCompanyPending(!!ch);
    setCompanySaved(true);
    setTimeout(() => setCompanySaved(false), 2000);
  }

  async function handOver() {
    if (!b) return;
    if (!handoverConfirm) {
      setHandoverConfirm(true);
      return;
    }
    setBusy("handover");
    setError(null);
    setErrorFor("handover");
    const { data, error: e } = await supabase.rpc("hand_over_business", {
      p_business_id: b.id,
      p_email: handoverEmail,
    });
    setBusy(null);
    setHandoverConfirm(false);
    if (e) {
      setError(errorMessage(e));
      return;
    }
    setHandoverEmail("");
    // Odmah predan objekt nestaje s popisa; inače čeka prvu prijavu novog vlasnika.
    if (data === "done") await refresh();
    else await loadTeam();
  }

  async function cancelHandover() {
    if (!handover) return;
    await supabase.from("business_invites").delete().eq("id", handover.id);
    await loadTeam();
  }

  return (
    <Screen>
      <Title>Postavke</Title>

      {memberships.length > 1 ? (
        <View style={s.block}>
          <SectionHeading>Poslovnica</SectionHeading>
          <Row>
            {memberships.map((m) => (
              <Chip
                key={m.business.id}
                label={m.business.name}
                selected={m.business.id === b.id}
                onPress={() => setActive(m.business.id)}
              />
            ))}
          </Row>
        </View>
      ) : null}

      {isOwner ? (
        <>
          <View style={s.block}>
            <SectionHeading>Paket</SectionHeading>
            <PlanPicker
              value={requestedPlan ?? b.plan}
              onChange={(plan) => {
                planChange.current = changePlan(plan);
              }}
              addon={b.is_demo || (b.past_import && pending?.past_import !== false)}
              addonLocked={b.is_demo}
              onAddon={(on) => void setPastImport(on)}
            />
            {b.past_import && pending?.past_import === false && !requestedPlan ? (
              <Body muted>
                Zatraženo isključivanje unosa prošlih godina. Do potvrde ostaje uključen.
              </Body>
            ) : null}
            {requestedPlan ? (
              <Body muted>
                {`Zatražen paket ${planName(requestedPlan)}. Do potvrde vrijedi ${planName(b.plan)}.${
                  b.past_import && requestedPlan !== "notebook"
                    ? " Unos prošlih godina se tada isključuje."
                    : ""
                }`}
              </Body>
            ) : reviewed ? (
              <Body muted>Paket možeš promijeniti, a promjenu potvrđuje Lito.</Body>
            ) : null}
            <Body muted>{paidText(b)}</Body>
            {errorFor === "plan" ? <ErrorText>{error}</ErrorText> : null}
          </View>

          {!b.is_demo ? (
            <View style={s.block}>
              <SectionHeading>Poslovnice</SectionHeading>
              <Body muted>
                Imaš li više lokacija, svaka je zasebna poslovnica: svoja lokacija na karti,
                predmeti, djelatnici, blagajna i izvještaj. Gore biraš na kojoj radiš.
              </Body>
              {memberships
                .filter((m) => m.role === "owner" && !m.business.is_demo)
                .map((m) => (
                  <Text key={m.business.id} style={s.branch}>
                    {m.business.name}
                    {m.business.place ? `, ${m.business.place}` : ""}
                  </Text>
                ))}
              <Button
                title="Dodaj poslovnicu"
                kind="glass"
                onPress={() => router.push("/carobnjak")}
              />
            </View>
          ) : null}

          {pending ? (
            <Card style={s.pending}>
              <Text style={s.memberName}>Promjene čekaju odobrenje</Text>
              <Body muted>
                {`Promijenio si: ${Object.keys(pending)
                  .map((k) => FIELD_LABELS[k] ?? k)
                  .join(", ")}. ${
                  Object.keys(pending).some((k) => k !== "plan" && k !== "past_import")
                    ? "Turisti na karti do potvrde vide stare podatke. "
                    : ""
                }Obično potvrđujemo isti dan.`}
              </Body>
              <Button
                title="Povuci promjene"
                kind="text"
                onPress={() =>
                  void (async () => {
                    await supabase.from("business_changes").delete().eq("business_id", b.id);
                    await loadPending();
                    setLocVersion((x) => x + 1);
                  })()
                }
              />
            </Card>
          ) : null}

          <View style={s.block}>
            <SectionHeading>Profil objekta</SectionHeading>
            {reviewed ? (
              <Body muted>
                Objekt je na karti, pa promjene naziva, opisa, kontakta i lokacije prolaze kratku
                provjeru prije nego što ih turisti vide.
              </Body>
            ) : null}
            <Field
              label="Naziv"
              value={form.name}
              onChangeText={(name) => setForm({ ...form, name })}
            />
            <CategoryPicker value={category} onChange={setCategory} businessId={b?.id} />
            <Field
              label="Mjesto"
              value={form.place}
              onChangeText={(place) => setForm({ ...form, place })}
            />
            <Field
              label="Adresa"
              value={form.address}
              onChangeText={(address) => setForm({ ...form, address })}
            />
            <Field
              label="Telefon"
              value={form.phone}
              onChangeText={(phone) => setForm({ ...form, phone })}
              keyboardType="phone-pad"
            />
            <Field
              label="Web ili Instagram"
              value={form.website}
              onChangeText={(website) => setForm({ ...form, website })}
              autoCapitalize="none"
            />
            <Field
              label="Kratak opis za turiste"
              value={form.description}
              onChangeText={(description) => setForm({ ...form, description })}
              multiline
            />
            <Button
              title={saved ? (reviewed ? "Poslano na odobrenje" : "Spremljeno") : "Spremi profil"}
              onPress={saveProfile}
              loading={busy === "profile"}
              block
            />
            {errorFor === "profile" ? <ErrorText>{error}</ErrorText> : null}
          </View>

          <View style={s.block}>
            <SectionHeading>Lokacija na karti</SectionHeading>
            <LocationPicker
              key={`${b.id}-${locVersion}-${pending?.location ? "p" : "s"}`}
              initial={
                pending?.location ??
                (b.lat != null && b.lng != null ? { lat: b.lat, lng: b.lng } : null)
              }
              locked={hasLocation && !locEditing}
              onChange={(p) => {
                const moved =
                  b.lat == null ||
                  b.lng == null ||
                  Math.abs(p.lat - b.lat) > 1e-6 ||
                  Math.abs(p.lng - b.lng) > 1e-6;
                setPicked(moved ? p : null);
              }}
            />
            {hasLocation && !locEditing ? (
              <>
                <Body muted>
                  {locSaved
                    ? reviewed
                      ? "Nova lokacija čeka odobrenje."
                      : "Lokacija spremljena."
                    : "Pribadača pokazuje gdje te turisti vide na karti."}
                </Body>
                <Button
                  title="Promijeni lokaciju"
                  kind="glass"
                  onPress={() => setLocEditing(true)}
                  block
                />
              </>
            ) : (
              <Row gap={space.s}>
                {hasLocation ? (
                  <Button
                    title="Odustani"
                    kind="glass"
                    onPress={() => {
                      setPicked(null);
                      setLocEditing(false);
                      setLocVersion((v) => v + 1);
                    }}
                  />
                ) : null}
                <Button
                  title="Spremi lokaciju"
                  onPress={saveLocation}
                  disabled={!picked || picked.zoom < PRECISE_ZOOM}
                  loading={busy === "location"}
                />
              </Row>
            )}
            {errorFor === "location" ? <ErrorText>{error}</ErrorText> : null}
          </View>

          {!b.is_demo ? (
            <View style={s.block}>
              <SectionHeading>Podaci o obrtu ili tvrtki</SectionHeading>
              <Body muted>
                Potrebni za objavu na karti i za račun. Provjeravamo ih prije odobrenja, a turisti
                ih ne vide. Vrijede za sve tvoje poslovnice.
              </Body>
              <Field
                label="Naziv obrta ili tvrtke"
                value={company.name}
                onChangeText={(v) => setCompany((c) => ({ ...c, name: v }))}
                placeholder="npr. LITO, obrt za usluge"
              />
              <Field
                label="OIB"
                value={company.oib}
                onChangeText={(v) => setCompany((c) => ({ ...c, oib: v }))}
                keyboardType="number-pad"
                maxLength={11}
              />
              <Field
                label="Adresa sjedišta"
                value={company.address}
                onChangeText={(v) => setCompany((c) => ({ ...c, address: v }))}
                placeholder="ulica i broj, mjesto"
              />
              <Button
                title={
                  companySaved
                    ? companyPending
                      ? "Poslano na odobrenje"
                      : "Spremljeno"
                    : "Spremi podatke"
                }
                kind="glass"
                onPress={saveCompany}
                loading={busy === "company"}
                block
              />
              {companyPending ? <Body muted>Promjena podataka o obrtu čeka odobrenje.</Body> : null}
              {errorFor === "company" ? <ErrorText>{error}</ErrorText> : null}
            </View>
          ) : null}

          <View style={s.block}>
            <SectionHeading>Karta za turiste</SectionHeading>
            <Body>{publicationStatus(b)}</Body>
            {!b.is_demo && !b.is_published && !hasCompany ? (
              <Body muted>
                Za zahtjev za objavu prvo upiši i spremi podatke o obrtu ili tvrtki.
              </Body>
            ) : null}
            {!b.is_demo ? (
              <Button
                title={b.is_published ? "Makni s karte" : "Pošalji zahtjev za objavu"}
                kind={b.is_published ? "glass" : "primary"}
                disabled={!b.is_published && !hasCompany}
                onPress={() => void update("publish", { is_published: !b.is_published })}
                loading={busy === "publish"}
                block
              />
            ) : null}
            {errorFor === "publish" ? <ErrorText>{error}</ErrorText> : null}
            <Button title="Pogledaj na karti" kind="glass" onPress={() => openOnMap(b)} block />
            {!isOnMap(b) ? (
              <Body muted>
                Objekt još nije na karti. Otvara se karta oko tvoje lokacije, s objektima koji su
                već odobreni.
              </Body>
            ) : null}
          </View>
        </>
      ) : null}

      {canManage ? (
        <>
          {features.reports ? (
            <View style={s.block}>
              <SectionHeading>Izvještaji</SectionHeading>
              <Body muted>
                Prihod po godinama i mjesecima i usporedba dan po dan. Unos prošlih godina (ručno,
                iz Excel tablice, slike ili PDF-a) je dodatak, 19 € jednokratno.
              </Body>
              <Button
                title="Otvori izvještaje"
                kind="glass"
                onPress={() => router.push("/izvjestaji")}
              />
            </View>
          ) : null}

          {features.reservations ? (
            <View style={s.block}>
              <SectionHeading>Rezervacije</SectionHeading>
              <Body muted>
                Zadana pravila za cijeli objekt. Za pojedini predmet (npr. cabane) rezervacije se
                posebno uključuju u Predmetima, gdje se mogu postaviti i drugačiji rok i razdoblje.
              </Body>
              <Row>
                <Chip label="Uključene" selected={resEnabled} onPress={() => setResEnabled(true)} />
                <Chip
                  label="Isključene"
                  selected={!resEnabled}
                  onPress={() => setResEnabled(false)}
                />
              </Row>
              {resEnabled && rules ? (
                <>
                  <BookingRulesEditor value={rules} onChange={setRules} />
                  <Field
                    label="Napomena za gosta"
                    value={resNote}
                    onChangeText={setResNote}
                    placeholder="npr. Plaćanje gotovinom ili karticom na ulazu."
                    multiline
                    hint="Turist je vidi prije slanja rezervacije i mora potvrditi da je razumije."
                  />
                </>
              ) : null}
              <Button
                title={resSaved ? "Spremljeno" : "Spremi pravila rezervacija"}
                accessibilityHint="Sprema rok dolaska i razdoblje za rezervacije"
                onPress={saveReservations}
                loading={busy === "reservations"}
                block
              />
              {errorFor === "reservations" ? <ErrorText>{error}</ErrorText> : null}
            </View>
          ) : (
            <View style={s.block}>
              <SectionHeading>Rezervacije</SectionHeading>
              <Body muted>Rezervacije s karte dio su paketa Bilježnica.</Body>
            </View>
          )}

          <View style={s.block}>
            <SectionHeading>Tim</SectionHeading>
            <Body muted>
              Djelatnik bilježi prodaju i rezervacije i vidi današnji promet za blagajnu. Ne vidi
              prošle dane ni izvještaje i ne mijenja cijene.
            </Body>
            <Body muted>
              Voditelj uz to vidi sve izvještaje, uređuje predmete, cijene i rezervacije te dodaje
              djelatnike. Ne mijenja profil objekta, podatke o obrtu ni paket.
            </Body>
            {members.map((m) => {
              const self = m.user_id === session?.user.id;
              const canRemove = !self && m.role !== "owner" && (isOwner || m.role === "staff");
              return (
                <Card key={m.user_id} style={s.teamCard}>
                  <View style={s.member}>
                    <Text style={s.memberName}>
                      {self ? "Ti" : m.full_name || m.email || "Bez imena"}
                    </Text>
                    <Text style={s.memberRole}>{ROLE_LABELS[m.role]}</Text>
                  </View>
                  {(isOwner && m.role !== "owner") || canRemove ? (
                    <Row gap={space.m}>
                      {isOwner && m.role !== "owner" ? (
                        <Button
                          title={m.role === "staff" ? "Postavi za voditelja" : "Vrati u djelatnike"}
                          kind="text"
                          onPress={() =>
                            void setMemberRole(m.user_id, m.role === "staff" ? "manager" : "staff")
                          }
                        />
                      ) : null}
                      {canRemove ? (
                        <Button
                          title="Makni"
                          kind="text"
                          onPress={() => void removeMember(m.user_id)}
                        />
                      ) : null}
                    </Row>
                  ) : null}
                </Card>
              );
            })}
            {invites.map((i) => (
              <Body key={i.id} muted>
                Pozvan{i.role === "manager" ? " voditelj" : ""}: {i.email} (čeka prvu prijavu)
              </Body>
            ))}
            {!b.is_demo ? (
              <>
                {isOwner ? (
                  <Row>
                    <Chip
                      label="Djelatnik"
                      selected={inviteRole === "staff"}
                      onPress={() => setInviteRole("staff")}
                    />
                    <Chip
                      label="Voditelj"
                      selected={inviteRole === "manager"}
                      onPress={() => setInviteRole("manager")}
                    />
                  </Row>
                ) : null}
                <Field
                  label={
                    inviteRole === "manager" && isOwner ? "E-mail voditelja" : "E-mail djelatnika"
                  }
                  value={inviteEmail}
                  onChangeText={setInviteEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  hint="Otvori app.litowave.hr i registrira se s tim e-mailom. Odmah vidi ovaj objekt."
                />
                <Button
                  title="Pozovi"
                  kind="glass"
                  disabled={!inviteEmail.includes("@")}
                  onPress={invite}
                  loading={busy === "invite"}
                />
              </>
            ) : null}
          </View>

          {!b.is_demo ? (
            <View style={s.block}>
              <SectionHeading>Predaja vlasniku</SectionHeading>
              <Body muted>
                Unio si objekt za nekog drugog? Upiši njegov e-mail. Kad se prijavi tim e-mailom
                (Googleom ili lozinkom), objekt sa svim predmetima postaje njegov, a ti ga više ne
                vidiš u svojoj bilježnici.
              </Body>
              {handover ? (
                <Card style={s.member}>
                  <Text style={s.memberName}>Čeka prijavu: {handover.email}</Text>
                  <Button title="Odustani" kind="text" onPress={() => void cancelHandover()} />
                </Card>
              ) : (
                <>
                  <Field
                    label="E-mail novog vlasnika"
                    value={handoverEmail}
                    onChangeText={(v) => {
                      setHandoverEmail(v);
                      setHandoverConfirm(false);
                    }}
                    autoCapitalize="none"
                    keyboardType="email-address"
                  />
                  <Button
                    title={handoverConfirm ? `Potvrdi: predaj objekt ${b.name}` : "Predaj objekt"}
                    kind={handoverConfirm ? "primary" : "glass"}
                    disabled={!handoverEmail.includes("@")}
                    onPress={handOver}
                    loading={busy === "handover"}
                  />
                </>
              )}
              {errorFor === "handover" ? <ErrorText>{error}</ErrorText> : null}
            </View>
          ) : null}
        </>
      ) : null}

      {canManage && !isOwner ? (
        <Body muted>
          Ti si voditelj u objektu {b.name}. Profil objekta, lokaciju, podatke o obrtu i paket
          mijenja vlasnik.
        </Body>
      ) : null}
      {!canManage ? (
        <Body muted>Ti si djelatnik u objektu {b.name}. Postavke mijenja vlasnik.</Body>
      ) : null}

      {!errorFor ||
      !["reservations", "profile", "location", "handover", "company", "publish"].includes(
        errorFor,
      ) ? (
        <ErrorText>{error}</ErrorText>
      ) : null}

      <Notifications />

      <View style={s.block}>
        <SectionHeading>Račun</SectionHeading>
        <Body muted>{isAnonymous ? "Demo bez registracije" : session?.user.email}</Body>
        <Body muted>
          Aplikacija nije fiskalna blagajna: račune i dalje izdaješ kroz svoju blagajnu.
        </Body>
        <Button title="Odjava" kind="glass" onPress={() => void supabase.auth.signOut()} />
        <LegalLinks />
      </View>
    </Screen>
  );
}

const pushText: Record<PushState, string> = {
  on: "Uključeno na ovom uređaju. Za svaku novu rezervaciju stiže obavijest.",
  off: "Uključi da ti na ovaj uređaj stigne obavijest za svaku novu rezervaciju.",
  install:
    "Na iPhoneu obavijesti rade kad je aplikacija na početnom zaslonu: u Safariju dodirni Dijeli, pa Dodaj na početni zaslon. Otvori Lito s početnog zaslona i ovdje uključi obavijesti.",
  denied:
    "Obavijesti su zabranjene u postavkama preglednika. Dopusti ih za app.litowave.hr pa se vrati ovdje.",
  unsupported: "Ovaj preglednik ne prima obavijesti. Nove rezervacije vidiš u kartici Rezervacije.",
};

/** Obavijesti o novim rezervacijama, za svaki uređaj posebno. */
function Notifications() {
  const { state, busy, error, enable, disable, available } = usePushSettings();
  if (!available) return null;
  return (
    <View style={s.block}>
      <SectionHeading>Obavijesti</SectionHeading>
      <Body muted>{pushText[state]}</Body>
      {state === "off" ? (
        <Button title="Uključi obavijesti" kind="glass" onPress={enable} loading={busy} />
      ) : null}
      {state === "on" ? (
        <Button title="Isključi" kind="text" onPress={disable} loading={busy} />
      ) : null}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const s = StyleSheet.create({
  block: { gap: space.m },
  pending: { gap: 6, borderColor: color.buttonText, borderWidth: 1 },
  member: { flexDirection: "row", alignItems: "center", gap: space.m },
  teamCard: { gap: space.xs },
  memberName: {
    flex: 1,
    fontFamily: fonts.bodyStrong,
    fontSize: 15,
    color: color.text,
  },
  branch: { fontFamily: fonts.bodyStrong, fontSize: 15, color: color.text },
  memberRole: { fontFamily: fonts.body, fontSize: 13, color: color.textMuted },
});
