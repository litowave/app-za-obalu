import * as Location from "expo-location";
import { useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Body, Button, ErrorText, space } from "../ui";
import { MapFrame, type MapFrameHandle } from "./MapFrame";
import { type LocationPickerProps, mapHtml } from "./mapHtml";

/** Od ove razine pribadača pada na pravu plažu, a ne samo u pravo mjesto. */
export const PRECISE_ZOOM = 15;

/**
 * Odabir lokacije objekta: dodir na kartu zabija pribadaču, zadržan prst na njoj je pomiče.
 * Ili "Koristi moju trenutnu lokaciju" dok stoji na objektu.
 */
export function LocationPicker({
  initial,
  onChange,
  height = 320,
  locked = false,
}: LocationPickerProps) {
  // HTML se slaže samo jednom, inače bi se karta ponovno učitala pri svakoj promjeni.
  // biome-ignore lint/correctness/useExhaustiveDependencies: početna lokacija vrijedi samo pri otvaranju
  const html = useMemo(() => mapHtml(initial), []);
  const frame = useRef<MapFrameHandle>(null);
  // Razina karte kad je pribadača zabijena; null dok je nema.
  const [zoom, setZoom] = useState<number | null>(initial ? 16 : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function locateMe() {
    setBusy(true);
    setError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        setError("Bez dozvole za lokaciju dodirni kartu na mjestu svog objekta.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      frame.current?.setCenter(pos.coords.latitude, pos.coords.longitude);
    } catch {
      setError("Lokacija trenutno nije dostupna. Dodirni kartu na mjestu svog objekta.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space.s }}>
      <View>
        <MapFrame
          ref={frame}
          html={html}
          height={height}
          onMessage={(m) => {
            if (m.type === "pick") {
              const p = { lat: Number(m.lat), lng: Number(m.lng), zoom: Number(m.zoom) };
              setZoom(p.zoom);
              onChange(p);
            } else if (m.type === "error") {
              setError("Karta se nije učitala. Provjeri vezu ili koristi svoju lokaciju.");
            }
          }}
        />
        {locked ? (
          // Prozirni sloj preko karte: dodir i pomicanje idu stranici, a ne karti.
          <View style={[StyleSheet.absoluteFill, { borderRadius: 18 }]} pointerEvents="auto" />
        ) : null}
      </View>
      {locked ? null : (
        <>
          <Body muted>
            {zoom == null
              ? "Približi kartu i dodirni mjesto svog objekta."
              : zoom < PRECISE_ZOOM
                ? "Približi kartu, zadrži prst na pribadači i povuci je točno na svoj objekt."
                : "Pribadača je zabijena. Da je pomakneš, zadrži prst na njoj i povuci."}
          </Body>
          <Button
            title="Koristi moju trenutnu lokaciju"
            kind="glass"
            onPress={() => void locateMe()}
            loading={busy}
            block
          />
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}
