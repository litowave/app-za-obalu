import { type LegalDoc, legalText } from "@obala/core";
import { getTranslations } from "next-intl/server";
import { BackIcon } from "@/components/icons";
import { Link } from "@/i18n/navigation";

/** Uvjeti korištenja ili izjava o privatnosti na jeziku stranice. */
export async function LegalPage({ doc, locale }: { doc: LegalDoc; locale: string }) {
  const t = await getTranslations();
  const text = legalText(doc, locale);
  return (
    <main className="page legal">
      <Link href="/" className="back">
        <BackIcon /> {t("map.home")}
      </Link>
      <h1>{text.title}</h1>
      <p className="muted">{text.updated}</p>
      {text.sections.map((s) => (
        <section key={s.heading} className="block">
          <h2>{s.heading}</h2>
          {s.paragraphs.map((p) => (
            <p key={p.slice(0, 40)}>{p}</p>
          ))}
        </section>
      ))}
      <p className="legal-links">
        <Link href={doc === "terms" ? "/privatnost" : "/uvjeti"}>
          {t(doc === "terms" ? "legal.privacy" : "legal.terms")}
        </Link>
      </p>
    </main>
  );
}
