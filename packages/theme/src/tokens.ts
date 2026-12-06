/**
 * Lito tema "staklo i more": prozirni stakleni gumbi i kartice, ispod njih nježno morsko
 * svjetlo (tirkiz, plavo nebo, morska pjena) na toploj bijeloj. Glavna radnja je tamni petrolej.
 * Roza i narančasta ostaju samo u logotipu. Odabrano 6.12.2026.
 * (usporedba: https://claude.ai/artifact/XHxXMBC5jxnTVKqxQo4X7v, smjer B).
 * Ključevi surfaceSea/seaLight i button* zadržani su zbog postojećeg koda; button* su
 * neprozirne zamjene stakla (za kontrast i mjesta bez zamućenja).
 */

import type { CrowdLevel } from "./crowd-level";

export const color = {
  /** Pozadina ispod morskog svjetla. */
  background: "#F6F5F3",
  /** Neprozirne plohe (donji list, polja za unos). */
  surface: "#FFFFFF",
  /** Tanki rub neprozirnih ploha. */
  border: "#E3ECEC",
  /** Blaga morska ploha (pločice, sekcije). */
  surfaceSea: "#EEF6F6",
  seaLight: "#D7ECEB",

  /** Glavni tekst. */
  text: "#262B28",
  /** Opisi, oznake, sporedni tekst. */
  textMuted: "#646B67",
  /** Poveznice i naglašen tekst. */
  link: "#1E3A3E",

  /** Glavni gumb (Spremi, Prodaj): tamni petrolej, bijeli tekst. */
  primary: "#1E3A3E",
  primaryText: "#FFFFFF",

  /** Stakleni gumb i slobodno mjesto (neprozirna zamjena), rub i tekst. */
  buttonTop: "#FBFCFC",
  buttonBottom: "#E4F0F0",
  buttonEdge: "#CFE3E3",
  buttonText: "#262B28",

  /** Utisnuto i zasivljeno (prodano mjesto). */
  pressed: "#E9EBEA",
  pressedText: "#646B67",

  focus: "#5FAFB1",
} as const;

/** Staklo: prozirna bijela, zamućenje onoga ispod i svijetli rub (web). */
export const glass = {
  button: "rgba(210, 232, 234, 0.18)",
  /** Svjetlo uz donji rub iznutra + blaga bijela ploha (kao debela staklena pločica). */
  buttonGradient:
    "radial-gradient(70% 55% at 50% 100%, rgba(255, 255, 255, 1), rgba(255, 255, 255, 0) 72%), linear-gradient(180deg, rgba(255, 255, 255, 0.28), rgba(150, 195, 200, 0.22))",
  primaryGradient:
    "radial-gradient(70% 55% at 50% 100%, rgba(170, 225, 228, 0.65), rgba(170, 225, 228, 0) 70%), linear-gradient(180deg, rgba(60, 100, 105, 0.35), rgba(30, 58, 62, 0))",
  buttonBlur: "blur(12px) saturate(200%)",
  card: "rgba(255, 255, 255, 0.38)",
  cardBlur: "blur(22px) saturate(160%)",
  edge: "rgba(255, 255, 255, 0.92)",
  primary: "rgba(30, 58, 62, 0.78)",
  primaryEdge: "rgba(255, 255, 255, 0.55)",
  sold: "rgba(110, 118, 114, 0.14)",
  bar: "rgba(255, 255, 255, 0.6)",
  /** Nježno morsko svjetlo ispod cijele aplikacije. */
  seaGlow:
    "radial-gradient(460px 420px at 92% 2%, rgba(95, 190, 198, 0.6), transparent 70%), radial-gradient(520px 460px at -5% 48%, rgba(125, 180, 230, 0.5), transparent 70%), radial-gradient(520px 460px at 105% 102%, rgba(140, 210, 185, 0.62), transparent 70%)",
} as const;

/** Sjene stakla (CSS box-shadow, radi i u React Nativeu 0.76+). */
export const shadow = {
  raised:
    "inset 0 1px 0 rgba(255, 255, 255, 0.95), inset 0 -3px 8px rgba(255, 255, 255, 0.55), 18px 22px 24px -12px rgba(30, 60, 70, 0.32), 0 2px 4px rgba(30, 50, 55, 0.06)",
  primary:
    "inset 0 1px 0 rgba(255, 255, 255, 0.45), inset 0 -3px 10px rgba(170, 225, 228, 0.45), 18px 22px 26px -12px rgba(20, 45, 50, 0.45), 0 2px 4px rgba(20, 40, 45, 0.12)",
  pressed: "inset 0 2px 6px rgba(30, 40, 40, 0.12)",
  card: "inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 18px 36px -18px rgba(30, 40, 40, 0.25)",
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
  no_data: "#D3DCDC",
  empty: "#CFE7E6",
  few: "#9DD0CF",
  moderate: "#5FAFB1",
  busy: "#2F7F86",
  full: "#1E3A3E",
};

/** Grafovi u izvještaju: ljestvica iste boje. Uz grafove uvijek legenda i prikaz kao tablica. */
export const chart = ["#1E3A3E", "#2F7F86", "#5FAFB1", "#A9D8D7"] as const;

/** Toplinska karta po satima (manje → više). */
export const heat = ["#EEF6F6", "#CFE7E6", "#9DD0CF", "#5FAFB1", "#2F7F86"] as const;

/** Način za jako sunce: obrubi i malo jače iste boje. */
export const sun = {
  border: "#1E3A3E",
  free: "#DDEFEE",
  freeText: "#10282B",
  sold: "#D6DADA",
  soldBorder: "#3E4A4B",
  soldText: "#263032",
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

export const radius = { s: 12, button: 14, m: 20, l: 28, pill: 999 } as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 } as const;

/** Najmanja visina gumba i mjesta u mreži, da se lako pogode prstom. */
export const touch = { button: 48, unit: 56 } as const;

/** Stakleni gumbi nemaju donji rub; pritisnut gumb se malo smanji. */
export const depth = { raised: 0, pressedOffset: 1, pressedScale: 0.97 } as const;
