/**
 * Šalje mailove iz reda email_outbox preko Resenda:
 *   reservation_guest  potvrda rezervacije gostu (jezik karte)
 *   business_approved  vlasniku, kad administrator odobri objekt
 *   admin              administratoru, za svaki zahtjev koji mu stiže i kao push
 *
 * Poziva je baza (queue_email preko pg_net) s id-jem reda. Funkcija provjeri tajnu, pročita
 * red, složi mail, pošalje ga i upiše sent_at. Drugi poziv za isti red ne šalje ništa
 * (sent_at, a Resend uz to dobiva Idempotency-Key po redu).
 *
 * Tajne (iste kao za mail dobrodošlice, ništa novo ne treba postavljati):
 *   RESEND_API_KEY, WELCOME_EMAIL_SECRET
 *   WELCOME_EMAIL_FROM     neobavezno, zadano "Lito <prijava@litowave.hr>"
 *   WELCOME_EMAIL_REPLY_TO neobavezno, zadano info@litowave.hr
 *   ADMIN_EMAIL            neobavezno, zadano info@litowave.hr
 *   APP_URL                neobavezno, zadano https://app.litowave.hr
 *   MAP_URL                neobavezno, zadano https://map.litowave.hr
 */

import { createClient } from "jsr:@supabase/supabase-js@2";
import { adminEmail, approvedEmail, type Locale, type Mail, reservationEmail } from "./template.ts";

const secret = Deno.env.get("WELCOME_EMAIL_SECRET") ?? "";
const resendKey = Deno.env.get("RESEND_API_KEY") ?? "";
const from = Deno.env.get("WELCOME_EMAIL_FROM") ?? "Lito <prijava@litowave.hr>";
const replyTo = Deno.env.get("WELCOME_EMAIL_REPLY_TO") ?? "info@litowave.hr";
const adminTo = Deno.env.get("ADMIN_EMAIL") ?? "info@litowave.hr";
const appUrl = Deno.env.get("APP_URL") ?? "https://app.litowave.hr";
const mapUrl = Deno.env.get("MAP_URL") ?? "https://map.litowave.hr";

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

interface Row {
  id: number;
  kind: "reservation_guest" | "business_approved" | "admin";
  to_email: string | null;
  payload: Record<string, unknown>;
  sent_at: string | null;
}

interface Built {
  to: string;
  mail: Mail;
  /** Odgovor na mail: gostu objekt (ako ima e-mail), ostalima Lito. */
  replyTo: string;
}

async function build(row: Row): Promise<Built | string> {
  if (row.kind === "reservation_guest") {
    const token = String(row.payload.token ?? "");
    const locale = (
      ["hr", "en", "de", "it"].includes(String(row.payload.locale)) ? row.payload.locale : "en"
    ) as Locale;
    if (!row.to_email) return "Nema adrese gosta";
    const { data: r, error } = await db.rpc("reservation_by_token", { p_token: token });
    const res = r?.[0];
    if (error || !res) return error?.message ?? "Rezervacija nije pronađena";
    const { data: bk } = await db
      .from("bookings")
      .select("customer_name, business:businesses(reservation_note)")
      .eq("public_token", token)
      .limit(1)
      .maybeSingle();
    const biz = bk?.business as { reservation_note?: string | null } | null;
    return {
      to: row.to_email,
      replyTo,
      mail: reservationEmail({
        locale,
        guestName: bk?.customer_name ?? null,
        businessName: res.business_name,
        where: [res.business_address, res.business_place].filter(Boolean).join(", ") || null,
        dates: res.service_dates?.length ? res.service_dates : [res.service_date],
        itemName: res.item_type_name,
        slotName: res.slot_name,
        labels: res.unit_labels ?? [],
        holdUntil: res.hold_until,
        note: biz?.reservation_note ?? null,
        url: `${mapUrl}/${locale}/r/${token}`,
      }),
    };
  }

  const businessId = String(row.payload.business_id ?? "");
  const { data: b } = businessId
    ? await db
        .from("businesses")
        .select("id, name, place, lat, lng")
        .eq("id", businessId)
        .maybeSingle()
    : { data: null };

  if (row.kind === "business_approved") {
    if (!row.to_email || !b) return "Nema vlasnika ili objekta";
    const params = new URLSearchParams({ objekt: b.id });
    if (b.lat != null && b.lng != null) {
      params.set("lat", String(b.lat));
      params.set("lng", String(b.lng));
    }
    return {
      to: row.to_email,
      replyTo,
      mail: approvedEmail({
        businessName: b.name,
        appUrl,
        mapUrl: `${mapUrl}/hr/karta?${params.toString()}`,
      }),
    };
  }

  return {
    to: adminTo,
    replyTo,
    mail: adminEmail({
      title: String(row.payload.title ?? "Zahtjev za pregled"),
      body: String(row.payload.body ?? ""),
      businessName: b?.name ?? null,
      place: b?.place ?? null,
      appUrl,
    }),
  };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "POST" });
  if (!secret || req.headers.get("x-welcome-secret") !== secret) {
    return json(401, { error: "Neovlašteno" });
  }
  if (!resendKey) return json(500, { error: "Nema RESEND_API_KEY" });

  let id: number;
  try {
    id = Number((await req.json()).id);
  } catch {
    return json(400, { error: "Neispravan zahtjev" });
  }
  if (!Number.isInteger(id) || id < 1) return json(400, { error: "Nema id" });

  const { data: row, error } = await db
    .from("email_outbox")
    .select("id, kind, to_email, payload, sent_at")
    .eq("id", id)
    .maybeSingle();
  if (error) return json(500, { error: error.message });
  if (!row) return json(404, { error: "Nema zapisa" });
  if (row.sent_at) return json(200, { already: true });

  const built = await build(row as Row);
  if (typeof built === "string") {
    await db.from("email_outbox").update({ error: built }).eq("id", id);
    return json(422, { error: built });
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `outbox-${id}`,
    },
    body: JSON.stringify({
      from,
      to: [built.to],
      reply_to: built.replyTo,
      subject: built.mail.subject,
      html: built.mail.html,
      text: built.mail.text,
      tags: [{ name: "type", value: row.kind }],
    }),
  });
  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    const message = String(body?.message ?? `Resend ${res.status}`);
    await db.from("email_outbox").update({ error: message }).eq("id", id);
    return json(502, { error: message });
  }

  await db
    .from("email_outbox")
    .update({ sent_at: new Date().toISOString(), resend_id: body?.id ?? null, error: null })
    .eq("id", id);
  return json(200, { sent: true });
});
