import { describe, expect, it } from "vitest";
import { freePriceInput, isOnRequest, parseFreePrice } from "./money";

describe("parseFreePrice", () => {
  it("broj ide u cijenu", () => {
    expect(parseFreePrice("150")).toEqual({ cents: 15000, text: null });
    expect(parseFreePrice("150 €")).toEqual({ cents: 15000, text: null });
    expect(parseFreePrice("12,50")).toEqual({ cents: 1250, text: null });
    expect(parseFreePrice("1.500")).toEqual({ cents: 150000, text: null });
    expect(parseFreePrice("1.500,50")).toEqual({ cents: 150050, text: null });
  });
  it("tekst ostaje kako je upisan", () => {
    expect(parseFreePrice(" na upit ")).toEqual({ cents: null, text: "na upit" });
    expect(parseFreePrice("od 150 € dnevno")).toEqual({ cents: null, text: "od 150 € dnevno" });
    expect(parseFreePrice("")).toEqual({ cents: null, text: null });
  });
  it("vraća vrijednost za polje", () => {
    expect(freePriceInput(15000, null)).toBe("150");
    expect(freePriceInput(null, "na upit")).toBe("na upit");
  });
  it("prepoznaje na upit", () => {
    expect(isOnRequest("Na upit")).toBe(true);
    expect(isOnRequest("cijena na upit.")).toBe(true);
    expect(isOnRequest("150 € dnevno")).toBe(false);
  });
});
