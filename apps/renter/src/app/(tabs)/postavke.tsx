import type { Business, BusinessCategory, BusinessPlan } from "@obala/db";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  BookingRulesEditor,
  draftFromRules,
  type RulesDraft,
  rulesFromDraft,
} from "@/components/BookingRulesEditor";
import { LocationPicker, PRECISE_ZOOM } from "@/components/location/LocationPicker";
import type { PickedLocation } from "@/components/location/mapHtml";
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
import { useAuth } from "@/lib/auth";
import { useBusiness } from "@/lib/business";
import { CATEGORIES } from "@/lib/categories";
import { type PushState, usePushSettings } from "@/lib/push";
import { errorMessage, supabase } from "@/lib/supabase";

interface Member {
  user_id: string;
  role: "owner" | "staff";
  profile: { full_name: string | null } | null;
}

interface Invite {
  id: string;
  email: string;
  accepted_at: string | null;
}

function publicationStatus(b: Business): string {
  if (b.is_demo) return "Demo objekt nikad nije na karti.";
  if (!b.is_published) return "Objekt nije na karti.";
  if (!b.approved_at)
    return "Zahtjev za objavu je poslan. Objekt se pojavljuje turistima nakon odobrenja.";
  return "Na karti i u QR vodiču za turiste.";
}

const PLANS: { key: BusinessPlan; label: string; text: string }[] = [
  {
    key: "map",
    label: "Karta",
    text: "Besplatno: lokacija, opis i QR kod u apartmanima. Bez bilježnice i gužve.",
  },
  {
    key: "counter",
    label: "Promet",
    text: "Bilježiš samo broj prodanih ulaznica ili usluga. Blagajna, izvještaj za sezonu i gužva na karti.",
  },
  {
    key: "notebook",
    label: "Bilježnica",
    text: "Mreža ležaljki, cabana i ostalog po komadu, rezervacije, blagajna, izvještaji i gužva.",
  },
];

function paidText(b: Business): string {
  if (!b.subscription_until) return "Plaćanje još nije uključeno. Do tada sve radi besplatno.";
  const until = b.subscription_until.split("-").reverse().join(". ");
  return b.subscription_until < new Date().toISOString().slice(0, 10)
    ? `Plaćeno do ${until}. Pretplata je istekla.`
    : `Plaćeno do ${until}.`;
}

