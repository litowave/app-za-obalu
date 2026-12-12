import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase";

// Svako skeniranje se broji, pa se stranica ne sprema u predmemoriju.
export const dynamic = "force-dynamic";

/**
 * Ulaz preko QR koda (T1). Svi smještaji imaju isti kod (/q/lito): skeniranje se zabilježi
 * i gost odmah dobiva kartu, gdje sam bira "Moja lokacija". Stari kodovi po smještaju
 * otvaraju kartu na smještaju. Nepoznat ili ugašen kod također vodi na kartu, bez greške.
 */
export default async function QrEntry({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale, code } = await params;
  const { data } = await supabase().rpc("resolve_qr", { p_code: code });
  const qr = data?.[0];
  if (qr?.redirect_to && /^https:\/\//.test(qr.redirect_to)) redirect(qr.redirect_to);

  const at =
    qr?.lat != null && qr?.lng != null ? `?lat=${qr.lat.toFixed(5)}&lng=${qr.lng.toFixed(5)}` : "";
  redirect(`/${locale}/karta${at}`);
}
