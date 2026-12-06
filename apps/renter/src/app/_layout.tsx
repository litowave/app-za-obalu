import { Inter_400Regular, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { Poppins_600SemiBold } from "@expo-google-fonts/poppins";
import { glass } from "@obala/theme";
import { useFonts } from "expo-font";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import {
  SafeAreaInsetsContext,
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { APP_WIDTH, Button, color, fonts } from "@/components/ui";
import { AdminProvider } from "@/lib/admin";
import { AuthProvider, useAuth } from "@/lib/auth";
import { BusinessProvider, useBusiness } from "@/lib/business";
import { SunProvider } from "@/lib/sun";
import { supabase } from "@/lib/supabase";

/** Bez prijave → prijava; prijavljen bez objekta → čarobnjak; inače bilježnica (ili nova poslovnica). */
function Gate() {
  const { session, loading: authLoading } = useAuth();
  const { memberships, loading, failed, refresh } = useBusiness();
  const segments = useSegments();
  const router = useRouter();
  const first = segments[0] as string | undefined;
  // Čarobnjak koji je otvorio Gate (korisnik bez objekta), a ne gumb Dodaj poslovnicu.
  const autoWizard = useRef(false);

  useEffect(() => {
    if (authLoading || (session && (loading || failed))) return;
    if (!session) {
      if (first !== "prijava" && first !== "uvjeti" && first !== "privatnost")
        router.replace("/prijava");
    } else if (memberships.length === 0) {
      // Administrator bez vlastitog objekta (sve je predao) i dalje otvara administraciju.
      if (first !== "carobnjak" && first !== "admin") {
        autoWizard.current = true;
        router.replace("/carobnjak");
      }
    } else if (first === "prijava" || (first === "carobnjak" && autoWizard.current)) {
      autoWizard.current = false;
      // Čarobnjak ostaje otvoren i kad objekt već postoji: tako se dodaje nova poslovnica.
      router.replace("/");
    }
  }, [authLoading, loading, failed, session, memberships.length, first, router]);

  // Navigacija mora ostati montirana i dok se učitava, inače se aplikacija ispočetka montira.
  const busy = authLoading || (session && loading);
  const insets = useSafeAreaInsets();
  // Odjava je uvijek gore desno, na svakom ekranu nakon prijave.
  const bar = !!session && first !== "prijava";
  return (
    <View style={s.page}>
      <View style={s.column}>
        {bar ? (
          <View style={[s.bar, { paddingTop: insets.top }]}>
            <Text style={s.brand}>Lito</Text>
            <Pressable
              onPress={() => void supabase.auth.signOut()}
              accessibilityRole="button"
              style={({ pressed }) => [s.logout, pressed && { backgroundColor: color.seaLight }]}
            >
              <Text style={s.logoutText}>Odjava</Text>
            </Pressable>
          </View>
        ) : null}
        {/* Traka je već odmaknula vrh, pa ekrani ispod ne dodaju još jedan razmak. */}
        <SafeAreaInsetsContext.Provider value={bar ? { ...insets, top: 0 } : insets}>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: color.background },
            }}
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
        </SafeAreaInsetsContext.Provider>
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
              style={{
                fontFamily: fonts.body,
                fontSize: 16,
                color: color.text,
                textAlign: "center",
              }}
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
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#ECEFEE" },
  column: {
    flex: 1,
    width: "100%",
    maxWidth: APP_WIDTH,
    alignSelf: "center",
    backgroundColor: color.background,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: color.border,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    minHeight: 44,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.7)",
    backgroundColor: glass.bar,
    backdropFilter: glass.cardBlur,
  },
  brand: { fontFamily: fonts.heading, fontSize: 15, color: color.buttonText, paddingLeft: 4 },
  logout: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, minHeight: 36 },
  logoutText: { fontFamily: fonts.bodyStrong, fontSize: 14, color: color.buttonText },
});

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
