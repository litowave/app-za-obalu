import type { BusinessCategory, BusinessPlan } from "@obala/db";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { ItemForm } from "@/components/ItemForm";
import { LocationPicker, PRECISE_ZOOM } from "@/components/location/LocationPicker";
import type { PickedLocation } from "@/components/location/mapHtml";
import {
  Body,
  Button,
  Chip,
  ErrorText,
  Field,
  Label,
  Row,
  Screen,
  space,
  Title,
} from "@/components/ui";
import { useBusiness } from "@/lib/business";
import { CATEGORIES } from "@/lib/categories";
import { createItemType } from "@/lib/items";
import { errorMessage, supabase } from "@/lib/supabase";

const PLAN_CHOICES: { key: BusinessPlan; label: string; text: string }[] = [
  {
    key: "notebook",
    label: "Bilježnica",
    text: "Svaka ležaljka i cabana na dlanu: prodaja, rezervacije i blagajna.",
  },
  {
    key: "counter",
    label: "Promet",
    text: "Samo brojiš prodane ulaznice ili usluge, npr. aquapark ili masaža.",
  },
  { key: "map", label: "Samo karta", text: "Besplatno: lokacija, opis i QR kod, bez bilježnice." },
];

/** Plaža i najam po komadu idu u bilježnicu, ulaznice i usluge u brojanje. */
function planFor(category: BusinessCategory): BusinessPlan {
  return category === "beach" || category === "watersports" ? "notebook" : "counter";
}

/**
 * Tri koraka (specifikacija 4.1 I1): objekt, lokacija, prva ponuda. Isti čarobnjak otvara
 * i novu poslovnicu (Postavke > Dodaj poslovnicu), uz mogućnost kopiranja predmeta.
 */
export default function Carobnjak() {
  const router = useRouter();
  const { refresh, setActive, memberships } = useBusiness();
  const owned = memberships.filter((m) => m.role === "owner" && !m.business.is_demo);
  const isNewBranch = memberships.length > 0;
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<BusinessCategory>("beach");
  const [plan, setPlan] = useState<BusinessPlan>("notebook");
  const [planTouched, setPlanTouched] = useState(false);
  const [place, setPlace] = useState("");
  const [coords, setCoords] = useState<PickedLocation | null>(null);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finish() {
    await refresh();
    router.replace("/");
  }

  async function createBusiness() {
    if (!coords) return;
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabase
      .from("businesses")
      .insert({
        name: name.trim(),
        category,
        plan,
        place: place.trim() || null,
        location: `SRID=4326;POINT(${coords.lng} ${coords.lat})`,
      } as never)
      .select("id")
      .single();
    setBusy(false);
    if (e) {
      setError(errorMessage(e));
      return;
    }
    setBusinessId(data.id);
    setActive(data.id);
    if (plan === "map") {
      await finish();
      return;
    }
    setStep(3);
  }

  async function copyFrom(fromId: string) {
    if (!businessId) return;
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.rpc("copy_item_types", {
      p_from: fromId,
      p_to: businessId,
    });
    setBusy(false);
    if (e) {
      setError(errorMessage(e));
      return;
    }
    await finish();
  }

  return (
    <Screen>
      {isNewBranch && step < 3 ? (
        <Button title="‹ Odustani" kind="text" onPress={() => router.replace("/")} />
      ) : null}
      <Body muted>Korak {step} od 3</Body>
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
            placeholder={
              isNewBranch ? "npr. Primošten Cabana, plaža Raduča" : "npr. Primošten Cabana"
            }
          />
          <View>
            <Label>Što nudiš</Label>
            <Row>
              {CATEGORIES.map((c) => (
                <Chip
                  key={c.key}
                  label={c.label}
                  selected={category === c.key}
                  onPress={() => {
                    setCategory(c.key);
                    if (!planTouched) setPlan(planFor(c.key));
                  }}
                />
              ))}
            </Row>
          </View>
          <View>
            <Label>Kako ćeš bilježiti</Label>
            <Row>
              {PLAN_CHOICES.map((p) => (
                <Chip
                  key={p.key}
                  label={p.label}
                  selected={plan === p.key}
                  onPress={() => {
                    setPlan(p.key);
                    setPlanTouched(true);
                  }}
                />
              ))}
            </Row>
            <Body muted>{PLAN_CHOICES.find((p) => p.key === plan)?.text}</Body>
          </View>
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
          <ErrorText>{error}</ErrorText>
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

      {step === 3 && businessId ? (
        <>
          <Title>Prva ponuda</Title>
          {owned.length > 0 ? (
            <View style={{ gap: space.s }}>
              <Body>
                Iste predmete i cijene kao u drugoj poslovnici? Kopiraj ih jednim dodirom.
              </Body>
              <Row>
                {owned.map((m) => (
                  <Button
                    key={m.business.id}
                    title={`Kopiraj iz: ${m.business.name}`}
                    kind="glass"
                    loading={busy}
                    onPress={() => void copyFrom(m.business.id)}
                  />
                ))}
              </Row>
              <Body muted>Ili dodaj nove:</Body>
            </View>
          ) : null}
          <Body>
            {plan === "counter"
              ? "Odaberi što prodaješ, npr. Aquapark (ulaznice) ili Ulaznice ili usluge. Bilježit ćeš samo koliko si prodao."
              : "Odaberi što iznajmljuješ. Sustav sam numerira, a svaku oznaku možeš promijeniti."}
          </Body>
          <ErrorText>{error}</ErrorText>
          <ItemForm
            businessId={businessId}
            saveLabel={(n) => `Spremi ${n} kom i otvori bilježnicu`}
            onSave={async (input) => {
              await createItemType(input);
              await finish();
            }}
          />
          <Button title="Preskoči, dodat ću kasnije" kind="text" onPress={() => void finish()} />
        </>
      ) : null}
    </Screen>
  );
}
