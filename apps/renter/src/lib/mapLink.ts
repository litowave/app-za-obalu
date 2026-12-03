import type { Business } from "@obala/db";
import { Linking, Platform } from "react-native";

const MAP_ORIGIN = process.env.EXPO_PUBLIC_MAP_URL ?? "https://map.litowave.hr";

/** Je li objekt trenutno vidljiv turistima na karti. */
export function isOnMap(b: Pick<Business, "is_published" | "approved_at" | "is_demo">): boolean {
  return b.is_published && !!b.approved_at && !b.is_demo;
}

/** Otvara kartu za turiste na objektu; ako je na karti, odmah s otvorenom karticom objekta. */
export function openOnMap(b: Business) {
  const params = new URLSearchParams();
  if (b.lat != null && b.lng != null) {
    params.set("lat", String(b.lat));
    params.set("lng", String(b.lng));
  }
  if (isOnMap(b)) params.set("objekt", b.id);
  const url = `${MAP_ORIGIN}/hr/karta?${params.toString()}`;
  if (Platform.OS === "web") window.open(url, "_blank", "noopener");
  else void Linking.openURL(url);
}
