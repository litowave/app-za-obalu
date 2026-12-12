import type { PublicBusiness } from "@obala/db";
import { supabase } from "./supabase";

/**
 * Tekstovi koje je iznajmljivač sam upisao (opis, napomena, nazivi predmeta i dijelova dana)
 * prevode se pri spremanju i čuvaju u text_translations. Ovdje se dohvaćaju za jezik gosta.
 * Ako prijevoda još nema, ostaje original.
 */
export async function loadTranslations(
  locale: string,
  sources: (string | null | undefined)[],
): Promise<(s: string) => string> {
  const wanted = [...new Set(sources.map((s) => s?.trim()).filter((s): s is string => !!s))];
  if (locale === "hr" || wanted.length === 0) return (s) => s;
  const { data } = await supabase()
    .from("text_translations")
    .select("source, text")
    .eq("locale", locale)
    .in("source", wanted);
  const map = new Map((data ?? []).map((r) => [r.source, r.text]));
  return (s) => map.get(s.trim()) ?? s;
}

/** Objekt s prevedenim tekstovima za jezik gosta. */
export async function translateBusiness(
  b: PublicBusiness,
  locale: string,
): Promise<PublicBusiness> {
  const tr = await loadTranslations(locale, [
    b.description,
    b.reservation_note,
    ...b.offers.flatMap((o) => [
      o.name,
      o.description,
      o.price_label,
      ...o.slots.map((s) => s.name),
    ]),
  ]);
  return {
    ...b,
    description: b.description ? tr(b.description) : b.description,
    reservation_note: b.reservation_note ? tr(b.reservation_note) : b.reservation_note,
    offers: b.offers.map((o) => ({
      ...o,
      name: tr(o.name),
      description: o.description ? tr(o.description) : o.description,
      price_label: o.price_label ? tr(o.price_label) : o.price_label,
      slots: o.slots.map((s) => ({ ...s, name: tr(s.name) })),
    })),
  };
}
