import type { BusinessPlan } from "@obala/db";

export interface PlanInfo {
  key: BusinessPlan;
  label: string;
  /** Kratko o cijeni, vidi se uz naziv paketa. */
  price: string;
  /** Cijena u cijelosti, ispod opisa (prazno za besplatni paket). */
  priceDetail?: string;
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
    text: "Tvoj objekt na karti za turiste: lokacija, opis, ponuda i QR kod u apartmanima.",
  },
  {
    key: "counter",
    label: "Promet",
    price: "25 € / sezona",
    priceDetail: "Sezona 2027.: uvodna cijena 25 € (inače 49 €).",
    text: "Za aquapark, masažu i usluge: bilježiš broj prodanih ulaznica. Blagajna, izvještaj za sezonu i gužva na karti. Karta uključena.",
  },
  {
    key: "notebook",
    label: "Bilježnica",
    price: "49 € / sezona",
    priceDetail: "Sezona 2027.: uvodna cijena 49 € (inače 99 €), bez obzira na broj predmeta.",
    text: "Za najam po komadu (ležaljke, cabane, pedaline): prodaja, rezervacije, pregled blagajne i izvještaji, s unosom prošlih godina (ručno, učitavanjem slike, PDF-a ili Excel tablice). Karta uključena.",
  },
];

/**
 * Dodatak uz Bilježnicu (odluka 3. 12. 2026.): unos prošlih godina sa slika ili PDF-a (AI).
 * Jednokratno, u sezoni kad se uvozi. Ručni unos i Excel su u Bilježnici bez doplate.
 */
export const PAST_IMPORT_ADDON =
  "Bilježnica + unos prošlih godina sa slika ili PDF-a: 19 € jednokratno uz cijenu Bilježnice.";

/** Dok naplata nije uključena, sve radi besplatno. */
export const PRICING_NOTE = `Naplata kreće sa sezonom 2027. Do tada svi paketi rade besplatno. Svaka dodatna lokacija (poslovnica) plaća pola cijene. ${PAST_IMPORT_ADDON}`;
