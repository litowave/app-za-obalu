import type { BusinessCategory, BusinessPlan } from "@obala/db";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { CategoryPicker } from "@/components/CategoryPicker";
import { ItemForm } from "@/components/ItemForm";
import { LocationPicker, PRECISE_ZOOM } from "@/components/location/LocationPicker";
import type { PickedLocation } from "@/components/location/mapHtml";
import { PlanPicker } from "@/components/PlanPicker";
import { SaveError } from "@/components/SaveError";
import { Body, Button, Card, Field, Label, Row, Screen, space, Title } from "@/components/ui";
import { useAdmin } from "@/lib/admin";
import { useAuth } from "@/lib/auth";
import { useBusiness } from "@/lib/business";
import { categoryLabel } from "@/lib/categories";
import { createItemType } from "@/lib/items";
import { oibValid } from "@/lib/oib";
import { PAID_PLANS, PLANS, planFeatures } from "@/lib/plans";
import { awaitsApproval } from "@/lib/review";
import { saveErrorMessage, signOut, supabase } from "@/lib/supabase";

interface Company {
  name: string;
  oib: string;
  address: string;
}

const EMPTY: Company = { name: "", oib: "", address: "" };

/**
 * Koraci 3 i 4 novog objekta: ponuda, pa podaci o obrtu i slanje na pregled. Dok objekt
 * nije odobren, novi iznajmljivač vidi samo ovaj ekran (Gate u _layout.tsx).
 */
