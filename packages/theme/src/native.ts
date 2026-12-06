/**
 * Stilovi za React Native (aplikacija za iznajmljivače, radi kao web/PWA). Obični objekti,
 * bez uvoza react-native, pa se mogu ubaciti u StyleSheet.create ili koristiti izravno.
 *
 * Staklo: prozirna bijela s prijelazom, zamućenje onoga ispod (backdropFilter),
 * svijetli rub i meka sjena. backgroundImage i backdropFilter rade na webu;
 * gdje ne rade, ostaje prozirna boja i sjena.
 */

import {
  color,
  depth,
  glass,
  radius,
  shadow,
  sun,
  touch,
  type UnitState,
  unitState,
} from "./tokens";

/** Stakleni gumb: sporedne radnje, slobodno mjesto, odabrana kartica i čip. */
export const raisedSurface = {
  backgroundColor: glass.button,
  backgroundImage: glass.buttonGradient,
  backdropFilter: glass.buttonBlur,
  borderWidth: 1.5,
  borderColor: glass.edge,
  boxShadow: shadow.raised,
} as const;

/** Pritisnuto stanje bilo kojeg gumba. */
export const pressedSurface = {
  transform: [{ scale: depth.pressedScale }],
  boxShadow: shadow.pressed,
} as const;

/** Zamućenje ispod trake (gornja i donja traka). */
export const glassBlur = { backdropFilter: glass.cardBlur } as const;

/** Staklena kartica. */
export const glassCard = {
  backgroundColor: glass.card,
  backdropFilter: glass.cardBlur,
  borderWidth: 1,
  borderColor: "rgba(255, 255, 255, 0.7)",
  boxShadow: shadow.card,
} as const;

const soldBase = {
  backgroundColor: glass.sold,
  borderWidth: 1,
  borderColor: "rgba(255, 255, 255, 0.4)",
  boxShadow: shadow.pressed,
} as const;

export const button = {
  primary: {
    backgroundColor: glass.primary,
    backgroundImage: glass.primaryGradient,
    backdropFilter: glass.buttonBlur,
    borderWidth: 1.5,
    borderColor: glass.primaryEdge,
    boxShadow: shadow.primary,
    minHeight: touch.button + 6,
    borderRadius: radius.button,
    paddingHorizontal: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryPressed: pressedSurface,
  primaryText: { color: color.primaryText, fontSize: 16, fontWeight: "600" },
  secondary: {
    ...raisedSurface,
    minHeight: touch.button + 2,
    borderRadius: radius.button,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryPressed: pressedSurface,
  secondaryText: { color: color.buttonText, fontSize: 16, fontWeight: "600" },
} as const;

export function unitStyle(state: UnitState, opts: { sunMode?: boolean } = {}) {
  const s = unitState[state];
  const base = {
    minWidth: touch.unit,
    minHeight: touch.unit,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  } as const;
  const look = s.look === "raised" ? raisedSurface : soldBase;
  const style = { ...base, ...look };
  if (!opts.sunMode) return style;
  // Na jakom suncu bez stakla: puna boja i debeli rub.
  return s.look === "raised"
    ? {
        ...style,
        backgroundColor: sun.free,
        backgroundImage: "none",
        backdropFilter: "none",
        borderWidth: 2,
        borderColor: sun.border,
      }
    : { ...style, backgroundColor: sun.sold, borderWidth: 2, borderColor: sun.soldBorder };
}

export function unitTextStyle(state: UnitState, opts: { sunMode?: boolean } = {}) {
  const s = unitState[state];
  const text = opts.sunMode ? (s.look === "raised" ? sun.freeText : sun.soldText) : s.text;
  return { color: text, fontSize: opts.sunMode ? 17 : 15, fontWeight: "600" } as const;
}

export const card = {
  ...glassCard,
  borderRadius: radius.m,
  padding: 14,
} as const;
