/**
 * Čita fotografiju stranice bilježnice ili tablice prometa i vraća dnevne iznose.
 *
 * Poziva je aplikacija za iznajmljivače (Prošle sezone > Sa slike), jednom po stranici,
 * s korisnikovom prijavom. Funkcija provjeri da je korisnik vlasnik ili voditelj objekta,
 * da objekt nije prešao dnevno ograničenje stranica, pošalje sliku Claudeu i vrati
 * popis { year, month, day, amount }. Ništa ne sprema: korisnik u aplikaciji pregleda i
 * ispravi tablicu pa je tek onda spremi.
 *
 * Tajne funkcije (Supabase > Edge Functions > Secrets):
 *   ANTHROPIC_API_KEY  ključ za Claude API (platform.claude.com)
 * SUPABASE_URL, SUPABASE_ANON_KEY i SUPABASE_SERVICE_ROLE_KEY Supabase daje sam.
 */

import { createClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@1.10.0";

const MODEL = "claude-opus-5-5";
const PAGES_PER_DAY = 300;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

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

const SYSTEM = `Čitaš fotografije bilježnica i tablica dnevnog prometa iz turizma na hrvatskoj obali
(najam ležaljki, cabana, pedalina, jet skija i slično). Zapis može biti rukom ili tiskan, u bilo
kojem obliku: mjeseci u stupcima i dani u redovima, ili obrnuto, popis datuma s iznosima,
jedan mjesec po stranici, više stupaca po danu (npr. gotovina i kartica) i slično.

Za svaki dan s upisanim iznosom vrati jedan zapis s ukupnim prometom tog dana:
- year: godina ako je napisana na stranici ili uz datum, inače 0
- month i day: kalendarski mjesec (1 do 12) i dan (1 do 31)
- amount: ukupan iznos za taj dan kao broj. Ako dan ima više stupaca koji se zbrajaju
  (gotovina i kartica, ili više predmeta), vrati njihov zbroj. Ako postoji stupac "ukupno",
  uzmi njega. Zareze i točke tumači hrvatski: 1.250,50 je tisuću dvjesto pedeset i pol.

Preskoči retke s ukupnim zbrojem mjeseca, prazne dane, crtice i dane označene kao zatvoreno.
Ne izmišljaj iznose. Ako je broj nečitak, preskoči ga i spomeni dan u napomeni.
currency: "hrk" ako piše kn ili kuna ili je godina prije 2023. bez oznake valute, "eur" ako
piše € ili EUR ili je godina 2023. ili kasnija, inače "unknown".
note: kratko na hrvatskom, samo ako nešto nije bilo čitljivo ili sigurno, inače prazno.`;

const SCHEMA = {
  type: "object",
  properties: {
    entries: {
      type: "array",
      items: {
        type: "object",
        properties: {
          year: { type: "integer" },
          month: { type: "integer" },
          day: { type: "integer" },
          amount: { type: "number" },
        },
        required: ["year", "month", "day", "amount"],
        additionalProperties: false,
      },
    },
    currency: { type: "string", enum: ["eur", "hrk", "unknown"] },
    note: { type: "string" },
  },
  required: ["entries", "currency", "note"],
  additionalProperties: false,
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json(405, { error: "POST" });

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) {
    return json(503, {
      error: "Čitanje slika još nije uključeno (nedostaje ključ za Claude API).",
    });
  }

  const auth = req.headers.get("Authorization") ?? "";
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false },
  });

  let body: { business_id?: string; media_type?: string; data?: string; year?: number };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Neispravan zahtjev" });
  }
  const { business_id, media_type, data } = body;
  if (!business_id || !data || !media_type) return json(400, { error: "Nedostaje slika" });
  if (!["image/jpeg", "image/png", "image/webp"].includes(media_type)) {
    return json(400, { error: "Slika mora biti JPG, PNG ili WebP" });
  }
  if (data.length * 0.75 > MAX_IMAGE_BYTES) return json(413, { error: "Slika je prevelika" });

  const { data: user } = await asUser.auth.getUser();
  if (!user.user) return json(401, { error: "Prijavi se ponovno" });
  const { data: allowed, error: roleError } = await asUser.rpc("is_business_manager", {
    p_business_id: business_id,
  });
  if (roleError || allowed !== true) {
    return json(403, { error: "Prošle sezone unose samo vlasnik ili voditelj" });
  }
  const { data: biz } = await admin
    .from("businesses")
    .select("past_import, is_demo")
    .eq("id", business_id)
    .maybeSingle();
  if (!biz?.past_import && !biz?.is_demo) {
    return json(403, {
      error:
        "Unos prošlih godina je dodatak uz Bilježnicu (19 € jednokratno). Uključi ga u Postavkama.",
    });
  }

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await admin
    .from("ai_reads")
    .select("id", { count: "exact", head: true })
    .eq("business_id", business_id)
    .gte("created_at", since);
  if ((count ?? 0) >= PAGES_PER_DAY) {
    return json(429, { error: `Najviše ${PAGES_PER_DAY} stranica dnevno. Nastavi sutra.` });
  }

  const client = new Anthropic({ apiKey });
  const hint = body.year ? ` Ako na stranici nema godine, radi se o ${body.year}.` : "";
  let response: Anthropic.Beta.BetaMessage;
  try {
    // Ako model odbije sliku, poslužitelj sam pokuša sa zamjenskim modelom.
    response = await client.beta.messages.create({
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { format: { type: "json_schema", schema: SCHEMA } },
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: media_type as "image/jpeg" | "image/png" | "image/webp",
                data,
              },
            },
            { type: "text", text: `Pročitaj dnevne iznose s ove stranice.${hint}` },
          ],
        },
      ],
    });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      return json(429, { error: "Previše zahtjeva odjednom. Pokušaj za minutu." });
    }
    if (e instanceof Anthropic.AuthenticationError) {
      return json(503, { error: "Ključ za Claude API nije ispravan." });
    }
    if (e instanceof Anthropic.APIError) {
      return json(502, { error: `Čitanje nije uspjelo (${e.status}). Pokušaj ponovno.` });
    }
    return json(502, { error: "Čitanje nije uspjelo. Pokušaj ponovno." });
  }

  await admin.from("ai_reads").insert({
    business_id,
    user_id: user.user.id,
    input_tokens: response.usage.input_tokens,
    output_tokens: response.usage.output_tokens,
  });

  if (response.stop_reason === "refusal") {
    return json(422, { error: "Ova se slika ne može pročitati." });
  }
  const text = response.content.find((b) => b.type === "text");
  if (text?.type !== "text") return json(502, { error: "Prazan odgovor" });
  try {
    const parsed = JSON.parse(text.text);
    return json(200, {
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      currency: parsed.currency ?? "unknown",
      note: parsed.note ?? "",
      truncated: response.stop_reason === "max_tokens",
    });
  } catch {
    return json(502, { error: "Odgovor nije bilo moguće pročitati. Pokušaj ponovno." });
  }
});
