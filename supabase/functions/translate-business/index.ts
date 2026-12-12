/**
 * Prevodi tekstove koje je iznajmljivač sam upisao na engleski, njemački i talijanski.
 *
 * Aplikacija je poziva nakon spremanja profila, predmeta ili dijelova dana (i administrator
 * nakon odobrenja promjena). Funkcija skupi javne tekstove objekta, pronađe one kojih još
 * nema u text_translations, prevede ih jednim pozivom Claudeu i spremi. Karta prikazuje
 * prijevod, a dok ga nema original.
 *
 * Tajne: ANTHROPIC_API_KEY. SUPABASE_URL, SUPABASE_ANON_KEY i SUPABASE_SERVICE_ROLE_KEY daje Supabase.
 */

import { createClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@1.10.0";

const MODEL = "claude-opus-5-5";
const LOCALES = ["en", "de", "it"] as const;
const MAX_TEXTS = 80;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

const SYSTEM = `Prevodiš kratke tekstove s hrvatske obale za turističku kartu: opise objekata,
napomene za rezervacije, nazive i opise predmeta za najam (ležaljke, cabane, pedaline...) i
nazive dijelova dana. Prevedi svaki tekst na engleski (en), njemački (de) i talijanski (it).
Piši prirodno, kako bi napisao domaći iznajmljivač, bez dodavanja ičega. Zadrži brojeve,
cijene, sate, imena mjesta, plaža i objekata te prijelome redaka. Ako je tekst već na
stranom jeziku, prevedi ga na ostale, a za taj jezik vrati ga nepromijenjenog.`;

const SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          en: { type: "string" },
          de: { type: "string" },
          it: { type: "string" },
        },
        required: ["index", "en", "de", "it"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json(405, { error: "POST" });
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey)
    return json(503, { error: "Prijevod još nije uključen (nedostaje ključ za Claude API)." });

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    auth: { persistSession: false },
  });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false },
  });

  let businessId: string | undefined;
  try {
    businessId = (await req.json()).business_id;
  } catch {
    return json(400, { error: "Neispravan zahtjev" });
  }
  if (!businessId) return json(400, { error: "Nema objekta" });

  const { data: user } = await asUser.auth.getUser();
  if (!user.user) return json(401, { error: "Prijavi se ponovno" });
  const [{ data: manager }, { data: platformAdmin }] = await Promise.all([
    asUser.rpc("is_business_manager", { p_business_id: businessId }),
    asUser.rpc("is_platform_admin"),
  ]);
  if (manager !== true && platformAdmin !== true) return json(403, { error: "Nemaš pristup" });

  // Javni tekstovi objekta.
  const [biz, types, slots] = await Promise.all([
    admin.from("businesses").select("description, reservation_note").eq("id", businessId).single(),
    admin
      .from("item_types")
      .select("name, description, price_cents, price_label")
      .eq("business_id", businessId)
      .is("archived_at", null),
    admin
      .from("item_type_slots")
      .select("name")
      .eq("business_id", businessId)
      .is("archived_at", null),
  ]);
  const texts = new Set<string>();
  const add = (s: string | null | undefined) => {
    const v = s?.trim();
    if (v && v.length <= 4000 && /\p{L}/u.test(v)) texts.add(v);
  };
  add(biz.data?.description);
  add(biz.data?.reservation_note);
  for (const t of types.data ?? []) {
    add(t.name);
    add(t.description);
    // Cijena upisana kao tekst (najam broda, npr. "od 150 € dnevno").
    if (t.price_cents == null) add(t.price_label);
  }
  for (const s of slots.data ?? []) add(s.name);
  if (texts.size === 0) return json(200, { translated: 0 });

  const all = [...texts];
  const { data: have } = await admin
    .from("text_translations")
    .select("source, locale")
    .in("source", all);
  const done = new Map<string, number>();
  for (const r of have ?? []) done.set(r.source, (done.get(r.source) ?? 0) + 1);
  const missing = all.filter((s) => (done.get(s) ?? 0) < LOCALES.length).slice(0, MAX_TEXTS);
  if (missing.length === 0) return json(200, { translated: 0 });

  const client = new Anthropic({ apiKey });
  let response: Anthropic.Beta.BetaMessage;
  try {
    response = await client.beta.messages.create({
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Tekstovi (index: tekst):\n${JSON.stringify(missing.map((text, index) => ({ index, text })))}`,
        },
      ],
    });
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : 0;
    return json(502, { error: `Prijevod nije uspio (${status}).` });
  }

  await admin.from("ai_reads").insert({
    business_id: businessId,
    user_id: user.user.id,
    input_tokens: response.usage.input_tokens,
    output_tokens: response.usage.output_tokens,
  });

  const text = response.content.find((b) => b.type === "text");
  if (response.stop_reason === "refusal" || !text || text.type !== "text") {
    return json(502, { error: "Prijevod nije uspio." });
  }
  let items: { index: number; en: string; de: string; it: string }[] = [];
  try {
    items = JSON.parse(text.text).items ?? [];
  } catch {
    return json(502, { error: "Prijevod nije bilo moguće pročitati." });
  }
  const rows = items.flatMap((it) => {
    const source = missing[it.index];
    if (!source) return [];
    return LOCALES.filter((l) => it[l]?.trim()).map((locale) => ({
      source,
      locale,
      text: it[locale].trim(),
    }));
  });
  if (rows.length) await admin.from("text_translations").upsert(rows);
  return json(200, { translated: rows.length / LOCALES.length });
});
