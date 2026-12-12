/** Iznosi se u bazi spremaju u centima (specifikacija 6.5). */

const eurFormat = new Intl.NumberFormat("hr-HR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** 61000 → "610 €", 1250 → "12,5 €" */
export function formatEur(cents: number | null | undefined): string {
  if (cents == null) return "–";
  return `${eurFormat.format(cents / 100)} €`;
}

/** "12,50", "12.5" ili "12" → 1250. Prazno ili neispravno → null. */
export function parseEurToCents(input: string): number | null {
  const clean = input.trim().replace(/\s/g, "").replace("€", "").replace(",", ".");
  if (clean === "" || !/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

/** 1250 → "12,5" za polje za unos. */
export function centsToInput(cents: number | null | undefined): string {
  if (cents == null) return "";
  return String(cents / 100).replace(".", ",");
}

/**
 * Slobodno polje za cijenu (najam broda): iznos u eurima ili tekst, npr. "na upit".
 * Broj ide u cijenu (centi), sve ostalo se sprema kao tekst i turistu se prikazuje kako je upisano.
 * "1.500" i "1.500,50" čitaju se kao tisuće.
 */
export function parseFreePrice(input: string): { cents: number | null; text: string | null } {
  const raw = input.trim();
  if (raw === "") return { cents: null, text: null };
  const compact = raw.replace(/\s/g, "").replace(/€$/, "").replace(/^€/, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(compact)) {
    return {
      cents: Math.round(Number(compact.replace(/\./g, "").replace(",", ".")) * 100),
      text: null,
    };
  }
  const cents = parseEurToCents(compact);
  if (cents != null && /^\d+([.,]\d{1,2})?$/.test(compact)) return { cents, text: null };
  return { cents: null, text: raw };
}

/** Obrnuto od parseFreePrice: vrijednost za polje. */
export function freePriceInput(
  cents: number | null | undefined,
  text: string | null | undefined,
): string {
  return cents != null ? centsToInput(cents) : (text ?? "");
}

/** "na upit" i "cijena na upit" prepoznaju se da se na karti prikažu prevedeno. */
export function isOnRequest(text: string | null | undefined): boolean {
  const t = (text ?? "")
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, "");
  return t === "na upit" || t === "cijena na upit";
}
