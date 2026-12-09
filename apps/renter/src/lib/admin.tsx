import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { AppState } from "react-native";
import { useAuth } from "./auth";
import { supabase } from "./supabase";

interface AdminValue {
  isAdmin: boolean;
  /** Provjera je gotova (dotad isAdmin još ne znači ništa). */
  loaded: boolean;
  /** Zahtjevi za kartu i promjene koje čekaju potvrdu. */
  pendingCount: number;
  refresh: () => Promise<void>;
}

const AdminContext = createContext<AdminValue>({
  isAdmin: false,
  loaded: false,
  pendingCount: 0,
  refresh: async () => {},
});

/** Je li prijavljeni korisnik administrator i koliko stvari čeka njegovu potvrdu. */
export function AdminProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [isAdmin, setIsAdmin] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(undefined);
  const [pendingCount, setPendingCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!userId) {
      setIsAdmin(false);
      setPendingCount(0);
      setLoadedFor(null);
      return;
    }
    const { data } = await supabase.rpc("is_platform_admin");
    setIsAdmin(!!data);
    setLoadedFor(userId);
    if (!data) return;
    const [{ count }, { count: bc }, { count: pc }] = await Promise.all([
      supabase
        .from("businesses")
        .select("id", { count: "exact", head: true })
        .eq("is_published", true)
        .is("approved_at", null)
        .eq("is_demo", false),
      supabase.from("business_changes").select("business_id", { count: "exact", head: true }),
      supabase.from("profile_changes").select("user_id", { count: "exact", head: true }),
    ]);
    setPendingCount((count ?? 0) + (bc ?? 0) + (pc ?? 0));
  }, [userId]);

  // Broj se osvježava pri pokretanju, povratku u aplikaciju i svake minute.
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 60_000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void refresh();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [refresh]);

  return (
    <AdminContext.Provider value={{ isAdmin, loaded: loadedFor === userId, pendingCount, refresh }}>
      {children}
    </AdminContext.Provider>
  );
}

export function useAdmin(): AdminValue {
  return useContext(AdminContext);
}
