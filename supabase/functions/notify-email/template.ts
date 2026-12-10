/**
 * Tekstovi i izgled mailova iz notify-email: potvrda rezervacije gostu (HR/EN/DE/IT),
 * odobren objekt (vlasniku) i zahtjev za pregled (administratoru). Isti izgled kao mail
 * dobrodošlice: petrolej kao jedina boja, bez logotipa i ikona, tablice i inline stilovi.
 */

export interface Mail {
  subject: string;
  html: string;
  text: string;
}

const PETROL = "#407E82";
const PETROL_DARK = "#1E3A3E";
const TEXT = "#262B28";
const MUTED = "#646B67";
const SEA = "#EEF6F6";
const BG = "#F6F5F3";

export function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface Block {
  /** Odlomak teksta. */
  p?: string;
  /** Redovi "naziv: vrijednost". */
  rows?: [string, string][];
  /** Istaknuta napomena (morska podloga). */
  note?: string;
  /** Gumb. */
  button?: { label: string; url: string };
}

function layout(o: {
  lang: string;
  subject: string;
  preheader: string;
  blocks: Block[];
  signature?: string[];
  footer: string;
}): Mail {
  const p = (s: string) =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:${TEXT};">${esc(s)}</p>`;
  const body = o.blocks
    .map((b) => {
      if (b.p) return p(b.p);
      if (b.rows)
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">${b.rows
          .map(
            ([k, v]) => `
              <tr>
                <td style="padding:10px 12px 10px 0;border-top:1px solid #DCE9E9;vertical-align:top;font-size:14px;color:${MUTED};white-space:nowrap;">${esc(k)}</td>
                <td style="padding:10px 0;border-top:1px solid #DCE9E9;font-size:15px;line-height:1.45;color:${TEXT};font-weight:600;">${esc(v)}</td>
              </tr>`,
          )
          .join("")}
            </table>`;
      if (b.note)
        return `<div style="background:${SEA};border-radius:12px;padding:14px 16px;margin:0 0 20px;font-size:15px;line-height:1.5;color:${TEXT};">${esc(b.note)}</div>`;
      if (b.button)
        return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;">
              <tr>
                <td style="background:${PETROL};border-radius:12px;">
                  <a href="${esc(b.button.url)}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none;">${esc(b.button.label)}</a>
                </td>
              </tr>
            </table>`;
      return "";
    })
    .join("\n            ");

  const signature = o.signature?.length
    ? `<p style="margin:24px 0 0;font-size:16px;line-height:1.5;color:${TEXT};">${esc(o.signature[0] ?? "")}${
        o.signature[1] ? `<br><span style="color:${MUTED};">${esc(o.signature[1])}</span>` : ""
      }</p>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="${o.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(o.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${BG};font-family:Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG};">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
        <tr>
          <td style="padding:0 4px 20px;font-size:22px;font-weight:700;letter-spacing:0.5px;color:${PETROL_DARK};">Lito</td>
        </tr>
        <tr>
          <td style="background:#FFFFFF;border:1px solid #E3ECEC;border-radius:16px;padding:32px 28px;">
            ${body}
            ${signature}
          </td>
        </tr>
        <tr>
          <td style="padding:16px 4px 0;font-size:12px;line-height:1.5;color:${MUTED};">${esc(o.footer)}</td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  const text = [
    ...o.blocks.flatMap((b) => {
      if (b.p) return [b.p, ""];
      if (b.rows) return [...b.rows.map(([k, v]) => `${k}: ${v}`), ""];
      if (b.note) return [b.note, ""];
      if (b.button) return [`${b.button.label}: ${b.button.url}`, ""];
      return [];
    }),
    ...(o.signature ?? []),
    "",
    o.footer,
  ].join("\n");

  return { subject: o.subject, html, text };
}

// ---------------------------------------------------------------------------
// 1. Potvrda rezervacije gostu
// ---------------------------------------------------------------------------

export type Locale = "hr" | "en" | "de" | "it";

const RES: Record<
  Locale,
  {
    subject: (biz: string) => string;
    hello: (name: string) => string;
    intro: string;
    date: string;
    what: string;
    places: string;
    where: string;
    arriveBy: (time: string) => string;
    noDeadline: string;
    pay: string;
    button: string;
    keep: string;
    footer: string;
  }
> = {
  hr: {
    subject: (b) => `Rezervacija potvrđena: ${b}`,
    hello: (n) => `Pozdrav ${n},`,
    intro: "vaša rezervacija je potvrđena.",
    date: "Datum",
    what: "Što",
    places: "Mjesta",
    where: "Gdje",
    arriveBy: (t) => `Dođite do ${t}, inače se rezervacija sama poništava.`,
    noDeadline: "Rezervacija vrijedi do kraja dana.",
    pay: "Plaća se na licu mjesta.",
    button: "Vaša rezervacija",
    keep: "Preko ove poveznice vidite rezervaciju, put do objekta i možete je otkazati.",
    footer: "Ovaj mail je poslan jer ste rezervirali preko karte Lito.",
  },
  en: {
    subject: (b) => `Reservation confirmed: ${b}`,
    hello: (n) => `Hello ${n},`,
    intro: "your reservation is confirmed.",
    date: "Date",
    what: "What",
    places: "Spots",
    where: "Where",
    arriveBy: (t) => `Arrive by ${t}, otherwise the reservation is cancelled automatically.`,
    noDeadline: "The reservation is valid until the end of the day.",
    pay: "You pay on site.",
    button: "Your reservation",
    keep: "Use this link to see your reservation, get directions or cancel it.",
    footer: "You are receiving this email because you made a reservation on the Lito map.",
  },
  de: {
    subject: (b) => `Reservierung bestätigt: ${b}`,
    hello: (n) => `Hallo ${n},`,
    intro: "Ihre Reservierung ist bestätigt.",
    date: "Datum",
    what: "Was",
    places: "Plätze",
    where: "Wo",
    arriveBy: (t) => `Kommen Sie bis ${t}, sonst verfällt die Reservierung automatisch.`,
    noDeadline: "Die Reservierung gilt bis zum Ende des Tages.",
    pay: "Bezahlt wird vor Ort.",
    button: "Ihre Reservierung",
    keep: "Über diesen Link sehen Sie die Reservierung, den Weg dorthin und können stornieren.",
    footer: "Sie erhalten diese E-Mail, weil Sie über die Lito-Karte reserviert haben.",
  },
  it: {
    subject: (b) => `Prenotazione confermata: ${b}`,
    hello: (n) => `Ciao ${n},`,
    intro: "la vostra prenotazione è confermata.",
    date: "Data",
    what: "Cosa",
    places: "Posti",
    where: "Dove",
    arriveBy: (t) =>
      `Arrivate entro le ${t}, altrimenti la prenotazione si annulla automaticamente.`,
    noDeadline: "La prenotazione vale fino a fine giornata.",
    pay: "Si paga sul posto.",
    button: "La vostra prenotazione",
    keep: "Con questo link vedete la prenotazione, il percorso e potete annullarla.",
    footer: "Ricevete questa email perché avete prenotato sulla mappa Lito.",
  },
};

const INTL: Record<Locale, string> = { hr: "hr-HR", en: "en-GB", de: "de-DE", it: "it-IT" };

/** Rok dolaska u 23:59 znači "bez roka" (npr. druga polovica dana). */
export function hasDeadline(holdUntil: string | null): boolean {
  if (!holdUntil) return false;
  const hm = new Date(holdUntil).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Zagreb",
  });
  return hm !== "23:59";
}

export function reservationEmail(o: {
  locale: Locale;
  guestName: string | null;
  businessName: string;
  where: string | null;
  dates: string[];
  itemName: string;
  slotName: string | null;
  labels: string[];
  holdUntil: string | null;
  note: string | null;
  url: string;
}): Mail {
  const t = RES[o.locale];
  const intl = INTL[o.locale];
  const day = o.dates
    .map((d) =>
      new Date(`${d}T12:00:00Z`).toLocaleDateString(intl, {
        weekday: o.dates.length > 1 ? "short" : "long",
        day: "numeric",
        month: "long",
        timeZone: "Europe/Zagreb",
      }),
    )
    .join(", ");
  const first = o.guestName?.trim().split(/\s+/)[0];
  const rows: [string, string][] = [
    [t.date, day],
    [t.what, [o.itemName, o.slotName].filter(Boolean).join(", ")],
  ];
  if (o.labels.length) rows.push([t.places, o.labels.join(", ")]);
  if (o.where) rows.push([t.where, o.where]);

  const time = o.holdUntil
    ? new Date(o.holdUntil).toLocaleTimeString(intl, {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Zagreb",
      })
    : "";
  const deadline = hasDeadline(o.holdUntil) ? t.arriveBy(time) : t.noDeadline;

  return layout({
    lang: o.locale,
    subject: t.subject(o.businessName),
    preheader: `${o.businessName}, ${day}`,
    blocks: [
      { p: first && first.length >= 2 ? `${t.hello(first)} ${t.intro}` : capital(t.intro) },
      { p: o.businessName },
      { rows },
      { note: `${deadline} ${t.pay}` },
      ...(o.note ? [{ p: o.note }] : []),
      { button: { label: t.button, url: o.url } },
      { p: t.keep },
    ],
    footer: t.footer,
  });
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------------------------------------------------------------------------
// 2. Objekt odobren (vlasniku)
// ---------------------------------------------------------------------------

export function approvedEmail(o: { businessName: string; appUrl: string; mapUrl: string }): Mail {
  return layout({
    lang: "hr",
    subject: `${o.businessName} je na karti`,
    preheader: "Objekt je odobren i bilježnica je otvorena.",
    blocks: [
      { p: "Pozdrav," },
      {
        p: `pregledala sam ${o.businessName} i sve je u redu. Objekt je od sada na karti za turiste, a u aplikaciji ti je otvorena cijela bilježnica.`,
      },
      {
        note: "Naziv, opis, lokaciju, kontakt, radno vrijeme, podatke o obrtu i paket i dalje možeš mijenjati, a promjena ide meni na brzu provjeru. Predmeti, cijene i rezervacije mijenjaju se odmah.",
      },
      { button: { label: "Otvori Lito", url: o.appUrl } },
      { p: `Kako te turisti vide: ${o.mapUrl}` },
      { p: "Ako nešto zapne, samo odgovori na ovaj mail." },
    ],
    signature: ["Branimira", "Lito"],
    footer: "Ovaj mail stiže kad je tvoj objekt odobren u Litu.",
  });
}

// ---------------------------------------------------------------------------
// 3. Zahtjev za pregled (administratoru)
// ---------------------------------------------------------------------------

export function adminEmail(o: {
  title: string;
  body: string;
  businessName: string | null;
  place: string | null;
  appUrl: string;
}): Mail {
  const rows: [string, string][] = [];
  if (o.businessName) rows.push(["Objekt", o.businessName]);
  if (o.place) rows.push(["Mjesto", o.place]);
  return layout({
    lang: "hr",
    subject: o.businessName ? `${o.title}: ${o.businessName}` : o.title,
    preheader: o.body,
    blocks: [
      { p: o.body },
      ...(rows.length ? [{ rows }] : []),
      { button: { label: "Otvori administraciju", url: `${o.appUrl}/admin` } },
    ],
    footer: "Obavijest iz Lita za administratora.",
  });
}
