import { glass, glassBlur, raisedSurface } from "@obala/theme";
import { Tabs } from "expo-router";
import { type ColorValue, StyleSheet, Text, View } from "react-native";
import { color, fonts } from "@/components/ui";
import { useAdmin } from "@/lib/admin";
import { useBusiness } from "@/lib/business";
import { planFeatures } from "@/lib/plans";
import { usePushNotifications } from "@/lib/push";
import { ReservationsProvider, useReservations } from "@/lib/reservations";

export default function TabsLayout() {
  return (
    <ReservationsProvider>
      <TabsInner />
    </ReservationsProvider>
  );
}

/**
 * Naziv kartice (ikone su namjerno skrivene). Odabrana kartica je izdignuta mat pločica,
 * kao gumbi. Uz naziv može stajati broj novih stavki.
 */
function TabLabel({
  title,
  tint,
  focused,
  count,
}: {
  title: string;
  tint: ColorValue;
  focused: boolean;
  count?: number;
}) {
  return (
    <View style={[s.label, focused && s.labelOn]}>
      <Text style={[s.text, { color: tint }]} numberOfLines={1}>
        {title}
      </Text>
      {/* Broj lebdi iznad naziva, da ne uzima širinu kad je kartica pet. */}
      {count ? (
        <View style={s.badge} accessibilityLabel={`${count} novih`}>
          <Text style={s.badgeText}>{count}</Text>
        </View>
      ) : null}
    </View>
  );
}

function TabsInner() {
  const { newCount } = useReservations();
  const { isAdmin, pendingCount } = useAdmin();
  const { active } = useBusiness();
  const features = active ? planFeatures(active.business) : null;
  usePushNotifications();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.buttonText,
        tabBarInactiveTintColor: color.textMuted,
        tabBarLabelStyle: { fontFamily: fonts.bodyStrong, fontSize: isAdmin ? 12 : 13 },
        tabBarIconStyle: { display: "none" },
        // Naziv u sredini kartice (ikone su skrivene).
        tabBarLabelPosition: "beside-icon",
        tabBarStyle: {
          backgroundColor: glass.bar,
          ...glassBlur,
          borderTopColor: "rgba(255, 255, 255, 0.7)",
          height: 66,
        },
        tabBarItemStyle: { margin: isAdmin ? 2 : 4 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Danas",
          tabBarLabel: ({ color: tint, focused }) => (
            <TabLabel title="Danas" tint={tint} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="rezervacije"
        options={{
          // Rezervacije su dio paketa Bilježnica.
          href: features && !features.reservations ? null : undefined,
          title: newCount > 0 ? `Rezervacije, ${newCount} novih` : "Rezervacije",
          tabBarLabel: ({ color: tint, focused }) => (
            <TabLabel title="Rezervacije" tint={tint} focused={focused} count={newCount} />
          ),
        }}
      />
      <Tabs.Screen
        name="predmeti"
        options={{
          title: "Predmeti",
          tabBarLabel: ({ color: tint, focused }) => (
            <TabLabel title="Predmeti" tint={tint} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="postavke"
        options={{
          title: "Postavke",
          tabBarLabel: ({ color: tint, focused }) => (
            <TabLabel title="Postavke" tint={tint} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="administracija"
        options={{
          // Kartica postoji samo za administratora.
          href: isAdmin ? undefined : null,
          title: pendingCount > 0 ? `Admin, ${pendingCount} čeka` : "Admin",
          tabBarLabel: ({ color: tint, focused }) => (
            <TabLabel title="Admin" tint={tint} focused={focused} count={pendingCount} />
          ),
        }}
      />
    </Tabs>
  );
}

const s = StyleSheet.create({
  label: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 42,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "transparent",
  },
  labelOn: raisedSurface,
  text: { fontFamily: fonts.bodyStrong, fontSize: 12 },
  badge: {
    position: "absolute",
    top: -12,
    right: -12,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: color.buttonText,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontFamily: fonts.bodyStrong, fontSize: 11, color: color.surface },
});
