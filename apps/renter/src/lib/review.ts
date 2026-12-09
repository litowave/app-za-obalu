import type { Membership } from "./business";

/** Objekt još nije odobren: dovršava se prvi unos ili čeka pregled. Demo nikad ne čeka. */
export function awaitsApproval(m: Membership): boolean {
  return !m.business.is_demo && !m.business.approved_at;
}

/**
 * Novi iznajmljivač ne vidi bilježnicu dok mu barem jedan objekt nije odobren:
 * prvo karta, ponuda i slanje na pregled. Administrator nikad nije zaključan.
 */
export function isLocked(memberships: Membership[], isAdmin: boolean): boolean {
  return !isAdmin && memberships.length > 0 && memberships.every(awaitsApproval);
}
