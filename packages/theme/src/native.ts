/**
 * Stilovi za React Native (aplikacija za iznajmljivače). Obični objekti, bez uvoza
 * react-native, pa se mogu ubaciti u StyleSheet.create ili koristiti izravno.
 *
 * Mat gumbi: puna boja, tanka svijetla linija gore i mekana sjena dolje (boxShadow,
 * React Native 0.76+ i web). Bez gradijenta i bez debelog donjeg ruba.
 * Pritisnut gumb se spusti za 1 px i sjena mu se uvuče.
 */

import { color, depth, radius, shadow, sun, touch, type UnitState, unitState } from "./tokens";

/** Svijetla podignuta ploha: sporedni gumbi, slobodno mjesto, ikone. */
export const raisedSurface = {
  backgroundColor: color.buttonTop,
  borderWidth: 1,
  borderColor: "rgba(61, 80, 64, 0.08)",
  boxShadow: shadow.raised,
} as const;

/** Pritisnuto stanje bilo kojeg mat gumba. */
export const pressedSurface = {
  transform: [{ translateY: depth.pressedOffset }],
  boxShadow: shadow.pressed,
} as const;

const soldBase = {
  backgroundColor: color.pressed,
  boxShadow: shadow.pressed,
} as const;

export const button = {
  primary: {
    backgroundColor: color.primary,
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
    minHeight: touch.button,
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
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  } as const;
  const look = s.look === "raised" ? raisedSurface : soldBase;
  const style = { ...base, ...look };
  if (!opts.sunMode) return style;
  return s.look === "raised"
    ? { ...style, backgroundColor: sun.free, borderWidth: 2, borderColor: sun.border }
    : { ...style, backgroundColor: sun.sold, borderWidth: 2, borderColor: sun.soldBorder };
}

export function unitTextStyle(state: UnitState, opts: { sunMode?: boolean } = {}) {
  const s = unitState[state];
  const text = opts.sunMode ? (s.look === "raised" ? sun.freeText : sun.soldText) : s.text;
  return { color: text, fontSize: opts.sunMode ? 17 : 15, fontWeight: "600" } as const;
}

export const card = {
  backgroundColor: color.surface,
  borderRadius: radius.m,
  borderWidth: 1,
  borderColor: color.border,
  padding: 14,
} as const;