export default function Pregled() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;
  const { memberships, refresh } = useBusiness();
  const { isAdmin } = useAdmin();
  const m =
    memberships.find((x) => x.business.id === id) ??
    memberships.find((x) => awaitsApproval(x) && x.role === "owner") ??
    memberships.find(awaitsApproval) ??
    null;
  const b = m?.business ?? null;
  const owned = memberships.filter(
    (x) => x.role === "owner" && !x.business.is_demo && x.business.id !== b?.id,
  );
  // Ostale poslovnice istog vlasnika već su odobrene: iz ovog ekrana može natrag.
  const hasOther =
    isAdmin || memberships.some((x) => x.business.id !== b?.id && !awaitsApproval(x));

  const [items, setItems] = useState<string[] | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(3);
  // Koraci 1 i 2 (objekt već postoji): ispravak naziva, vrste, paketa, mjesta i lokacije.
  const [name, setName] = useState("");
  const [category, setCategory] = useState<BusinessCategory>("beach");
  const [plan, setPlan] = useState<BusinessPlan>(PAID_PLANS ? "notebook" : "map");
  const [pastImport, setPastImport] = useState(false);
  const [place, setPlace] = useState("");
  const [coords, setCoords] = useState<PickedLocation | null>(null);
  const [company, setCompany] = useState<Company>(EMPTY);
  const [savedCompany, setSavedCompany] = useState<Company>(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Odgovor na "Provjeri je li odobren", da se vidi da je provjera napravljena.
  const [checkNote, setCheckNote] = useState<string | null>(null);

  const businessId = b?.id;
  const loadItems = useCallback(async () => {
    if (!businessId) return;
    const { data } = await supabase
      .from("item_types")
      .select("name")
      .eq("business_id", businessId)
      .is("archived_at", null)
      .order("sort_order");
    setItems((data ?? []).map((r) => r.name));
  }, [businessId]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  useEffect(() => {
    if (!userId) return;
    void (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("company_name, company_oib, company_address")
        .eq("id", userId)
        .maybeSingle();
      if (!data) return;
      const c = {
        name: data.company_name ?? "",
        oib: data.company_oib ?? "",
        address: data.company_address ?? "",
      };
      setCompany(c);
      setSavedCompany(c);
    })();
  }, [userId]);

  if (!b || !m) {
    return (
      <Screen>
        <Body muted>Učitavam…</Body>
      </Screen>
    );
  }

  const isOwner = m.role === "owner";
  const submitted = b.is_published && !b.approved_at;
  const planLabel = PAID_PLANS ? (PLANS.find((p) => p.key === b.plan)?.label ?? "") : "";

  async function copyFrom(fromId: string) {
    if (!b) return;
    setBusy("copy");
    setError(null);
    const { error: e } = await supabase.rpc("copy_item_types", { p_from: fromId, p_to: b.id });
    setBusy(null);
    if (e) {
      setError(await saveErrorMessage(e));
      return;
    }
    await loadItems();
  }

  async function submit() {
    if (!b || !userId) return;
    const name = company.name.trim();
    const oib = company.oib.replace(/\s/g, "");
    const address = company.address.trim();
    // Podaci o obrtu nisu obavezni za slanje: što je upisano, mora biti ispravno.
    if (name && name.length < 2) {
      setError("Naziv obrta ili tvrtke je prekratak. Ispravi ga ili ostavi prazno.");
      return;
    }
    if (oib && !oibValid(oib)) {
      setError("OIB nije ispravan. Provjeri 11 znamenki ili ostavi prazno.");
      return;
    }
    if (address && address.length < 5) {
      setError("Adresa sjedišta je prekratka. Ispravi je ili ostavi prazno.");
      return;
    }
    setBusy("submit");
    setError(null);
    if (
      name !== savedCompany.name ||
      oib !== savedCompany.oib ||
      address !== savedCompany.address
    ) {
      const { error: e } = await supabase
        .from("profiles")
        .update({
          company_name: name || null,
          company_oib: oib || null,
          company_address: address || null,
        })
        .eq("id", userId);
      if (e) {
        setBusy(null);
        setError(await saveErrorMessage(e));
        return;
      }
      setSavedCompany({ name, oib, address });
    }
    const { error: e } = await supabase
      .from("businesses")
      .update({ is_published: true })
      .eq("id", b.id);
    if (e) {
      setBusy(null);
      setError(await saveErrorMessage(e));
      return;
    }
    await refresh();
    setBusy(null);
  }

  function editBasics() {
    if (!b) return;
    setName(b.name);
    setCategory(b.category);
    setPlan(PAID_PLANS ? b.plan : "map");
    setPastImport(b.past_import);
    setPlace(b.place ?? "");
    setError(null);
    setStep(1);
  }

  async function saveBasics() {
    if (!b) return;
    setBusy("basics");
    setError(null);
    const { error: e } = await supabase
      .from("businesses")
      .update({ name: name.trim(), category, plan, place: place.trim() || null })
      .eq("id", b.id);
    // Prelazak na Kartu ili Promet dodatak isključuje sam (baza).
    const addon = plan === "notebook" && pastImport;
    const e2 =
      !e && addon !== b.past_import
        ? (await supabase.rpc("set_past_import", { p_business_id: b.id, p_on: addon })).error
        : null;
    setBusy(null);
    const err = e ?? e2;
    if (err) return setError(await saveErrorMessage(err));
    await refresh();
    setCoords(null);
    setStep(2);
  }

  async function saveLocation() {
    if (!b) return;
    if (coords) {
      setBusy("location");
      setError(null);
      const { error: e } = await supabase
        .from("businesses")
        .update({ location: `SRID=4326;POINT(${coords.lng} ${coords.lat})` } as never)
        .eq("id", b.id);
      setBusy(null);
      if (e) return setError(await saveErrorMessage(e));
      await refresh();
    }
    setStep(3);
  }

  async function checkAgain() {
    if (!b) return;
    setBusy("check");
    setCheckNote(null);
    const { data, error: e } = await supabase
      .from("businesses")
      .select("approved_at")
      .eq("id", b.id)
      .maybeSingle();
    if (e) {
      setBusy(null);
      setCheckNote(await saveErrorMessage(e));
      return;
    }
    if (data?.approved_at) {
      // Odobren: novi popis otključava bilježnicu, pa je odmah otvaramo.
      await refresh();
      setBusy(null);
      router.replace("/");
      return;
    }
    setBusy(null);
    const time = new Date().toLocaleTimeString("hr-HR", { hour: "2-digit", minute: "2-digit" });
    setCheckNote(
      `Još čeka odobrenje (provjereno u ${time}). Bilježnica se otvara čim objekt odobrimo.`,
    );
  }

  if (submitted || !isOwner) {
    return (
      <Screen>
        <Title>{submitted ? "Poslano na pregled" : "Objekt još nije odobren"}</Title>
        <Body>
          {submitted
            ? `${b.name} čeka odobrenje. Provjeravamo lokaciju, ponudu i podatke o obrtu. Nakon odobrenja objekt je na karti.`
            : `${b.name} još nije odobren. Bilježnica se otvara kad vlasnik pošalje objekt na pregled i kad bude odobren.`}
        </Body>
        <Card>
          <View style={{ gap: space.xs }}>
            <Body>{b.name}</Body>
            <Body muted>
              {[b.place, planLabel, items ? `${items.length} vrsta u ponudi` : null]
                .filter(Boolean)
                .join(" · ")}
            </Body>
          </View>
        </Card>
        <Button
          title="Provjeri je li odobren"
          kind="glass"
          loading={busy === "check"}
          onPress={() => void checkAgain()}
          block
        />
        {checkNote ? (
          <Card>
            <Body>{checkNote}</Body>
          </Card>
        ) : null}
        {hasOther ? (
          <Button title="Natrag" kind="text" onPress={() => router.replace("/")} />
        ) : (
          <Button title="Odjava" kind="text" onPress={() => void signOut()} />
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      <Body muted>Korak {step} od 4</Body>
      {step === 1 ? (
        <>
          <Title>Tvoj objekt</Title>
          <Field label="Naziv" value={name} onChangeText={setName} />
          <CategoryPicker value={category} onChange={setCategory} businessId={b.id} />
          {PAID_PLANS ? (
            <View style={{ gap: space.s }}>
              <Label>Paket</Label>
              <PlanPicker
                value={plan}
                onChange={(p) => {
                  setPlan(p);
                  if (p !== "notebook") setPastImport(false);
                }}
                addon={pastImport}
                onAddon={setPastImport}
              />
            </View>
          ) : null}
          <Field
            label="Mjesto"
            value={place}
            onChangeText={setPlace}
            placeholder="npr. Primošten"
          />
          <SaveError error={error} />
          <Button
            title="Dalje"
            block
            disabled={name.trim().length < 2}
            loading={busy === "basics"}
            onPress={() => void saveBasics()}
          />
        </>
      ) : step === 2 ? (
        <>
          <Title>Gdje si na karti</Title>
          <Body>Dodirni kartu na mjestu svog objekta.</Body>
          <LocationPicker
            initial={b.lat != null && b.lng != null ? { lat: b.lat, lng: b.lng } : null}
            onChange={setCoords}
          />
          <SaveError error={error} />
          <Row gap={space.s}>
            <Button title="Natrag" kind="glass" onPress={editBasics} />
            <Button
              title="Dalje"
              disabled={!!coords && coords.zoom < PRECISE_ZOOM}
              loading={busy === "location"}
              onPress={() => void saveLocation()}
            />
          </Row>
        </>
      ) : step === 3 ? (
        <>
          <Title>Što nudiš</Title>
          <Body>
            {b.plan === "counter"
              ? "Dodaj barem jednu stavku, npr. Aquapark (ulaznice) ili Masaža. Turisti je vide na karti."
              : b.plan === "map"
                ? "Dodaj barem jednu stavku s cijenom, npr. ležaljke ili pedaline. Turisti je vide na karti."
                : "Dodaj barem jednu vrstu, npr. ležaljke ili pedaline. Sustav sam numerira, a svaku oznaku možeš promijeniti."}
          </Body>
          {items && items.length > 0 ? (
            <Card>
              <View style={{ gap: space.xs }}>
                <Body muted>Dodano:</Body>
                {items.map((n, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: nazivi se mogu ponavljati
                  <Body key={`${n}-${i}`}>{n}</Body>
                ))}
              </View>
            </Card>
          ) : null}
          {owned.length > 0 && items?.length === 0 ? (
            <View style={{ gap: space.s }}>
              <Body>
                Iste predmete i cijene kao u drugoj poslovnici? Kopiraj ih jednim dodirom.
              </Body>
              <Row>
                {owned.map((o) => (
                  <Button
                    key={o.business.id}
                    title={`Kopiraj iz: ${o.business.name}`}
                    kind="glass"
                    loading={busy === "copy"}
                    onPress={() => void copyFrom(o.business.id)}
                  />
                ))}
              </Row>
            </View>
          ) : null}
          <SaveError error={error} />
          <ItemForm
            key={formKey}
            businessId={b.id}
            countOnly={!planFeatures(b).units}
            saveLabel={(n) => (n > 1 ? `Dodaj ${n} kom` : "Dodaj")}
            onSave={async (input) => {
              await createItemType(input);
              await loadItems();
              setFormKey((k) => k + 1);
            }}
          />
          <Row gap={space.s}>
            <Button title="Natrag" kind="glass" onPress={() => setStep(2)} />
            <Button
              title="Dalje"
              disabled={!items || items.length === 0}
              onPress={() => {
                setError(null);
                setStep(4);
              }}
            />
          </Row>
          {!items || items.length === 0 ? (
            <Body muted>Za nastavak dodaj barem jednu vrstu ponude.</Body>
          ) : null}
        </>
      ) : (
        <>
          <Title>Pošalji na pregled</Title>
          <Card>
            <View style={{ gap: space.xs }}>
              <Body>{b.name}</Body>
              <Body muted>
                {[categoryLabel(b.category), b.place, planLabel].filter(Boolean).join(" · ")}
              </Body>
              {items?.length ? <Body muted>{`Ponuda: ${items.join(", ")}`}</Body> : null}
              <Row gap={space.s}>
                <Button title="Uredi objekt i lokaciju" kind="text" onPress={editBasics} />
                <Button title="Uredi ponudu" kind="text" onPress={() => setStep(3)} />
              </Row>
            </View>
          </Card>
          <Body>
            Prije nego što se objekt pojavi na karti, provjeravamo podatke. Podatke o obrtu turisti
            ne vide, trebaju za račun i vrijede za sve tvoje poslovnice.
          </Body>
          <Body muted>
            Ako ih sad nemaš pri ruci, pošalji i bez njih. Javit ćemo ti se prije odobrenja.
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
          <Body muted>
            Do odobrenja ostali dijelovi aplikacije nisu dostupni. Obavijestit ćemo te kad objekt
            bude na karti.
          </Body>
          <SaveError error={error} />
          <Row gap={space.s}>
            <Button title="Natrag" kind="glass" onPress={() => setStep(3)} />
            <Button
              title="Pošalji na pregled"
              loading={busy === "submit"}
              onPress={() => void submit()}
            />
          </Row>
        </>
      )}
    </Screen>
  );
}
