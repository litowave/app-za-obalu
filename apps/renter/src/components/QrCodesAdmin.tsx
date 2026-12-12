import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { QR_CODE, QR_URL } from "@/lib/qr";
import { supabase } from "@/lib/supabase";
import { Body, Card, color, fonts, SectionHeading, space } from "./ui";

/**
 * Jedan QR kod za sve smještaje (samo administrator): koliko je puta skeniran.
 * Broji se samo skeniranje i dan, bez podataka o gostu. Datoteke za tisak su u project files.
 */
export function QrCodesAdmin() {
  const [counts, setCounts] = useState<{ all: number; month: number; today: number } | null>(null);

  useEffect(() => {
    const day = (d: number) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
    const count = (since?: string) => {
      let q = supabase
        .from("qr_scans")
        .select("id", { count: "exact", head: true })
        .eq("code", QR_CODE);
      if (since) q = q.gte("scanned_on", since);
      return q.then(({ count: c }) => c ?? 0);
    };
    void Promise.all([count(), count(day(30)), count(day(0))]).then(([all, month, today]) =>
      setCounts({ all, month, today }),
    );
  }, []);

  return (
    <View style={s.block}>
      <SectionHeading>QR kod</SectionHeading>
      <Card style={s.card}>
        <Text style={s.url} selectable>
          {QR_URL.replace(/^https?:\/\//, "")}
        </Text>
        <Body muted>
          {counts
            ? `${counts.all} skeniranja ukupno · ${counts.month} u 30 dana · ${counts.today} danas`
            : "Učitavam…"}
        </Body>
        <Body muted>
          Isti kod za sve smještaje. Broji se samo skeniranje, bez podataka o gostu.
        </Body>
      </Card>
    </View>
  );
}

const s = StyleSheet.create({
  block: { gap: space.m },
  card: { gap: 8 },
  url: { fontFamily: fonts.bodyStrong, fontSize: 16, color: color.text },
});
