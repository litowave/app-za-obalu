import { createClient } from "@obala/db";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const isConfigured = url !== "" && anonKey !== "";

export const supabase = createClient(url || "http://127.0.0.1:54321", anonKey || "missing", {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    // Na webu poveznica za prijavu vraća token u adresi; na mobitelu ga čitamo sami (lib/auth.tsx).
    detectSessionInUrl: Platform.OS === "web",
  },
});

/** Poruka iz baze je već na hrvatskom; mrežne greške prevodimo. */
export function errorMessage(error: unknown): string {
  const e = error as { message?: string; code?: string } | null;
  const msg = e?.message ?? "";
  if (/Failed to fetch|Network request failed|NetworkError/i.test(msg)) {
    return "Nema veze s poslužiteljem. Pokušaj ponovno kad bude signala.";
  }
  if (/Invalid login credentials/i.test(msg)) return "Pogrešan e-mail ili lozinka.";
  if (/User already registered/i.test(msg)) return "Taj e-mail već ima račun. Prijavi se.";
  if (/Password should be at least/i.test(msg)) return "Lozinka mora imati barem 6 znakova.";
  if (/Email not confirmed/i.test(msg)) return "Potvrdi e-mail preko poveznice koju smo poslali.";
  if (e?.code === "23P01") return "To mjesto je u međuvremenu zauzeto.";
  if (e?.code === "42501") return "Za to nemaš ovlasti. Pitaj vlasnika objekta.";
  return msg || "Nešto nije u redu. Pokušaj ponovno.";
}

export const SESSION_EXPIRED = "Prijava je istekla. Prijavi se ponovno pa nastavi.";

/**
 * Prije spremanja: vrati poruku ako prijava više ne vrijedi (getSession sam osvježi istekli
 * token). Bez toga bi zahtjev otišao kao neprijavljen i baza bi javila da nema ovlasti.
 */
export async function sessionProblem(): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  if (error && isNetworkError(error)) return null;
  return data.session ? null : SESSION_EXPIRED;
}

/** Kao errorMessage, ali "nemaš ovlasti" zbog nevažeće prijave prepoznaje kao isteklu prijavu. */
export async function saveErrorMessage(error: unknown): Promise<string> {
  const code = (error as { code?: string } | null)?.code;
  if (code === "28000") return SESSION_EXPIRED;
  if (code === "42501") {
    const { error: e } = await supabase.auth.getUser();
    if (e && !isNetworkError(e)) return SESSION_EXPIRED;
  }
  return errorMessage(error);
}

/**
 * Odjava. Ako poslužitelj odbije ili nema veze (npr. istekla prijava), odjavi barem ovaj
 * uređaj, da gumb Odjava nikad ne ostane bez učinka.
 */
export async function signOut() {
  const { error } = await supabase.auth.signOut().catch((e: unknown) => ({ error: e }));
  if (error) await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
}

/** Odjava samo na ovom uređaju, da se korisnik prijavi ponovno (Gate otvara prijavu). */
export function signInAgain() {
  void supabase.auth.signOut({ scope: "local" });
}

/** Je li greška zbog veze (pa promjenu treba pokušati kasnije), a ne zbog pravila u bazi. */
export function isNetworkError(error: unknown): boolean {
  const msg = (error as { message?: string } | null)?.message ?? "";
  return /Failed to fetch|Network request failed|NetworkError|timeout|fetch failed/i.test(msg);
}
