import { TEMPLATES, templateGroups } from "@obala/core";
import type { BusinessCategory } from "@obala/db";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { categoryForTemplate, categoryLabel } from "@/lib/categories";
import { supabase } from "@/lib/supabase";
import { ChevronIcon } from "./icons";
import { color, fonts, Label, radius, Sheet } from "./ui";

/**
 * "Što nudiš": padajući izbornik s istim stavkama kao izbornik predmeta (ležaljke,
 * komplet, cabane...). Iz odabrane stavke izvodi se vrsta objekta za kartu.
 * Za postojeći objekt prikazuje prvi njegov predmet te vrste.
 */
export function CategoryPicker({
  value,
  onChange,
  businessId,
}: {
  value: BusinessCategory;
  onChange: (c: BusinessCategory) => void;
  businessId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);

  // Naziv za prikaz: zadnje odabrano, inače prvi predmet objekta koji odgovara vrsti.
  useEffect(() => {
    if (!businessId || chosen) return;
    void supabase
      .from("item_types")
      .select("template_key")
      .eq("business_id", businessId)
      .is("archived_at", null)
      .order("sort_order")
      .then(({ data }) => {
        const key = (data ?? [])
          .map((r) => r.template_key)
          .find((k): k is string => !!k && categoryForTemplate(k) === value);
        if (key) setChosen(key);
      });
  }, [businessId, value, chosen]);

  const template = TEMPLATES.find((t) => t.key === chosen && categoryForTemplate(t.key) === value);
  const shown =
    chosen === "other" && value === "other" ? "Ostalo" : (template?.name ?? categoryLabel(value));

  function pick(key: string) {
    setChosen(key);
    onChange(categoryForTemplate(key));
    setOpen(false);
  }

  return (
    <View>
      <Label>Što nudiš</Label>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Što nudiš: ${shown}`}
        style={styles.select}
      >
        <Text style={styles.selectText}>{shown}</Text>
        <ChevronIcon color={color.buttonText} />
      </Pressable>
      <Body />
      <Sheet visible={open} onClose={() => setOpen(false)}>
        {templateGroups().map((g) => (
          <View key={g.group} style={styles.group}>
            <Text style={styles.groupTitle}>{g.group}</Text>
            {g.items.map((t) => (
              <Pressable
                key={t.key}
                accessibilityRole="button"
                onPress={() => pick(t.key)}
                style={[styles.option, chosen === t.key && styles.optionOn]}
              >
                <Text style={styles.optionText}>{t.name}</Text>
              </Pressable>
            ))}
          </View>
        ))}
        <Pressable
          accessibilityRole="button"
          onPress={() => pick("other")}
          style={[styles.option, styles.other, chosen === "other" && styles.optionOn]}
        >
          <Text style={styles.optionText}>Ostalo</Text>
        </Pressable>
      </Sheet>
    </View>
  );
}

function Body() {
  return (
    <Text style={styles.hint}>Odaberi glavno što nudiš. Ostale predmete dodaješ u Predmetima.</Text>
  );
}

const styles = StyleSheet.create({
  select: {
    minHeight: 48,
    borderRadius: radius.s,
    borderWidth: 1,
    borderColor: color.seaLight,
    backgroundColor: color.surface,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  selectText: { fontFamily: fonts.body, fontSize: 16, color: color.text, flex: 1 },
  hint: { fontFamily: fonts.body, fontSize: 13, color: color.textMuted, marginTop: 4 },
  group: { marginBottom: 8 },
  groupTitle: {
    fontFamily: fonts.bodyStrong,
    fontSize: 12.5,
    color: color.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginTop: 8,
    marginBottom: 4,
  },
  option: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: radius.s,
  },
  optionOn: { backgroundColor: color.surfaceSea },
  optionText: { fontFamily: fonts.body, fontSize: 16, color: color.text },
  other: { borderTopWidth: 1, borderTopColor: color.border, marginTop: 4 },
});
