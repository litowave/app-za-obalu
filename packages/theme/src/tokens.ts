/**
 * Lito tema "rozo staklo": topla rozo-breskva pozadina s odsjajem, staklene ploče,
 * svijetli zaobljeni gumbi i bakar za glavnu radnju. Odabrano 6.12.2026.
 * (usporedba: https://claude.ai/artifact/1ya7m784YbbtcRKfeRcXqB).
 * Ključevi surfaceSea/seaLight/seaGlow i button* zadržani su zbog postojećeg koda.
 */

import type { CrowdLevel } from "./crowd-level";

export const color = {
  /** Pozadina ispod odsjaja. */
  background: "#F1DDD5",
  /** Neprozirne plohe (donji list, polja za unos). */
  surface: "#FFFFFF",
  /** Tanki rub neprozirnih ploha. */
  border: "#F0DCD4",
  /** Blaga topla ploha (pločice, sekcije). */
  surfaceSea: "#FBEFEA",
  seaLight: "#F3DCD3",

  /** Glavni tekst. */
  text: "#4A3A35",
  /** Opisi, oznake, sporedni tekst. */
  textMuted: "#6E5650",
  /** Poveznice i naglašen tekst. */
  link: "#7A4A30",

  /** Glavni gumb (Spremi, Prodaj): bakar, bijeli tekst. */
  primary: "#965F45",
  primaryText: "#FFFFFF",

  /** Svijetli stakleni gumb i slobodno mjesto (neprozirna zamjena), rub i tekst. */
  buttonTop: "#FFF8F5",
  buttonBottom: "#FAE4DB",
  buttonEdge: "#EBCFC3",
  buttonText: "#4A3A35",

  /** Utisnuto i zasivljeno (prodano mjesto). */
  pressed: "#EBDDD8",
  pressedText: "#6E5650",

  focus: "#C9906F",
} as const;

/** Staklo: prozirna bijela s toplim prijelazom, zamućenje onoga ispod, svijetli rub (web). */
export const glass = {
  button: "rgba(255, 255, 255, 0.6)",
  buttonGradient: "linear-gradient(180deg, rgba(255, 255, 255, 0.92), rgba(250, 228, 219, 0.8))",
  buttonBlur: "blur(14px) saturate(140%)",
  card: "rgba(255, 245, 240, 0.45)",
  cardBlur: "blur(18px) saturate(140%)",
  edge: "rgba(255, 255, 255, 0.8)",
  primary: "#965F45",
  primaryGradient: "linear-gradient(180deg, #B57B5E, #965F45)",
  primaryEdge: "rgba(255, 255, 255, 0.3)",
  sold: "rgba(160, 120, 105, 0.16)",
  bar: "rgba(255, 240, 234, 0.6)",
  /** Topla rozo-breskva pozadina s dijagonalnim odsjajem i daškom hladnog svjetla gore. */
  seaGlow:
    "linear-gradient(115deg, rgba(255, 255, 255, 0) 30%, rgba(255, 255, 255, 0.35) 38%, rgba(255, 255, 255, 0) 46%), linear-gradient(115deg, rgba(255, 255, 255, 0) 58%, rgba(255, 255, 255, 0.22) 63%, rgba(255, 255, 255, 0) 68%), radial-gradient(320px 240px at 15% 0%, rgba(225, 235, 245, 0.7), rgba(225, 235, 245, 0) 70%), linear-gradient(160deg, #F3E1DA 0%, #E8C9BF 55%, #E2BCB1 100%)",
} as const;

/** Sjene (CSS box-shadow, radi i u React Nativeu 0.76+). */
export const shadow = {
  raised:
    "inset 0 1px 0 rgba(255, 255, 255, 1), 0 8px 14px -8px rgba(120, 70, 55, 0.45), 0 2px 3px rgba(120, 70, 55, 0.08)",
  primary:
    "inset 0 1px 0 rgba(255, 255, 255, 0.4), 0 14px 24px -12px rgba(120, 60, 40, 0.6), 0 2px 4px rgba(120, 60, 40, 0.12)",
  pressed: "inset 0 2px 5px rgba(120, 70, 55, 0.2)",
  card: "inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 22px 40px -22px rgba(120, 70, 55, 0.45)",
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
  no_data: "#E6DAD6",
  empty: "#F3D5C8",
  few: "#E6B39E",
  moderate: "#C98A6E",
  busy: "#A86E52",
  full: "#6E4330",
};

/** Grafovi u izvještaju: ljestvica iste boje. Uz grafove uvijek legenda i prikaz kao tablica. */
export const chart = ["#6E4330", "#A86E52", "#D9A58C", "#F0CFC1"] as const;

/** Toplinska karta po satima (manje → više). */
export const heat = ["#FBEFEA", "#F3D5C8", "#E6B39E", "#C98A6E", "#A86E52"] as const;

/** Način za jako sunce: obrubi i malo jače iste boje. */
export const sun = {
  border: "#6E4330",
  free: "#FBE3D8",
  freeText: "#2E1E18",
  sold: "#E2D8D4",
  soldBorder: "#5A4A45",
  soldText: "#332824",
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

export const radius = { s: 12, button: 999, m: 24, l: 28, pill: 999 } as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 } as const;

/** Najmanja visina gumba i mjesta u mreži, da se lako pogode prstom. */
export const touch = { button: 48, unit: 56 } as const;

/** Stakleni gumbi nemaju donji rub; pritisnut gumb se malo smanji. */
export const depth = { raised: 0, pressedOffset: 1, pressedScale: 0.97 } as const;
