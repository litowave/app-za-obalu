/**
 * Lito tema: kadulja (topla, prigušena zelena) u nekoliko svjetlina, bijela pozadina.
 * Uz roza i narančastu iz logotipa paše zelena sa sivim podtonom; logo ostaje jedina jaka boja.
 * Gumbi su mat: puna boja, tanka svijetla linija gore i mekana sjena dolje, bez gradijenta.
 * Odabrano 6.12.2026. (usporedba: https://claude.ai/artifact/GqgoEtC9ZXMfaMrSTMksFC).
 * Ključevi surfaceSea/seaLight i button* zadržani su zbog postojećeg koda.
 */

import type { CrowdLevel } from "./crowd-level";

export const color = {
  /** Pozadina ekrana. */
  background: "#FFFFFF",
  /** Kartice i liste. */
  surface: "#FFFFFF",
  /** Tanki rub kartica, da se ne stope s bijelom pozadinom. */
  border: "#E7EBE4",
  /** Blaga ploha (pločice, odabrano, sekcije). */
  surfaceSea: "#F1F4EE",
  seaLight: "#DCE4D7",

  /** Glavni tekst. */
  text: "#2F3A33",
  /** Opisi, oznake, sporedni tekst. */
  textMuted: "#5F6B64",
  /** Poveznice i naglašen tekst. */
  link: "#4F6A4C",

  /** Glavni gumb (Spremi, Prodaj): tamnija kadulja, bijeli tekst. */
  primary: "#617C5C",
  primaryText: "#FFFFFF",

  /** Svijetli gumb i slobodno mjesto: ploha, malo tamnija ploha, rub i tekst. */
  buttonTop: "#E6ECE2",
  buttonBottom: "#C9D5C2",
  buttonEdge: "#AFBFA9",
  buttonText: "#3D5040",

  /** Utisnuto i zasivljeno (prodano mjesto). */
  pressed: "#ECEEEA",
  pressedText: "#5E6862",

  focus: "#8FA58A",
} as const;

/** Mekane sjene mat gumba i kartica (CSS box-shadow, radi i u React Nativeu 0.76+). */
export const shadow = {
  /** Svijetla mat pločica: svijetla linija gore, tanki rub dolje, mekana dvostruka sjena. */
  raised:
    "inset 0 1px 1px rgba(255, 255, 255, 0.8), inset 0 -2px 0 rgba(61, 80, 64, 0.1), 0 1px 1px rgba(40, 55, 40, 0.1), 0 4px 6px -2px rgba(40, 55, 40, 0.12), 0 12px 20px -8px rgba(80, 105, 78, 0.35)",
  /** Tamni glavni gumb, isti oblik sjene. */
  primary:
    "inset 0 1px 0 rgba(255, 255, 255, 0.25), inset 0 -3px 0 rgba(0, 0, 0, 0.12), 0 2px 2px rgba(40, 55, 40, 0.15), 0 6px 10px -3px rgba(40, 55, 40, 0.2), 0 14px 24px -10px rgba(61, 80, 64, 0.55)",
  pressed: "inset 0 1px 3px rgba(40, 55, 40, 0.14)",
  card: "0 1px 2px rgba(40, 55, 40, 0.05), 0 10px 22px -14px rgba(40, 55, 40, 0.2)",
} as const;

/** Logotip ima svoje boje i one se ne koriste drugdje u sučelju. */
export const brand = {
  logoPink: "#FB3869",
  logoOrange: "#FC9D48",
} as const;

/**
 * Stanje mjesta u aplikaciji za iznajmljivače. Samo dvije vrste gumba:
 * slobodno i rezervirano su podignut svijetli gumb (rezervirano ima mali sat),
 * prodano je utisnuto i zasivljeno, s kvačicom.
 */
export type UnitState = "free" | "reserved" | "sold";

export const unitState: Record<
  UnitState,
  { look: "raised" | "pressed"; background: string; text: string; icon: "none" | "clock" | "check" }
> = {
  free: { look: "raised", background: color.buttonTop, text: color.buttonText, icon: "none" },
  reserved: { look: "raised", background: color.buttonTop, text: color.buttonText, icon: "clock" },
  sold: { look: "pressed", background: color.pressed, text: color.pressedText, icon: "check" },
};

/** Gužva za turiste: ista boja, sve tamnija. Uz boju uvijek ide i tekst razine. */
export const crowd: Record<CrowdLevel, string> = {
  no_data: "#D5DAD2",
  empty: "#C9D5C2",
  few: "#A9BBA3",
  moderate: "#849C7F",
  busy: "#5E7A5A",
  full: "#3D5040",
};

/** Grafovi u izvještaju: ljestvica iste boje. Uz grafove uvijek legenda i prikaz kao tablica. */
export const chart = ["#4F6A4C", "#7F977A", "#A9BBA3", "#D3DDCD"] as const;

/** Toplinska karta po satima (manje → više). */
export const heat = ["#EEF2EB", "#D3DDCD", "#B3C3AD", "#8FA58A", "#6F8A6A"] as const;

/** Način za jako sunce: obrubi i malo jače iste boje. */
export const sun = {
  border: "#3D5040",
  free: "#DCE6D6",
  freeText: "#1F2B21",
  sold: "#D3D8D1",
  soldBorder: "#4A524C",
  soldText: "#2C332E",
} as const;

export const font = {
  /** Naslovi i velike brojke. Zaobljen kao slova u logotipu. */
  heading: "Poppins",
  /** Sav ostali tekst. */
  body: "Inter",
  headingStack: '"Poppins", ui-rounded, "Segoe UI", system-ui, sans-serif',
  bodyStack: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
} as const;

/** Veličine u pikselima. */
export const fontSize = {
  label: 12.5,
  body: 15,
  subtitle: 16,
  title: 24,
  number: 30,
} as const;

export const radius = { s: 12, button: 16, m: 18, l: 28, pill: 999 } as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 } as const;

/** Najmanja visina gumba i mjesta u mreži, da se lako pogode prstom. */
export const touch = { button: 48, unit: 56 } as const;

/** Mat gumbi nemaju donji rub; pritisnut gumb se spusti za 1 px. */
export const depth = { raised: 0, pressedOffset: 1 } as const;
