import type { BusinessPlan } from "@obala/db";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { PAST_IMPORT, PLANS } from "@/lib/plans";
import { color, fonts, radius, space } from "./ui";

const ORDER: BusinessPlan[] = ["map", "counter", "notebook"];

/**
 * Tri paketa kao kartice: naziv, cijena i što dobiješ. Paketi manji od `floor` su zaključani.
 * Na kartici Bilježnice je dodatak "Unos prošlih godina" (plusić) koji se uključuje i isključuje.
 * Dodatak postoji samo uz Bilježnicu: uz drugi paket prikazuje se isključen.
 */
export function PlanPicker({
  value,
  onChange,
  floor,
  addon: addonProp,
  addonLocked,
  onAddon,
}: {
  value: BusinessPlan;
  onChange: (plan: BusinessPlan) => void;
  floor?: BusinessPlan;
  /** Je li dodatak odabran. */
  addon?: boolean;
  /** Dodatak se ne može mijenjati (demo objekt). */
  addonLocked?: boolean;
  onAddon?: (on: boolean) => void;
}) {
  const min = floor ? ORDER.indexOf(floor) : 0;
  const addon = !!addonProp && value === "notebook";
  return (
    <View style={s.list} accessibilityRole="radiogroup">
      {PLANS.map((p) => {
        const on = value === p.key;
        const locked = ORDER.indexOf(p.key) < min;
        return (
          <Pressable
            key={p.key}
            onPress={() => onChange(p.key)}
            disabled={locked}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled: locked }}
            accessibilityLabel={`${p.label}, ${p.price}`}
            style={[s.card, on && s.cardOn, locked && s.cardLocked]}
          >
            <View style={s.head}>
              <View style={[s.dot, on && s.dotOn]} />
              <Text style={s.label}>{p.label}</Text>
              <Text style={[s.price, p.key === "map" && s.free]}>{p.price}</Text>
            </View>
            <Text style={s.text}>{p.text}</Text>
            {p.intro ? (
              <View style={s.intro}>
                <Text style={s.now}>{p.intro.now}</Text>
                <Text style={s.was} accessibilityLabel={`umjesto ${p.intro.was}`}>
                  {p.intro.was}
                </Text>
              </View>
            ) : null}
            {p.key === "notebook" && onAddon ? (
              <Pressable
                onPress={() => {
                  if (addonLocked) return;
                  if (!addon && value !== "notebook") onChange("notebook");
                  onAddon(!addon);
                }}
                disabled={addonLocked}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: addon, disabled: addonLocked }}
                accessibilityLabel={`${addon ? "" : "Dodaj "}${PAST_IMPORT.label}, ${PAST_IMPORT.price}`}
                style={[s.addon, addon && s.addonOn]}
              >
                <View style={[s.plus, addon && s.plusOn]}>
                  <Text style={[s.plusText, addon && s.plusTextOn]}>{addon ? "✓" : "+"}</Text>
                </View>
                <Text style={[s.addonLabel, { flex: 1 }]}>{PAST_IMPORT.label}</Text>
                <Text style={s.addonPrice}>{PAST_IMPORT.price}</Text>
              </Pressable>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  list: { gap: space.s },
  card: {
    gap: 4,
    padding: space.m,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
  },
  cardLocked: { opacity: 0.45 },
  cardOn: {
    borderColor: color.buttonText,
    borderWidth: 2,
    backgroundColor: color.surfaceSea,
  },
  head: { flexDirection: "row", alignItems: "center", gap: space.s },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: color.border,
  },
  dotOn: { borderColor: color.buttonText, backgroundColor: color.buttonText },
  label: {
    flex: 1,
    fontFamily: fonts.bodyStrong,
    fontSize: 16,
    color: color.text,
  },
  price: { fontFamily: fonts.body, fontSize: 13, color: color.textMuted },
  free: { fontFamily: fonts.bodyStrong, color: color.buttonText },
  text: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: color.textMuted,
  },
  addon: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s,
    marginTop: space.s,
    padding: space.s,
    borderRadius: radius.s,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: color.buttonText,
  },
  addonOn: { borderStyle: "solid", backgroundColor: color.surface },
  plus: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: color.buttonText,
    alignItems: "center",
    justifyContent: "center",
  },
  plusOn: { backgroundColor: color.buttonText },
  plusText: { fontFamily: fonts.bodyStrong, fontSize: 16, lineHeight: 18, color: color.buttonText },
  plusTextOn: { color: color.surface },
  addonLabel: { fontFamily: fonts.bodyStrong, fontSize: 15, color: color.text },
  addonPrice: { fontFamily: fonts.bodyStrong, fontSize: 15, color: color.text, textAlign: "right" },
  intro: { flexDirection: "row", alignItems: "baseline", gap: space.s, marginTop: 2 },
  now: { fontFamily: fonts.bodyStrong, fontSize: 16, color: color.text },
  was: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: color.textMuted,
    textDecorationLine: "line-through",
  },
});
