import { type LegalDoc, legalText } from "@obala/core";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { Body, Button, Screen, SectionHeading, space, Title } from "@/components/ui";

/** Uvjeti korištenja ili izjava o privatnosti (hrvatski). */
export function LegalScreen({ doc }: { doc: LegalDoc }) {
  const router = useRouter();
  const text = legalText(doc, "hr");
  return (
    <Screen>
      <Button
        title="‹ Natrag"
        kind="text"
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      />
      <Title>{text.title}</Title>
      <Body muted>{text.updated}</Body>
      {text.sections.map((sec) => (
        <View key={sec.heading} style={{ gap: space.s }}>
          <SectionHeading>{sec.heading}</SectionHeading>
          {sec.paragraphs.map((p) => (
            <Body key={p.slice(0, 40)}>{p}</Body>
          ))}
        </View>
      ))}
      <Button
        title={doc === "terms" ? "Izjava o privatnosti" : "Uvjeti korištenja"}
        kind="text"
        onPress={() => router.replace(doc === "terms" ? "/privatnost" : "/uvjeti")}
      />
    </Screen>
  );
}
