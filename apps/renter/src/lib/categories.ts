import type { BusinessCategory } from "@obala/db";

/** Vrsta objekta (ikona i skupina na karti), za prikaz u administraciji. */
const LABELS: Record<BusinessCategory, string> = {
  beach: "Ležaljke",
  watersports: "Vodeni sportovi",
  aquapark: "Aquapark",
  massage: "Masaža",
  diving: "Ronjenje",
  self_service: "Automat za najam",
  other: "Ostalo",
};

export const categoryLabel = (key: string) => LABELS[key as BusinessCategory] ?? key;

/**
 * "Što nudiš" bira se iz istog popisa kao predmeti, a vrsta objekta za kartu izvodi se
 * iz odabranog predmeta.
 */
export function categoryForTemplate(key: string): BusinessCategory {
  switch (key) {
    case "diving":
    case "diving_course":
      return "diving";
    case "aquapark":
    case "tickets":
      return "aquapark";
    case "massage":
    case "massage_count":
      return "massage";
    case "self_service":
      return "self_service";
    case "pedalo":
    case "jet_ski":
    case "boat":
    case "sup":
    case "kayak":
    case "canoe":
    case "banana":
    case "wakeboard":
      return "watersports";
    case "other":
      return "other";
    default:
      return "beach";
  }
}
