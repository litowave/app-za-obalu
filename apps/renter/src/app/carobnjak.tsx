import type { BusinessCategory, BusinessPlan } from "@obala/db";
import * as Crypto from "expo-crypto";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { CategoryPicker } from "@/components/CategoryPicker";
import { LocationPicker, PRECISE_ZOOM } from "@/components/location/LocationPicker";
import type { PickedLocation } from "@/components/location/mapHtml";
import { PlanPicker } from "@/components/PlanPicker";
import { SaveError } from "@/components/SaveError";
import { Body, Button, ErrorText, Field, Label, Row, Screen, space, Title } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useBusiness } from "@/lib/business";
import { PAID_PLANS } from "@/lib/plans";
import { saveErrorMessage, sessionProblem, supabase } from "@/lib/supabase";

/** Najam po komadu (ležaljke, cabane, vodeni sportovi) idu u bilježnicu, ulaznice i usluge u brojanje. */
function planFor(category: BusinessCategory): BusinessPlan {
  if (!PAID_PLANS) return "map";
  return category === "beach" || category === "watersports" ? "notebook" : "counter";
}

/** Nedovršen prvi objekt, spremljen uz korisnički račun (vrijedi i na drugom uređaju). */
interface WizardDraft {
  step: 1 | 2;
  name: string;
  category: BusinessCategory;
  plan: BusinessPlan;
  planTouched: boolean;
  pastImport?: boolean;
  place: string;
  coords: PickedLocation | null;
}

/**
 * Prva dva od četiri koraka: objekt i lokacija. Ponuda i slanje na pregled su u pregled.tsx.
 * Isti čarobnjak otvara i novu poslovnicu (Postavke > Dodaj poslovnicu).
 */
export default function Carobnjak() {
  const router = useRouter();
  const { refresh, setActive, memberships } = useBusiness();
  const isNewBranch = memberships.length > 0;
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<BusinessCategory>("beach");
  const [plan, setPlan] = useState<BusinessPlan>(PAID_PLANS ? "notebook" : "map");
  const [planTouched, setPlanTouched] = useState(false);
  const [pastImport, setPastImport] = useState(false);
  const [place, setPlace] = useState("");
  const [coords, setCoords] = useState<PickedLocation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { session } = useAuth();
  const restored = useRef(false);

  // Prvi objekt: vrati ono što je korisnik zadnje upisao, i nakon odjave ili na drugom uređaju.
  useEffect(() => {
    if (restored.current || isNewBranch || !session) return;
    restored.current = true;
    const d = session.user.user_metadata?.wizard_draft as WizardDraft | undefined;
    if (!d) return;
    setStep(d.step === 2 ? 2 : 1);
    setName(d.name ?? "");
    setCategory(d.category ?? "beach");
    setPlan(PAID_PLANS ? (d.plan ?? "notebook") : "map");
    setPlanTouched(!!d.planTouched);
    setPastImport(!!d.pastImport);
    setPlace(d.place ?? "");
    setCoords(d.coords ?? null);
  }, [isNewBranch, session]);

  const draft: WizardDraft | null = !isNewBranch
    ? { step: step === 2 ? 2 : 1, name, category, plan, planTouched, pastImport, place, coords }
    : null;
  const draftJson = draft ? JSON.stringify(draft) : null;

  // Sprema se sam, sekundu nakon zadnje promjene.
  useEffect(() => {
    if (!draftJson || !restored.current || session?.user.is_anonymous) return;
    const t = setTimeout(() => {
      void supabase.auth.updateUser({ data: { wizard_draft: JSON.parse(draftJson) } });
    }, 1000);
    return () => clearTimeout(t);
  }, [draftJson, session?.user.is_anonymous]);

  async function createBusiness() {
    if (!coords) return;
    setBusy(true);
    setError(null);
    const lost = await sessionProblem();
    if (lost) {
      setBusy(false);
      setError(lost);
      return;
    }
    // Id dajemo sami i ne čitamo red natrag: baza ga pri upisu još ne vidi kao naš
    // (članstvo vlasnika nastaje tek nakon upisa), pa bi čitanje palo na pravima.
    const id = Crypto.randomUUID();
    const { error: e } = await supabase.from("businesses").insert({
      id,
      name: name.trim(),
      category,
      plan,
      place: place.trim() || null,
      location: `SRID=4326;POINT(${coords.lng} ${coords.lat})`,
    } as never);
    if (e) {
      setError(await saveErrorMessage(e));
      setBusy(false);
      return;
    }
    setBusy(false);
    if (plan === "notebook" && pastImport) {
      await supabase.rpc("add_past_import", { p_business_id: id });
    }
    setActive(id);
    if (!isNewBranch) void supabase.auth.updateUser({ data: { wizard_draft: null } });
    await refresh();
    // Ponuda i slanje na pregled (bez toga objekt nije na karti ni bilježnica otvorena).
    router.replace({ pathname: "/pregled", params: { id } });
  }

  return (
    <Screen>
      {isNewBranch ? (
        <Button title="‹ Odustani" kind="text" onPress={() => router.replace("/")} />
      ) : null}
      <Body muted>
        Korak {step} od 4{!isNewBranch ? ". Sve se sprema samo, možeš nastaviti kasnije." : ""}
      </Body>
      {step === 1 ? (
        <>
          <Title>{isNewBranch ? "Nova poslovnica" : "Tvoj objekt"}</Title>
          {isNewBranch ? (
            <Body>
              Nova lokacija s vlastitim mjestom na karti, predmetima, djelatnicima i blagajnom.
            </Body>
          ) : null}
          <Field
            label="Naziv"
            value={name}
            onChangeText={setName}
            placeholder={isNewBranch ? "npr. Primošten Cabana, Raduča" : "npr. Primošten Cabana"}
          />
          <CategoryPicker
            value={category}
            onChange={(c) => {
              setCategory(c);
              if (!planTouched) setPlan(planFor(c));
            }}
          />
          {PAID_PLANS ? (
            <View style={{ gap: space.s }}>
              <Label>Paket</Label>
              <PlanPicker
                value={plan}
                onChange={(p) => {
                  setPlan(p);
                  setPlanTouched(true);
                  if (p !== "notebook") setPastImport(false);
                }}
                addon={plan === "notebook" && pastImport}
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
          <ErrorText>{error}</ErrorText>
          <Button
            title="Dalje"
            block
            disabled={name.trim().length < 2}
            onPress={() => setStep(2)}
          />
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Title>Gdje si na karti</Title>
          <Body>
            Ovdje će te turisti vidjeti. Ako si sada na lokaciji, dodirni "Koristi moju trenutnu
            lokaciju". Kasnije je možeš promijeniti u postavkama.
          </Body>
          <LocationPicker initial={coords} onChange={setCoords} />
          <SaveError error={error} />
          <Row gap={space.s}>
            <Button title="Natrag" kind="glass" onPress={() => setStep(1)} />
            <Button
              title="Dalje"
              disabled={!coords || coords.zoom < PRECISE_ZOOM}
              loading={busy}
              onPress={createBusiness}
            />
          </Row>
        </>
      ) : null}
    </Screen>
  );
}
