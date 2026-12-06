// Nakon `expo export`: kopira pdf.js u dist/pdfjs/. Učitava se tek kad korisnik odabere PDF
// pri unosu prošlih godina, pa ne ulazi u glavni paket ni u spremanje za rad bez signala.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const src = join(dirname(require.resolve("pdfjs-dist/package.json")), "legacy/build");
const out = new URL("../dist/pdfjs/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
for (const f of ["pdf.min.mjs", "pdf.worker.min.mjs"]) copyFileSync(join(src, f), join(out, f));
console.log("pdfjs: kopirano u dist/pdfjs/");
