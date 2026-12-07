import type { BusinessPlan } from "@obala/db";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { PLANS } from "@/lib/plans";
import { color, fonts, radius, space } from "./ui";

const ORDER: BusinessPlan[] = ["map", "counter", "notebook"];

/** Tri paketa kao kartice: naziv, cijena i što dobiješ. Paketi manji od `floor` su zaključani. */
export function PlanPicker({
  value,
  onChange,
  floor,
}: {
  value: BusinessPlan;
  onChange: (plan: BusinessPlan) => void;
  floor?: BusinessPlan;
}) {
  const min = floor ? ORDER.indexOf(floor) : 0;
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
            {p.priceDetail ? <Text style={s.detail}>{p.priceDetail}</Text> : null}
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
  detail: {
    fontFamily: fonts.bodyStrong,
    fontSize: 13,
    lineHeight: 18,
    color: color.text,
  },
});
