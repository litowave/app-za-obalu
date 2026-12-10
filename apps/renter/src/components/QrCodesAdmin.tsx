import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { LocationPicker, PRECISE_ZOOM } from "@/components/location/LocationPicker";
import type { PickedLocation } from "@/components/location/mapHtml";
import { newQrCode, qrSticker, qrSvg, qrUrl } from "@/lib/qr";
import { errorMessage, supabase } from "@/lib/supabase";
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
  SectionHeading,
  space,
} from "./ui";

type Kind = "accommodation" | "public_place";

interface QrRow {
  code: string;
  kind: Kind;
  name: string;
  place: string | null;
  contact: string | null;
  is_active: boolean;
  created_at: string;
}

const KIND_LABEL: Record<Kind, string> = {
  accommodation: "Smještaj",
  public_place: "Javno mjesto",
};

/** Preuzimanje datoteke u pregledniku (aplikacija je samo web). */
function download(name: string, svg: string) {
  if (Platform.OS !== "web") return;
  const blob = new Blob([svg], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * QR kodovi za apartmane i javna mjesta (samo administrator). Kod vodi na kartu s ponudom
 * oko te lokacije; svako skeniranje se broji, bez podataka o gostu.
 */
export function QrCodesAdmin() {
  const [rows, setRows] = useState<QrRow[]>([]);
  const [scans, setScans] = useState<Record<string, { all: number; month: number }>>({});
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<Kind>("accommodation");
  const [name, setName] = useState("");
  const [place, setPlace] = useState("");
  const [contact, setContact] = useState("");
  const [coords, setCoords] = useState<PickedLocation | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("qr_codes")
      .select("code, kind, name, place, contact, is_active, created_at")
      .order("created_at", { ascending: false });
    setRows((data ?? []) as QrRow[]);
    const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const { data: sc } = await supabase.from("qr_scans").select("code, scanned_on").limit(50000);
    const counts: Record<string, { all: number; month: number }> = {};
    for (const s of sc ?? []) {
      const c = counts[s.code] ?? { all: 0, month: 0 };
      counts[s.code] = c;
      c.all++;
      if (s.scanned_on >= since) c.month++;
    }
    setScans(counts);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const preview = useMemo(() => (open ? qrSvg(qrUrl(open)) : null), [open]);

  async function create() {
    const n = name.trim();
    if (n.length < 2) return setError("Upiši naziv, npr. Apartmani Marija.");
    if (kind === "accommodation" && (!coords || coords.zoom < PRECISE_ZOOM)) {
      return setError("Približi kartu i stavi pribadaču točno na smještaj.");
    }
    setBusy("create");
    setError(null);
    // Rijetko se dogodi da kod već postoji: tada probaj s novim.
    for (let i = 0; i < 3; i++) {
      const code = newQrCode();
      const { error: e } = await supabase.from("qr_codes").insert({
        code,
        kind,
        name: n,
        place: place.trim() || null,
        contact: contact.trim() || null,
        location: coords ? `SRID=4326;POINT(${coords.lng} ${coords.lat})` : null,
      } as never);
      if (!e) {
        setBusy(null);
        setAdding(false);
        setName("");
        setPlace("");
        setContact("");
        setCoords(null);
        setOpen(code);
        await load();
        return;
      }
      if (e.code !== "23505") {
        setBusy(null);
        return setError(errorMessage(e));
      }
    }
    setBusy(null);
    setError("Kod nije spremljen, pokušaj ponovno.");
  }

  async function toggle(r: QrRow) {
    setBusy(r.code);
    const { error: e } = await supabase
      .from("qr_codes")
      .update({ is_active: !r.is_active })
      .eq("code", r.code);
    setBusy(null);
    if (e) return setError(errorMessage(e));
    await load();
  }

  return (
    <View style={s.block}>
      <SectionHeading>QR kodovi ({rows.length})</SectionHeading>
      <Body muted>
        Naljepnica za apartman ili hotel. Gost skenira i vidi ponudu oko smještaja, na svom jeziku.
        Broji se samo skeniranje, bez podataka o gostu.
      </Body>

      {adding ? (
        <Card style={s.card}>
          <Row>
            {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
              <Chip
                key={k}
                label={KIND_LABEL[k]}
                selected={kind === k}
                onPress={() => setKind(k)}
              />
            ))}
          </Row>
          <Field
            label={kind === "accommodation" ? "Naziv smještaja" : "Naziv mjesta"}
            value={name}
            onChangeText={setName}
            placeholder={
              kind === "accommodation" ? "npr. Apartmani Marija" : "npr. Turistička zajednica"
            }
          />
          <Field label="Mjesto" value={place} onChangeText={setPlace} placeholder="npr. Žaborić" />
          <Field
            label="Kontakt (neobavezno, samo za tebe)"
            value={contact}
            onChangeText={setContact}
            placeholder="ime i broj domaćina"
          />
          <Body muted>
            {kind === "accommodation"
              ? "Lokacija smještaja: gost vidi što je u blizini."
              : "Lokacija (neobavezno)."}
          </Body>
          <LocationPicker initial={null} onChange={setCoords} height={280} />
          <ErrorText>{error}</ErrorText>
          <Row gap={space.s}>
            <Button title="Odustani" kind="glass" onPress={() => setAdding(false)} />
            <Button
              title="Napravi QR kod"
              loading={busy === "create"}
              onPress={() => void create()}
            />
          </Row>
        </Card>
      ) : (
        <Button title="Novi QR kod" kind="glass" onPress={() => setAdding(true)} />
      )}

      {!adding ? <ErrorText>{error}</ErrorText> : null}

      {rows.map((r) => {
        const c = scans[r.code];
        const isOpen = open === r.code;
        return (
          <Card key={r.code} style={s.card}>
            <Text style={s.name}>{r.name}</Text>
            <Body muted>
              {[
                r.place,
                KIND_LABEL[r.kind],
                `${c?.all ?? 0} skeniranja (${c?.month ?? 0} u 30 dana)`,
                r.is_active ? null : "ugašen",
              ]
                .filter(Boolean)
                .join(" · ")}
            </Body>
            {r.contact ? <Body muted>{r.contact}</Body> : null}
            <Text style={s.url} selectable>
              {qrUrl(r.code).replace(/^https?:\/\//, "")}
            </Text>
            {isOpen && preview ? (
              <View style={s.qr}>
                <SvgXml xml={preview} width={180} height={180} />
              </View>
            ) : null}
            <Row gap={space.s}>
              <Button
                title={isOpen ? "Sakrij" : "Prikaži QR"}
                kind="glass"
                onPress={() => setOpen(isOpen ? null : r.code)}
              />
              {Platform.OS === "web" ? (
                <Button
                  title="Naljepnica za ispis"
                  kind="glass"
                  onPress={() =>
                    download(
                      `lito-qr-${r.code}.svg`,
                      qrSticker(r.code, [r.name, r.place].filter(Boolean).join(", ")),
                    )
                  }
                />
              ) : null}
              <Button
                title={r.is_active ? "Ugasi" : "Upali"}
                kind="text"
                loading={busy === r.code}
                onPress={() => void toggle(r)}
              />
            </Row>
          </Card>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  block: { gap: space.m },
  card: { gap: 8 },
  name: { fontFamily: fonts.bodyStrong, fontSize: 16, color: color.text },
  url: { fontFamily: fonts.body, fontSize: 14, color: color.buttonText },
  qr: { alignSelf: "flex-start", padding: 8, backgroundColor: "#FFFFFF", borderRadius: 8 },
});
