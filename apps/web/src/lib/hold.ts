/**
 * Rok dolaska u 23:59 (po zagrebačkom vremenu) u bazi znači "bez roka": rezervacija vrijedi
 * do kraja dana (npr. druga polovica dana). Tada se gostu ne piše "Dođite do 23:59".
 */
export function arrivalDeadline(holdUntil: string | null | undefined): string | null {
  if (!holdUntil) return null;
  const hm = new Date(holdUntil).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Zagreb",
  });
  return hm === "23:59" ? null : holdUntil;
}
