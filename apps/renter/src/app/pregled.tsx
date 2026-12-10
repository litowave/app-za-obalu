import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { ItemForm } from "@/components/ItemForm";
import { Body, Button, Card, ErrorText, Field, Row, Screen, space, Title } from "@/components/ui";
import { useAdmin } from "@/lib/admin";
import { useAuth } from "@/lib/auth";
import { useBusiness } from "@/lib/business";
import { createItemType } from "@/lib/items";
import { oibValid } from "@/lib/oib";
import { PLANS, planFeatures } from "@/lib/plans";
import { awaitsApproval } from "@/lib/review";
import { errorMessage, supabase } from "@/lib/supabase";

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
  const [step, setStep] = useState<3 | 4>(3);
  const [company, setCompany] = useState<Company>(EMPTY);
  const [savedCompany, setSavedCompany] = useState<Company>(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  const planLabel = PLANS.find((p) => p.key === b.plan)?.label ?? "";

  async function copyFrom(fromId: string) {
    if (!b) return;
    setBusy("copy");
    setError(null);
    const { error: e } = await supabase.rpc("copy_item_types", { p_from: fromId, p_to: b.id });
    setBusy(null);
    if (e) {
      setError(errorMessage(e));
      return;
    }
    await loadItems();
  }

  async function submit() {
    if (!b || !userId) return;
    const name = company.name.trim();
    const oib = company.oib.replace(/\s/g, "");
    const address = company.address.trim();
    if (name.length < 2 || address.length < 5) {
      setError("Upiši naziv obrta ili tvrtke i adresu sjedišta.");
      return;
    }
    if (!oibValid(oib)) {
      setError("OIB nije ispravan. Provjeri 11 znamenki.");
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
        .update({ company_name: name, company_oib: oib, company_address: address })
        .eq("id", userId);
      if (e) {
        setBusy(null);
        setError(errorMessage(e));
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
      setError(errorMessage(e));
      return;
    }
    await refresh();
    setBusy(null);
  }

  async function checkAgain() {
    setBusy("check");
    await refresh();
    setBusy(null);
  }

  if (submitted || !isOwner) {
    return (
      <Screen>
        <Title>{submitted ? "Poslano na pregled" : "Objekt još nije odobren"}</Title>
        <Body>
          {submitted
            ? `${b.name} čeka odobrenje. Provjeravamo lokaciju, ponudu i podatke o obrtu. Nakon odobrenja objekt je na karti, a bilježnica ti se otvara.`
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
        {hasOther ? (
          <Button title="Natrag u bilježnicu" kind="text" onPress={() => router.replace("/")} />
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen>
      <Body muted>Korak {step} od 4</Body>
      {step === 3 ? (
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
          <ErrorText>{error}</ErrorText>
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
          <Button
            title="Dalje"
            block
            disabled={!items || items.length === 0}
            onPress={() => {
              setError(null);
              setStep(4);
            }}
          />
          {!items || items.length === 0 ? (
            <Body muted>Za nastavak dodaj barem jednu vrstu ponude.</Body>
          ) : null}
        </>
      ) : (
        <>
          <Title>Pošalji na pregled</Title>
          <Body>
            Prije nego što se objekt pojavi na karti, provjeravamo podatke. Podatke o obrtu turisti
            ne vide, trebaju za račun i vrijede za sve tvoje poslovnice.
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
          <ErrorText>{error}</ErrorText>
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
