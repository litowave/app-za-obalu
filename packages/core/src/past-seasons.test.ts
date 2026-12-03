import { describe, expect, it } from "vitest";
import {
  parseAmount,
  parseCsv,
  parseMonth,
  parsePastTable,
  sumByMonth,
  toEurCents,
} from "./past-seasons";

describe("prošle sezone", () => {
  it("čita iznose u hrvatskom i engleskom zapisu", () => {
    expect(parseAmount("1.234,50")).toBe(1234.5);
    expect(parseAmount("1234,5")).toBe(1234.5);
    expect(parseAmount("1,234.50")).toBe(1234.5);
    expect(parseAmount("1.500")).toBe(1500);
    expect(parseAmount("12.5")).toBe(12.5);
    expect(parseAmount("900 kn")).toBe(900);
    expect(parseAmount("120 €")).toBe(120);
    expect(parseAmount("zatvoreno")).toBeNull();
    expect(parseAmount("")).toBeNull();
  });

  it("prepoznaje mjesece", () => {
    expect(parseMonth("7.")).toBe(7);
    expect(parseMonth("VIII")).toBe(8);
    expect(parseMonth("Srpanj")).toBe(7);
    expect(parseMonth("kolovoz 2024")).toBe(8);
    expect(parseMonth("7. mjesec")).toBe(7);
    expect(parseMonth("July")).toBe(7);
    expect(parseMonth("Dan")).toBeNull();
  });

  it("bilježnica: dani u redovima, mjeseci u stupcima, godina u naslovu", () => {
    const grid = [
      ["Cabane 2024"],
      ["Dan", "7.", "8."],
      [1, 450, "1.200,00"],
      [2, "500", 900],
      [3, "", "zatvoreno"],
      [4, 300, 100],
      [5, 300, 100],
      ["Ukupno", 1550, 2300],
    ];
    const r = parsePastTable(grid);
    expect(r.layout).toBe("notebook");
    expect(r.days[0]).toEqual({ day: "2024-07-01", cents: 45000 });
    expect(r.days.find((d) => d.day === "2024-08-01")?.cents).toBe(120000);
    expect(r.days).toHaveLength(8);
    expect(r.skipped).toBe(1);
  });

  it("bilježnica bez godine traži godinu, s godinom je čita", () => {
    const grid = [["", "srpanj"], ...Array.from({ length: 10 }, (_, i) => [i + 1, 100])];
    expect(parsePastTable(grid).needsYear).toBe(true);
    expect(parsePastTable(grid, 2019).days).toHaveLength(10);
  });

  it("bilježnica okrenuta: mjeseci u redovima, dani u stupcima", () => {
    const grid = [
      ["2021", 1, 2, 3, 4, 5, 6],
      ["VII", 10, 20, 30, 40, 50, 60],
    ];
    const r = parsePastTable(grid);
    expect(r.days.map((d) => d.day)).toContain("2021-07-06");
    expect(r.days).toHaveLength(6);
  });

  it("popis: datum i iznos, više redova za isti dan se zbraja", () => {
    const grid = parseCsv(
      "Datum;Gotovina;Ukupno\n1.7.2023.;100;150\n1.7.2023.;10;20\n2.7.2023.;5;80\n03.07.2023;1;1.000,00",
    );
    const r = parsePastTable(grid);
    expect(r.layout).toBe("list");
    expect(r.days).toEqual([
      { day: "2023-07-01", cents: 17000 },
      { day: "2023-07-02", cents: 8000 },
      { day: "2023-07-03", cents: 100000 },
    ]);
  });

  it("popis s Excel datumima", () => {
    const d = (m: number, day: number) => new Date(Date.UTC(2018, m - 1, day));
    const r = parsePastTable([
      [d(6, 1), 10],
      [d(6, 2), 20],
      [d(6, 3), 30],
    ]);
    expect(r.days.map((x) => x.day)).toEqual(["2018-06-01", "2018-06-02", "2018-06-03"]);
  });

  it("zbroj po mjesecu i kune u eure", () => {
    expect(
      sumByMonth([
        { day: "2020-07-01", cents: 100 },
        { day: "2020-07-02", cents: 50 },
      ]),
    ).toEqual([{ month: "2020-07", days: 2, cents: 150 }]);
    expect(toEurCents(75345, "hrk")).toBe(10000);
  });

  it("zalijepljeno iz Excela (tabulatori)", () => {
    expect(parseCsv("a\tb\n1\t2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});