export default function Postavke() {
  const { session, isAnonymous } = useAuth();
  const { active, memberships, setActive, isOwner, refresh } = useBusiness();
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
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorFor, setErrorFor] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [resEnabled, setResEnabled] = useState(false);
  const [resNote, setResNote] = useState("");
  const [rules, setRules] = useState<RulesDraft | null>(null);
  const [resSaved, setResSaved] = useState(false);

  useEffect(() => {
    if (!b) return;
    setForm({
      name: b.name,
      phone: b.phone ?? "",
      address: b.address ?? "",
      place: b.place ?? "",
      description: b.description ?? "",
      website: b.website ?? "",
    });
    setCategory(b.category);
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
  }, [b]);

  const loadTeam = useCallback(async () => {
    if (!b || !isOwner) return;
    const [m, i] = await Promise.all([
      supabase
        .from("business_members")
        .select("user_id, role, profile:profiles(full_name)")
        .eq("business_id", b.id),
      supabase
        .from("business_invites")
        .select("id, email, accepted_at")
        .eq("business_id", b.id)
        .is("accepted_at", null),
    ]);
    if (m.data) setMembers(m.data as unknown as Member[]);
    if (i.data) setInvites(i.data);
  }, [b, isOwner]);

  useEffect(() => {
    void loadTeam();
  }, [loadTeam]);

  if (!b) return null;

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
    await refresh();
    return true;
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
      setLocSaved(true);
      setTimeout(() => setLocSaved(false), 2000);
    }
  }

  async function invite() {
    if (!b) return;
    setBusy("invite");
    setError(null);
    setErrorFor(null);
    const { error: e } = await supabase
      .from("business_invites")
      .insert({ business_id: b.id, email: inviteEmail.trim().toLowerCase() });
    setBusy(null);
    if (e) {
      setError(e.code === "23505" ? "Taj e-mail je već pozvan." : errorMessage(e));
      return;
    }
    setInviteEmail("");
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
            {PLANS.map((p) => (
              <Card key={p.key} style={[s.plan, b.plan === p.key && s.planOn]}>
                <Row>
                  <Chip
                    label={p.label}
                    selected={b.plan === p.key}
                    onPress={() => void update("plan", { plan: p.key })}
                  />
                </Row>
                <Body muted>{p.text}</Body>
              </Card>
            ))}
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

          <View style={s.block}>
            <SectionHeading>Profil objekta</SectionHeading>
            <Field
              label="Naziv"
              value={form.name}
              onChangeText={(name) => setForm({ ...form, name })}
            />
            <View>
              <Label>Što nudiš</Label>
              <Row>
                {CATEGORIES.map((c) => (
                  <Chip
                    key={c.key}
                    label={c.label}
                    selected={category === c.key}
                    onPress={() => setCategory(c.key)}
                  />
                ))}
              </Row>
            </View>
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
              title={saved ? "Spremljeno" : "Spremi profil"}
              onPress={saveProfile}
              loading={busy === "profile"}
              block
            />
            {errorFor === "profile" ? <ErrorText>{error}</ErrorText> : null}
          </View>

          <View style={s.block}>
            <SectionHeading>Lokacija na karti</SectionHeading>
            <LocationPicker
              key={b.id}
              initial={b.lat != null && b.lng != null ? { lat: b.lat, lng: b.lng } : null}
              onChange={(p) => {
                const moved =
                  b.lat == null ||
                  b.lng == null ||
                  Math.abs(p.lat - b.lat) > 1e-6 ||
                  Math.abs(p.lng - b.lng) > 1e-6;
                setPicked(moved ? p : null);
              }}
            />
            <Button
              title={locSaved ? "Lokacija spremljena" : "Spremi lokaciju"}
              onPress={saveLocation}
              disabled={!picked || picked.zoom < PRECISE_ZOOM}
              loading={busy === "location"}
              block
            />
            {errorFor === "location" ? <ErrorText>{error}</ErrorText> : null}
          </View>

          <View style={s.block}>
            <SectionHeading>Karta za turiste</SectionHeading>
            <Body>{publicationStatus(b)}</Body>
            {!b.is_demo ? (
              <Button
                title={b.is_published ? "Makni s karte" : "Pošalji zahtjev za objavu"}
                kind={b.is_published ? "glass" : "primary"}
                onPress={() => void update("publish", { is_published: !b.is_published })}
                loading={busy === "publish"}
                block
              />
            ) : null}
          </View>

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

          <View style={s.block}>
            <SectionHeading>Tim</SectionHeading>
            <Body muted>
              Djelatnik bilježi prodaju i rezervacije i vidi današnji promet za blagajnu. Ne vidi
              prošle dane ni izvještaje i ne mijenja cijene.
            </Body>
            {members.map((m) => (
              <Card key={m.user_id} style={s.member}>
                <Text style={s.memberName}>
                  {m.profile?.full_name || (m.user_id === session?.user.id ? "Ti" : "Djelatnik")}
                </Text>
                <Text style={s.memberRole}>{m.role === "owner" ? "vlasnik" : "djelatnik"}</Text>
                {m.role === "staff" ? (
                  <Button title="Makni" kind="text" onPress={() => void removeMember(m.user_id)} />
                ) : null}
              </Card>
            ))}
            {invites.map((i) => (
              <Body key={i.id} muted>
                Pozvan: {i.email} (čeka prvu prijavu)
              </Body>
            ))}
            {!b.is_demo ? (
              <>
                <Field
                  label="E-mail djelatnika"
                  value={inviteEmail}
                  onChangeText={setInviteEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  hint="Djelatnik otvori app.litowave.hr i registrira se s tim e-mailom. Odmah vidi ovaj objekt."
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
        </>
      ) : (
        <Body muted>Ti si djelatnik u objektu {b.name}. Postavke mijenja vlasnik.</Body>
      )}

      {!errorFor || !["reservations", "profile", "location"].includes(errorFor) ? (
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
  member: { flexDirection: "row", alignItems: "center", gap: space.m },
  memberName: { flex: 1, fontFamily: fonts.bodyStrong, fontSize: 15, color: color.text },
  plan: { gap: 6 },
  branch: { fontFamily: fonts.bodyStrong, fontSize: 15, color: color.text },
  planOn: { borderColor: color.buttonText, borderWidth: 1 },
  memberRole: { fontFamily: fonts.body, fontSize: 13, color: color.textMuted },
});
