import { supabase } from "./supabase";

/**
 * Nakon spremanja javnih tekstova (opis, napomena, predmeti, dijelovi dana) zatraži prijevod
 * na engleski, njemački i talijanski za kartu. Ne čeka se i ne javlja greška: ako prijevod
 * ne uspije, karta prikazuje original, a sljedeće spremanje pokuša ponovno.
 */
export function requestTranslation(businessId: string | null | undefined) {
  if (!businessId) return;
  void supabase.functions
    .invoke("translate-business", { body: { business_id: businessId } })
    .catch(() => undefined);
}
