/**
 * Tekst i izgled maila dobrodošlice. Neutralno: petrolej kao jedina boja, bez logotipa
 * (roza i narančasta su samo u logotipu), bez ikona. Tablice i inline stilovi jer ih
 * Outlook i Gmail jedino pouzdano prikazuju.
 */

export type Variant = "new" | "handover";

interface Input {
  name: string | null;
  variant: Variant;
  appUrl: string;
}

interface Mail {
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

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Samo ime, i to samo ako izgleda kao ime (ne e-mail ili nadimak s brojkama). */
export function firstName(full: string | null): string | null {
  const first = full?.trim().split(/\s+/)[0] ?? "";
  if (first.length < 2 || first.length > 30 || /[@\d]/.test(first)) return null;
  return first;
}

const STEPS = [
  ["Objekt", "naziv i mjesto"],
  ["Lokacija", "točka na karti gdje te turisti nalaze"],
  ["Ponuda", "što iznajmljuješ, npr. ležaljke, pedaline, cabane ili ulaznice"],
  ["Obrt ili tvrtka", "naziv, OIB i adresa sjedišta"],
] as const;

export function welcomeEmail({ name, variant, appUrl }: Input): Mail {
  const first = firstName(name);
  const greeting = first ? `Pozdrav ${first},` : "Pozdrav,";

  const intro =
    variant === "handover"
      ? "tvoj objekt je već unesen u Lito i sada je na tvom računu. Pogledaj jesu li naziv, lokacija, ponuda i cijene točni i ispravi što ne valja."
      : "tvoj račun u Litu je otvoren. Lito je digitalna bilježnica za najam uz more: vidiš što je slobodno, rezervirano i prodano, koliko je ušlo u kasu, a turisti te pronalaze na karti.";

  const stepsLead =
    variant === "handover"
      ? "Ako nešto od ovoga nedostaje, dopuni:"
      : "Za početak upiši četiri stvari:";

  const after =
    "Kad je sve upisano, klikni „Pošalji na pregled“. Svaki objekt pregledam osobno i javim ti se. Nakon odobrenja objekt je na karti i otvara se cijela bilježnica.";

  const help = "Ako nešto zapne ili nije jasno, samo odgovori na ovaj mail.";

  const subject = variant === "handover" ? "Tvoj objekt je u Litu" : "Tvoj Lito račun je spreman";

  const text = [
    greeting,
    "",
    intro,
    "",
    stepsLead,
    ...STEPS.map(([t, d], i) => `${i + 1}. ${t}: ${d}`),
    "",
    after,
    "",
    `Otvori Lito: ${appUrl}`,
    "",
    help,
    "",
    "Branimira",
    "Lito",
  ].join("\n");

  const p = (s: string, extra = "") =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:${TEXT};${extra}">${s}</p>`;

  const steps = STEPS.map(
    ([t, d], i) => `
          <tr>
            <td style="padding:10px 0;border-top:1px solid #DCE9E9;vertical-align:top;width:28px;font-size:15px;font-weight:600;color:${PETROL};">${i + 1}.</td>
            <td style="padding:10px 0;border-top:1px solid #DCE9E9;font-size:15px;line-height:1.45;color:${TEXT};"><strong style="font-weight:600;">${esc(t)}</strong><br><span style="color:${MUTED};">${esc(d)}</span></td>
          </tr>`,
  ).join("");

  const html = `<!DOCTYPE html>
<html lang="hr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:${BG};font-family:Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;">${esc(stepsLead)} objekt, lokacija, ponuda, obrt.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG};">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
        <tr>
          <td style="padding:0 4px 20px;font-size:22px;font-weight:700;letter-spacing:0.5px;color:${PETROL_DARK};">Lito</td>
        </tr>
        <tr>
          <td style="background:#FFFFFF;border:1px solid #E3ECEC;border-radius:16px;padding:32px 28px;">
            ${p(esc(greeting))}
            ${p(esc(intro))}
            ${p(esc(stepsLead), "margin-bottom:4px;")}
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">${steps}
            </table>
            ${p(esc(after))}
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;">
              <tr>
                <td style="background:${PETROL};border-radius:12px;">
                  <a href="${esc(appUrl)}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none;">Otvori Lito</a>
                </td>
              </tr>
            </table>
            <div style="background:${SEA};border-radius:12px;padding:14px 16px;font-size:15px;line-height:1.5;color:${TEXT};">${esc(help)}</div>
            <p style="margin:24px 0 0;font-size:16px;line-height:1.5;color:${TEXT};">Branimira<br><span style="color:${MUTED};">Lito</span></p>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 4px 0;font-size:12px;line-height:1.5;color:${MUTED};">Ovaj mail stiže jednom, kad otvoriš račun u Litu. <a href="${esc(appUrl)}" style="color:${MUTED};">${esc(appUrl.replace(/^https?:\/\//, ""))}</a></td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { subject, html, text };
}
