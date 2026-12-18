import type { BusinessPlan } from "@obala/db";

/**
 * Plaćeni paketi (Promet, Bilježnica) i dodaci (odluka 18. 12. 2026.): zasad skriveni. Novi
 * iznajmljivač dodaje samo mjesto na karti, besplatno. Postojeći objekti zadržavaju svoj paket.
 * Vraća se na true kad se naplata ponovno uključi.
 */
export const PAID_PLANS = false;

export interface PlanInfo {
  key: BusinessPlan;
  label: string;
  /** Kratko o cijeni, vidi se uz naziv paketa. */
  price: string;
  /** Ispod opisa: uvodna cijena i prekrižena redovna (prazno za besplatni paket). */
  intro?: { now: string; was: string };
  text: string;
}

/**
 * Paketi po poslovnici (odluka 28. 11. 2026.): karta je besplatna, Promet i Bilježnica
 * plaćaju se po sezoni i uključuju kartu. Cijene 3. 12. 2026.; prva sezona (2027.) upola.
 */
export const PLANS: PlanInfo[] = [
  {
    key: "map",
    label: "Karta",
    price: "Besplatno",
    text: "Tvoj objekt na karti: lokacija, opis i ponuda.",
  },
  {
    key: "counter",
    label: "Promet",
    price: "25 € / sezona",
    intro: { now: "25 €", was: "49 €" },
    text: "Tvoj objekt na karti: lokacija, opis i ponuda + gužva na karti.",
  },
  {
    key: "notebook",
    label: "Bilježnica",
    price: "49 € / sezona",
    intro: { now: "49 €", was: "99 €" },
    text: "Tvoj objekt na karti: lokacija, opis i ponuda, gužva na karti + pregled prometa i izvještaj.",
  },
];

/**
 * Dodatak uz Bilježnicu (odluka 8. 12. 2026.): unos prošlih godina, ručno, iz Excela, sa slika
 * ili PDF-a. 19 € jednokratno, može se dodati u bilo kojem trenutku.
 */
export const PAST_IMPORT = {
  label: "Unos prošlih godina",
  price: "19 € jednokratno",
};

/**
 * Što paket uključuje (odluka 10. 12. 2026., provjera i u bazi): Karta samo profil i ponuda,
 * Promet brojanje, blagajna i izvještaji, Bilježnica sve. Demo objekt ima sve.
 */
export function planFeatures(b: { plan: BusinessPlan; is_demo: boolean }) {
  const all = b.is_demo || b.plan === "notebook";
  const count = all || b.plan === "counter";
  return { count, units: all, reservations: all, reports: count };
}
