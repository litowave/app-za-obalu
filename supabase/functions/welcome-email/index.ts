/**
 * Šalje mail dobrodošlice novom iznajmljivaču preko Resenda.
 *
 * Poziva je baza (okidač queue_welcome_email preko pg_net) s user_id čim novi korisnik prvi
 * put ima potvrđen e-mail, bez obzira prijavi li se Googleom ili e-mailom. Funkcija provjeri
 * tajnu, pročita red iz welcome_emails, pošalje mail i upiše sent_at. Drugi poziv za istog
 * korisnika ne šalje ništa (sent_at, a Resend uz to dobiva Idempotency-Key po korisniku).
 *
 * Tajne funkcije (supabase secrets set, postavlja ih Actions > Mail dobrodošlice):
 *   RESEND_API_KEY         ključ iz Resenda (Sending access, domena litowave.hr)
 *   WELCOME_EMAIL_SECRET   ista vrijednost kao welcome_email_secret u Vaultu
 *   WELCOME_EMAIL_FROM     neobavezno, zadano "Lito <prijava@litowave.hr>"
 *   WELCOME_EMAIL_REPLY_TO neobavezno, zadano info@litowave.hr
 *   APP_URL                neobavezno, zadano https://app.litowave.hr
 * SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY Supabase daje sam.
 */

import { createClient } from "jsr:@supabase/supabase-js@2";
import { type Variant, welcomeEmail } from "./template.ts";

const secret = Deno.env.get("WELCOME_EMAIL_SECRET") ?? "";
const resendKey = Deno.env.get("RESEND_API_KEY") ?? "";
const from = Deno.env.get("WELCOME_EMAIL_FROM") ?? "Lito <prijava@litowave.hr>";
const replyTo = Deno.env.get("WELCOME_EMAIL_REPLY_TO") ?? "info@litowave.hr";
const appUrl = Deno.env.get("APP_URL") ?? "https://app.litowave.hr";

const db = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  { auth: { persistSession: false } },
);

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "POST" });
  if (!secret || req.headers.get("x-welcome-secret") !== secret) {
    return json(401, { error: "Neovlašteno" });
  }
  if (!resendKey) return json(500, { error: "Nema RESEND_API_KEY" });

  let userId: string;
  try {
    userId = String((await req.json()).user_id ?? "");
  } catch {
    return json(400, { error: "Neispravan zahtjev" });
  }
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return json(400, { error: "Nema user_id" });

  const { data: row, error } = await db
    .from("welcome_emails")
    .select("user_id, email, variant, sent_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return json(500, { error: error.message });
  if (!row) return json(404, { error: "Nema zapisa" });
  if (row.sent_at) return json(200, { already: true });

  const { data: profile } = await db
    .from("profiles")
    .select("full_name")
    .eq("id", userId)
    .maybeSingle();

  const mail = welcomeEmail({
    name: profile?.full_name ?? null,
    variant: row.variant as Variant,
    appUrl,
  });

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `welcome-${userId}`,
    },
    body: JSON.stringify({
      from,
      to: [row.email],
      reply_to: replyTo,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      tags: [{ name: "type", value: "welcome" }],
    }),
  });
  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    const message = String(body?.message ?? `Resend ${res.status}`);
    await db.from("welcome_emails").update({ error: message }).eq("user_id", userId);
    return json(502, { error: message });
  }

  await db
    .from("welcome_emails")
    .update({ sent_at: new Date().toISOString(), resend_id: body?.id ?? null, error: null })
    .eq("user_id", userId);
  return json(200, { sent: true });
});
