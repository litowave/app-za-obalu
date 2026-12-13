import { Inter_400Regular, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { Poppins_600SemiBold } from "@expo-google-fonts/poppins";
import { glass, glassBlur } from "@obala/theme";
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
import { AdminProvider, useAdmin } from "@/lib/admin";
import { AuthProvider, useAuth } from "@/lib/auth";
import { BusinessProvider, useBusiness } from "@/lib/business";
import { isLocked } from "@/lib/review";
import { SunProvider } from "@/lib/sun";
import { signOut } from "@/lib/supabase";

/**
 * Bez prijave → prijava; prijavljen bez objekta → čarobnjak; objekt još nije odobren →
 * dovršavanje i slanje na pregled (ništa drugo); inače bilježnica (ili nova poslovnica).
 */
function Gate() {
  const { session, loading: authLoading } = useAuth();
  const { memberships, loading, failed, refresh } = useBusiness();
  const { isAdmin, loaded: adminLoaded } = useAdmin();
  const segments = useSegments();
  const router = useRouter();
  const first = segments[0] as string | undefined;
  // Čarobnjak koji je otvorio Gate (korisnik bez objekta), a ne gumb Dodaj poslovnicu.
  const autoWizard = useRef(false);
  // Pregled koji je otvorio Gate jer objekt nije odobren; nakon odobrenja vodi u bilježnicu.
  const autoReview = useRef(false);
  const locked = isLocked(memberships, isAdmin);

  useEffect(() => {
    if (authLoading || (session && (loading || failed || !adminLoaded))) return;
    const legal = first === "uvjeti" || first === "privatnost";
    if (!session) {
      if (first !== "prijava" && !legal) router.replace("/prijava");
    } else if (memberships.length === 0) {
      // Administrator bez vlastitog objekta (sve je predao) i dalje otvara administraciju.
      if (first !== "carobnjak" && first !== "admin") {
        autoWizard.current = true;
        router.replace("/carobnjak");
      }
    } else if (locked) {
      // Dok objekt nije odobren, otvoren je samo njegov unos i slanje na pregled.
      autoWizard.current = false;
      autoReview.current = true;
      if (first !== "pregled" && !legal) router.replace("/pregled");
    } else if (
      first === "prijava" ||
      (first === "carobnjak" && autoWizard.current) ||
      (first === "pregled" && autoReview.current)
    ) {
      autoWizard.current = false;
      autoReview.current = false;
      // Čarobnjak ostaje otvoren i kad objekt već postoji: tako se dodaje nova poslovnica.
      router.replace("/");
    }
  }, [
    authLoading,
    loading,
    failed,
    adminLoaded,
    session,
    memberships.length,
    locked,
    first,
    router,
  ]);

  // Navigacija mora ostati montirana i dok se učitava, inače se aplikacija ispočetka montira.
  const busy = authLoading || (session && (loading || !adminLoaded));
  const insets = useSafeAreaInsets();
  // Odjava je uvijek gore desno čim postoji prijava, i dok se objekti još učitavaju ili
  // se nisu učitali: zasloni za učitavanje i grešku pokrivaju samo dio ispod trake.
  const bar = !!session;
  return (
    <View style={s.page}>
      <View style={s.column}>
        {bar ? (
          <View style={[s.bar, { paddingTop: insets.top }]}>
            <Text style={s.brand}>Lito</Text>
            <Pressable
              onPress={() => void signOut()}
              accessibilityRole="button"
              style={({ pressed }) => [s.logout, pressed && { backgroundColor: color.seaLight }]}
            >
              <Text style={s.logoutText}>Odjava</Text>
            </Pressable>
          </View>
        ) : null}
        {/* Traka je već odmaknula vrh, pa ekrani ispod ne dodaju još jedan razmak. */}
        <View style={s.body}>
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
              <Stack.Screen name="pregled" />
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
                {
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: color.background,
                },
              ]}
            >
              <ActivityIndicator color={color.buttonText} />
            </View>
          ) : null}
        </View>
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
  body: { flex: 1 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    minHeight: 44,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.7)",
    backgroundColor: glass.bar,
    ...glassBlur,
  },
  brand: { fontFamily: fonts.heading, fontSize: 15, color: color.buttonText, paddingLeft: 4 },
  // Stakleni gumb s rubom, da se vidi da je gumb, a ne zamagljen natpis.
  logout: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 12,
    minHeight: 34,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: color.seaLight,
    backgroundColor: "rgba(255, 255, 255, 0.85)",
  },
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
