/**
 * Bilježenje prometa brojanjem (aquapark, masaža, škola ronjenja): bez mreže mjesta,
 * samo "3 ulaznice, gotovina". Promjene idu kroz isti red čekanja kao i bilježnica.
 */

import type { PaymentMethod } from "./notebook";
import type { OutboxOp } from "./outbox";

export interface CounterSale {
  id: string;
  item_type_id: string;
  quantity: number;
  /** Ukupno za sve komade. Za prodaju koja još čeka slanje računa se iz cjenika. */
  price_cents: number;
  payment_method: PaymentMethod;
  paid_at: string;
  cancelled_at: string | null;
  pending?: boolean;
}

/** Slučajni UUID; aplikacija ga daje prodaji, pa ponovno slanje ne upisuje dvaput. */
export function uuidv4(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Primijeni brojanje koje čeka slanje, da ekran odmah pokaže novo stanje. */
export function applyCounterOutbox(
  sales: readonly CounterSale[],
  ops: readonly OutboxOp[],
  priceOf: (itemTypeId: string) => number | null,
): CounterSale[] {
  const list = sales.map((s) => ({ ...s }));
  const byId = new Map(list.map((s) => [s.id, s]));
  for (const op of ops) {
    if (op.kind === "count" && !byId.has(op.saleId)) {
      const s: CounterSale = {
        id: op.saleId,
        item_type_id: op.itemTypeId,
        quantity: op.quantity,
        price_cents: (priceOf(op.itemTypeId) ?? 0) * op.quantity,
        payment_method: op.payment,
        paid_at: op.createdAt,
        cancelled_at: null,
        pending: true,
      };
      list.push(s);
      byId.set(s.id, s);
    } else if (op.kind === "countCancel") {
      const s = byId.get(op.saleId);
      if (s && !s.cancelled_at) {
        s.cancelled_at = op.createdAt;
        s.pending = true;
      }
    }
  }
  return list;
}

/**
 * Poništi brojanje koje još nije poslano: makni ga iz reda. Vraća novi red, ili null ako
 * prodaja nije u redu (onda treba poslati poništavanje).
 */
export function dropPendingCount(ops: readonly OutboxOp[], saleId: string): OutboxOp[] | null {
  if (!ops.some((op) => op.kind === "count" && op.saleId === saleId)) return null;
  return ops.filter(
    (op) => !((op.kind === "count" || op.kind === "countCancel") && op.saleId === saleId),
  );
}

export interface CounterTotals {
  quantity: number;
  cash: number;
  card: number;
}

/** Zbroj važećih (neponištenih) prodaja jedne vrste. */
export function counterTotals(sales: readonly CounterSale[], itemTypeId: string): CounterTotals {
  const out: CounterTotals = { quantity: 0, cash: 0, card: 0 };
  for (const s of sales) {
    if (s.item_type_id !== itemTypeId || s.cancelled_at) continue;
    out.quantity += s.quantity;
    if (s.payment_method === "cash") out.cash += s.price_cents;
    else out.card += s.price_cents;
  }
  return out;
}

/**
 * Koliko je gostiju sada unutra: prodano unutar trajanja posjeta (ili danas, ako gost ostaje
 * do kraja dana), najviše koliko stane. Isto pravilo koristi baza za gužvu na karti.
 */
export function presentNow(
  sales: readonly CounterSale[],
  itemTypeId: string,
  durationMin: number | null,
  capacity: number | null,
  now: Date,
): number {
  let n = 0;
  for (const s of sales) {
    if (s.item_type_id !== itemTypeId || s.cancelled_at) continue;
    const t = new Date(s.paid_at).getTime();
    if (t > now.getTime()) continue;
    if (durationMin != null && t <= now.getTime() - durationMin * 60000) continue;
    n += s.quantity;
  }
  return capacity != null ? Math.min(n, capacity) : n;
}
