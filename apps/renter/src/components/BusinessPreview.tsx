import { formatEur, priceUnitText } from "@obala/core";
import type { PublicBusiness, PublicOffer } from "@obala/db";
import { type ReactNode, useEffect, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { LocationPicker } from "@/components/location/LocationPicker";
import { Body, Button, color, ErrorText, fonts, Label, Subtitle, space } from "@/components/ui";
import { categoryLabel } from "@/lib/categories";
import { errorMessage, supabase } from "@/lib/supabase";

const DAYS = [
  ["mon", "Ponedjeljak"],
  ["tue", "Utorak"],
  ["wed", "Srijeda"],
  ["thu", "Četvrtak"],
  ["fri", "Petak"],
  ["sat", "Subota"],
  ["sun", "Nedjelja"],
] as const;

function offerPrice(o: PublicOffer): string {
  // Bez iznosa: upisani tekst (npr. "na upit") ili napomena da cijene nema.
  if (o.price_cents == null) return o.price_label?.trim() || "cijena nije upisana";
  const minutes =
    !o.price_label?.trim() && o.price_unit === "hour" && o.duration_min && o.duration_min !== 60;
  return `${formatEur(o.price_cents)} / ${minutes ? `${o.duration_min} min` : priceUnitText(o)}`;
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View>
      <Label>{label}</Label>
      {children}
    </View>
  );
}

/** Upisana vrijednost ili jasna napomena da je vlasnik polje ostavio praznim. */
function Value({ children, onPress }: { children: string | null; onPress?: () => void }) {
  if (!children?.trim()) return <Body muted>Nije upisano</Body>;
  return (
    <Text
      style={[s.value, onPress && s.link]}
      onPress={onPress}
      accessibilityRole={onPress ? "link" : undefined}
      selectable
    >
      {children}
    </Text>
  );
}

/**
 * Cijeli objekt prije odobrenja, s istim podacima koje će turisti vidjeti na karti.
 * Funkcija business_public neodobreni objekt vraća samo članovima i administratoru.
 */
export function BusinessPreview({ slug }: { slug: string }) {
  const [b, setB] = useState<PublicBusiness | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setB(null);
    setError(null);
    void (async () => {
      const { data, error: e } = await supabase.rpc("business_public", { p_slug: slug });
      if (!active) return;
      if (e) setError(errorMessage(e));
      else if (!data) setError("Objekt više nije dostupan.");
      else setB(data as unknown as PublicBusiness);
    })();
    return () => {
      active = false;
    };
  }, [slug]);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!b) return <Body muted>Učitavam…</Body>;

  const hasLocation = b.lat != null && b.lng != null;
  const { phone, website } = b;

  return (
    <View style={{ gap: space.l }}>
      <View>
        <Subtitle>{b.name}</Subtitle>
        <Body muted>{[categoryLabel(b.category), b.place].filter(Boolean).join(" · ")}</Body>
      </View>

      <Section label="Opis">
        <Value>{b.description}</Value>
      </Section>

      <Section label="Lokacija">
        <Value>{b.address}</Value>
        {hasLocation ? (
          <View style={s.map}>
            <LocationPicker
              initial={{ lat: b.lat, lng: b.lng }}
              onChange={() => {}}
              height={220}
              locked
            />
            <Button
              title="Otvori u Google kartama"
              kind="glass"
              block
              onPress={() =>
                void Linking.openURL(
                  `https://www.google.com/maps/search/?api=1&query=${b.lat},${b.lng}`,
                )
              }
            />
          </View>
        ) : (
          <Body muted>Mjesto na karti nije označeno</Body>
        )}
      </Section>

      <Section label="Ponuda i cijene">
        {b.offers.length === 0 ? <Body muted>Nije upisano</Body> : null}
        {b.offers.map((o) => (
          <View key={o.id} style={s.offer}>
            <View style={s.line}>
              <Text style={s.offerName}>{o.name}</Text>
              {o.slots.length === 0 ? <Text style={s.price}>{offerPrice(o)}</Text> : null}
            </View>
            {o.description ? <Body muted>{o.description}</Body> : null}
            {o.slots.map((slot) => (
              <View key={slot.id} style={s.line}>
                <Text style={[s.value, s.grow]}>
                  {slot.name} {slot.starts_at}–{slot.ends_at ?? "zalazak"}
                </Text>
                <Text style={s.price}>
                  {slot.price_cents != null ? formatEur(slot.price_cents) : "cijena nije upisana"}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </Section>

      <Section label="Telefon">
        <Value
          onPress={
            phone ? () => void Linking.openURL(`tel:${phone.replace(/\s/g, "")}`) : undefined
          }
        >
          {phone}
        </Value>
      </Section>

      <Section label="Web">
        <Value
          onPress={
            website
              ? () =>
                  void Linking.openURL(
                    /^https?:\/\//i.test(website) ? website : `https://${website}`,
                  )
              : undefined
          }
        >
          {website}
        </Value>
      </Section>

      {b.opening_hours ? (
        <Section label="Radno vrijeme">
          {DAYS.map(([key, name]) => (
            <View key={key} style={s.line}>
              <Text style={[s.value, s.grow]}>{name}</Text>
              <Text style={s.value}>
                {b.opening_hours?.[key]?.map(([from, to]) => `${from}–${to}`).join(", ") ||
                  "zatvoreno"}
              </Text>
            </View>
          ))}
        </Section>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  value: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: color.text },
  link: { color: color.link },
  map: { gap: space.s, marginTop: space.s },
  offer: { paddingVertical: space.s, borderBottomWidth: 1, borderBottomColor: color.seaLight },
  line: { flexDirection: "row", gap: space.m, justifyContent: "space-between" },
  grow: { flex: 1 },
  offerName: { flex: 1, fontFamily: fonts.bodyStrong, fontSize: 15, color: color.text },
  price: {
    flexShrink: 1,
    textAlign: "right",
    fontFamily: fonts.body,
    fontSize: 15,
    color: color.text,
  },
});
