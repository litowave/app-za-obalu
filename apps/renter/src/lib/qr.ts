import QRCode from "qrcode";

/** Karta za turiste; QR vodi na {MAP_ORIGIN}/q/{kod}, a jezik se bira prema pregledniku gosta. */
export const MAP_ORIGIN = process.env.EXPO_PUBLIC_MAP_URL ?? "https://map.litowave.hr";

export function qrUrl(code: string): string {
  return `${MAP_ORIGIN}/q/${code}`;
}

// Bez 0/o, 1/l/i: kod se ponekad prepisuje rukom.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function newQrCode(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** Moduli QR koda kao jedna SVG putanja (1 jedinica = 1 modul), bez rubova. */
export function qrPath(text: string): { size: number; d: string } {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const data = qr.modules.data;
  let d = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (data[y * size + x]) d += `M${x} ${y}h1v1h-1z`;
    }
  }
  return { size, d };
}

/** Samo QR kod, kvadrat s tihom zonom od 4 modula. */
export function qrSvg(text: string, color = "#1E3A3E"): string {
  const { size, d } = qrPath(text);
  const full = size + 8;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges"><rect width="${full}" height="${full}" fill="#fff"/><path transform="translate(4 4)" fill="${color}" d="${d}"/></svg>`;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Naljepnica za apartman (A6 uspravno, 105 × 148 mm): poziv na četiri jezika, QR i adresa
 * ispod za ručni upis. Neutralno, petrolej, bez logotipa, kao ostatak aplikacije.
 */
export function qrSticker(code: string, placeName: string | null): string {
  const url = qrUrl(code);
  const { size, d } = qrPath(url);
  const qrMm = 70;
  const scale = qrMm / size;
  const x0 = (105 - qrMm) / 2;
  const y0 = 40;
  const lines = [
    ["Što ima u blizini?", 15, 600],
    ["What's nearby?  ·  Was gibt es in der Nähe?  ·  Cosa c'è vicino?", 7.5, 400],
  ] as const;
  const text = lines
    .map(
      ([t, fs, fw], i) =>
        `<text x="52.5" y="${18 + i * 9}" text-anchor="middle" font-size="${fs / 2.4}" font-weight="${fw}" fill="#1E3A3E">${esc(t)}</text>`,
    )
    .join("");
  const sub = placeName
    ? `<text x="52.5" y="${y0 - 6}" text-anchor="middle" font-size="3.6" fill="#646B67">${esc(placeName)}</text>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="105mm" height="148mm" viewBox="0 0 105 148" font-family="Inter, Helvetica, Arial, sans-serif">
<rect width="105" height="148" fill="#fff"/>
<rect x="3" y="3" width="99" height="142" rx="6" fill="none" stroke="#DCE9E9" stroke-width="0.6"/>
${text}${sub}
<path transform="translate(${x0} ${y0}) scale(${scale})" fill="#1E3A3E" shape-rendering="crispEdges" d="${d}"/>
<text x="52.5" y="${y0 + qrMm + 9}" text-anchor="middle" font-size="3.4" fill="#262B28">Skeniraj kamerom mobitela  ·  Scan with your phone camera</text>
<text x="52.5" y="${y0 + qrMm + 15}" text-anchor="middle" font-size="3" fill="#646B67">Ležaljke, pedaline, sportovi na vodi, gužva uživo</text>
<text x="52.5" y="140" text-anchor="middle" font-size="3.4" font-weight="600" fill="#407E82">${esc(url.replace(/^https?:\/\//, ""))}</text>
</svg>`;
}
