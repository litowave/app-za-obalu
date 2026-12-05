import { useRouter } from "expo-router";
import { StyleSheet, Text } from "react-native";
import { color, fonts } from "@/components/ui";

/** Poveznice na uvjete korištenja i izjavu o privatnosti. */
export function LegalLinks({ prefix }: { prefix?: string }) {
  const router = useRouter();
  return (
    <Text style={s.text}>
      {prefix ? `${prefix} ` : ""}
      <Text style={s.link} accessibilityRole="link" onPress={() => router.push("/uvjeti")}>
        {prefix ? "uvjete korištenja" : "Uvjeti korištenja"}
      </Text>
      {prefix ? " i " : " · "}
      <Text style={s.link} accessibilityRole="link" onPress={() => router.push("/privatnost")}>
        {prefix ? "izjavu o privatnosti" : "Privatnost"}
      </Text>
      {prefix ? "." : ""}
    </Text>
  );
}

const s = StyleSheet.create({
  text: { fontFamily: fonts.body, fontSize: 13, color: color.textMuted, textAlign: "center" },
  link: { textDecorationLine: "underline" },
});
