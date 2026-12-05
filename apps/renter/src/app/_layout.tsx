import { Inter_400Regular, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { Poppins_600SemiBold } from "@expo-google-fonts/poppins";
import { useFonts } from "expo-font";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Button, color, fonts } from "@/components/ui";
import { AdminProvider } from "@/lib/admin";
import { AuthProvider, useAuth } from "@/lib/auth";
import { BusinessProvider, useBusiness } from "@/lib/business";
import { SunProvider } from "@/lib/sun";

/** Bez prijave → prijava; prijavljen bez objekta → čarobnjak; inače bilježnica (ili nova poslovnica). */
function Gate() {
  const { session, loading: authLoading } = useAuth();
  const { memberships, loading, failed, refresh } = useBusiness();
  const segments = useSegments();
  const router = useRouter();
  const first = segments[0] as string | undefined;

  useEffect(() => {
    if (authLoading || (session && (loading || failed))) return;
    if (!session) {
      if (first !== "prijava" && first !== "uvjeti" && first !== "privatnost")
        router.replace("/prijava");
    } else if (memberships.length === 0) {
      // Administrator bez vlastitog objekta (sve je predao) i dalje otvara administraciju.
      if (first !== "carobnjak" && first !== "admin") router.replace("/carobnjak");
    } else if (first === "prijava") {
      // Čarobnjak ostaje otvoren i kad objekt već postoji: tako se dodaje nova poslovnica.
      router.replace("/");
    }
  }, [authLoading, loading, failed, session, memberships.length, first, router]);

  // Navigacija mora ostati montirana i dok se učitava, inače se aplikacija ispočetka montira.
  const busy = authLoading || (session && loading);
  return (
    <View style={{ flex: 1 }}>
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.background } }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="prijava" />
        <Stack.Screen name="carobnjak" />
        <Stack.Screen name="radni-dan" />
        <Stack.Screen name="admin" />
        <Stack.Screen name="izvjestaji" />
        <Stack.Screen name="prosle-sezone" />
        <Stack.Screen name="uvjeti" />
        <Stack.Screen name="privatnost" />
      </Stack>
      {session && !busy && failed && memberships.length === 0 ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              alignItems: "center",
              justifyContent: "center",
              gap: 16,
              padding: 24,
              backgroundColor: color.background,
            },
          ]}
        >
          <Text
            style={{ fontFamily: fonts.body, fontSize: 16, color: color.text, textAlign: "center" }}
          >
            Tvoji objekti se nisu učitali. Provjeri vezu i pokušaj ponovno.
          </Text>
          <Button title="Pokušaj ponovno" onPress={() => void refresh()} />
        </View>
      ) : null}
      {busy ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            { alignItems: "center", justifyContent: "center", backgroundColor: color.background },
          ]}
        >
          <ActivityIndicator color={color.buttonText} />
        </View>
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Poppins_600SemiBold, Inter_400Regular, Inter_600SemiBold });
  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AuthProvider>
        <BusinessProvider>
          <AdminProvider>
            <SunProvider>
              <Gate />
            </SunProvider>
          </AdminProvider>
        </BusinessProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
