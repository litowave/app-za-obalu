import { describe, expect, it } from "vitest";
import {
  applyCounterOutbox,
  type CounterSale,
  counterTotals,
  dropPendingCount,
  presentNow,
  uuidv4,
} from "./counter";
import type { OutboxOp } from "./outbox";

const sale = (p: Partial<CounterSale>): CounterSale => ({
  id: uuidv4(),
  item_type_id: "a",
  quantity: 1,
  price_cents: 1500,
  payment_method: "cash",
  paid_at: "2027-07-18T08:00:00.000Z",
  cancelled_at: null,
  ...p,
});

describe("brojanje", () => {
  it("uuidv4 daje ispravan UUID", () => {
    expect(uuidv4()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("prodaja iz reda čekanja odmah se vidi, s cijenom iz cjenika", () => {
    const ops: OutboxOp[] = [
      {
        kind: "count",
        id: "o1",
        createdAt: "2027-07-18T09:00:00.000Z",
        saleId: "s1",
        itemTypeId: "a",
        quantity: 3,
        payment: "card",
      },
    ];
    const out = applyCounterOutbox([], ops, () => 1500);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "s1", quantity: 3, price_cents: 4500, pending: true });
  });

  it("poslana prodaja se ne udvostruči dok je još u redu", () => {
    const ops: OutboxOp[] = [
      {
        kind: "count",
        id: "o1",
        createdAt: "2027-07-18T09:00:00.000Z",
        saleId: "s1",
        itemTypeId: "a",
        quantity: 3,
        payment: "card",
      },
    ];
    expect(applyCounterOutbox([sale({ id: "s1", quantity: 3 })], ops, () => 1500)).toHaveLength(1);
  });

  it("poništavanje i zbroj", () => {
    const sales = [
      sale({ id: "x", quantity: 2, price_cents: 3000 }),
      sale({ quantity: 1, price_cents: 1500, payment_method: "card" }),
    ];
    const ops: OutboxOp[] = [
      { kind: "countCancel", id: "o", createdAt: "2027-07-18T10:00:00.000Z", saleId: "x" },
    ];
    const out = applyCounterOutbox(sales, ops, () => 1500);
    expect(counterTotals(out, "a")).toEqual({ quantity: 1, cash: 0, card: 1500 });
  });

  it("neposlana prodaja se poništi micanjem iz reda", () => {
    const ops: OutboxOp[] = [
      {
        kind: "count",
        id: "o1",
        createdAt: "x",
        saleId: "s1",
        itemTypeId: "a",
        quantity: 1,
        payment: "cash",
      },
      { kind: "release", id: "o2", createdAt: "x", bookingId: "b" },
    ];
    expect(dropPendingCount(ops, "s1")).toEqual([ops[1]]);
    expect(dropPendingCount(ops, "nema")).toBeNull();
  });

  it("gosti unutra: trajanje posjeta i kapacitet", () => {
    const now = new Date("2027-07-18T12:00:00.000Z");
    const sales = [
      sale({ quantity: 5, paid_at: "2027-07-18T09:00:00.000Z" }),
      sale({ quantity: 4, paid_at: "2027-07-18T11:30:00.000Z" }),
      sale({ quantity: 9, paid_at: "2027-07-18T11:00:00.000Z", cancelled_at: "x" }),
    ];
    expect(presentNow(sales, "a", null, null, now)).toBe(9);
    expect(presentNow(sales, "a", 120, null, now)).toBe(4);
    expect(presentNow(sales, "a", null, 6, now)).toBe(6);
  });
});
