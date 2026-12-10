"use client";

import { addDays, formatEur, zagrebToday } from "@obala/core";
import type { PublicBusiness, PublicOffer } from "@obala/db";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { arrivalDeadline } from "@/lib/hold";
import { supabase } from "@/lib/supabase";

interface Availability {
  state: "open" | "not_yet_open" | "closed" | "unavailable";
  opens_at: string | null;
  hold_until: string | null;
}

interface UnitState {
  unit_id: string;
  label: string;
  is_free: boolean;
}

const DAYS_AHEAD = 7;

/** Greške iz baze su na hrvatskom; turist ih dobiva na svom jeziku. */
function errorKey(message: string | undefined): string {
  const m = message ?? "";
  if (/zauzeto/i.test(m)) return "taken";
  if (/već imate rezervaciju/i.test(m)) return "samePhone";
  if (/nije moguća/i.test(m)) return "blocked";
  if (/zatvorene|otvaraju se/i.test(m)) return "closed";
  if (/dovoljno slobodnih/i.test(m)) return "full";
  if (/ime i e-mail|mobitela nije/i.test(m)) return "input";
  return "generic";
}

function zagrebTime(iso: string, locale: string) {
  return new Date(iso).toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Zagreb",
  });
}

/** Rezervacija (T4): vrsta, jedan ili više dana, dio dana, mjesto ili količina, ime, e-mail, napomena. */
export function ReserveForm({ business }: { business: PublicBusiness }) {
  const t = useTranslations("reserve");
  const tl = useTranslations("legal");
  const tb = useTranslations("business");
  const locale = useLocale();
  const router = useRouter();
  const offers = useMemo(() => business.offers.filter((o) => o.reservable), [business]);

  const today = zagrebToday();
  const dates = useMemo(
    () => Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i)),
    [today],
  );

  const [offerId, setOfferId] = useState(offers[0]?.id ?? "");
  const offer: PublicOffer | undefined = offers.find((o) => o.id === offerId);
  const slots = offer?.slots.filter((s) => s.reservable) ?? [];
  const [picks, setPicks] = useState<string[]>([today]);
  const [slotId, setSlotId] = useState<string | null>(null);
  // Stanje rezervacija za svaki odabrani dan, istim redom kao `picks`.
  const [avail, setAvail] = useState<Availability[]>([]);
  const [units, setUnits] = useState<UnitState[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Vrsta s dijelovima dana mora imati odabran dio dana.
  // biome-ignore lint/correctness/useExhaustiveDependencies: ponovno samo kad se promijeni vrsta
  useEffect(() => {
    setSlotId(slots[0]?.id ?? null);
    setPicked([]);
    setQuantity(1);
  }, [offerId]);

  useEffect(() => {
    if (!offer) return;
    let stale = false;
    setLoading(true);
    setPicked([]);
    setError(null);
    const db = supabase();
    const days = [...picks].sort();
    void Promise.all(
      days.map((d) =>
        Promise.all([
          db.rpc("reservation_availability", {
            p_item_type_id: offer.id,
            p_date: d,
            ...(slotId ? { p_slot_id: slotId } : {}),
          }),
          db.rpc("available_units", {
            p_item_type_id: offer.id,
            p_date: d,
            ...(slotId ? { p_slot_id: slotId } : {}),
          }),
        ]),
      ),
    ).then((res) => {
      if (stale) return;
      setLoading(false);
      setAvail(
        res.map(
          ([a]) =>
            (a.data?.[0] as Availability | undefined) ?? {
              state: "unavailable",
              opens_at: null,
              hold_until: null,
            },
        ),
      );
      // Mjesto je slobodno samo ako je slobodno sve odabrane dane.
      const lists = res.map(([, u]) => (u.data as UnitState[] | null) ?? []);
      setUnits(
        (lists[0] ?? []).map((u) => ({
          ...u,
          is_free: lists.every((l) => l.find((x) => x.unit_id === u.unit_id)?.is_free === true),
        })),
      );
    });
    return () => {
      stale = true;
    };
  }, [offer, picks, slotId]);

  if (!offer) return <p className="lead">{t("unavailable")}</p>;

  const freeCount = units.filter((u) => u.is_free).length;
  const guestChoice = offer.assignment_mode === "guest_choice";
  const count = guestChoice ? picked.length : quantity;
  const slot = slots.find((s) => s.id === slotId);
  const unitPrice = slot ? slot.price_cents : offer.price_cents;
  const days = [...picks].sort();
  // Rok dolaska prošao je ako je danas i vrijeme je iza roka: baza takvu rezervaciju odbija.
  const isOpen = (a: Availability) =>
    a.state === "open" && !(a.hold_until && new Date(a.hold_until) <= new Date());
  const blockedAt = avail.findIndex((a) => !isOpen(a));
  const blocked = blockedAt >= 0 ? avail[blockedAt] : undefined;
  const open = avail.length > 0 && blockedAt < 0;
  const firstHold = arrivalDeadline(avail[0]?.hold_until);
  const phoneOk = phone.replace(/\D/g, "").length >= 8;
  const canSend =
    open &&
    count > 0 &&
    name.trim().length >= 2 &&
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) &&
    phoneOk &&
    accepted;

  async function submit() {
    if (!offer || !canSend) return;
    setSending(true);
    setError(null);
    const { data, error: e } = await supabase().rpc("request_reservation", {
      p_item_type_id: offer.id,
      p_date: days[0] ?? today,
      p_dates: days,
      p_customer_name: name.trim(),
      p_email: email.trim(),
      p_customer_phone: phone.trim(),
      ...(note.trim() ? { p_note: note.trim() } : {}),
      p_accepted_terms: accepted,
      p_locale: locale,
      ...(guestChoice ? { p_unit_ids: picked } : { p_quantity: quantity }),
      ...(slotId ? { p_slot_id: slotId } : {}),
    });
    const token = data?.[0]?.public_token;
    if (e || !token) {
      setSending(false);
      setError(t(`err.${errorKey(e?.message)}`));
      return;
    }
    router.push(`/r/${token}`);
  }

  const dayName = (d: string) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(locale, {
      weekday: "long",
      day: "numeric",
      month: "numeric",
    });
  const dayLabel = (d: string, i: number) =>
    i === 0
      ? t("today")
      : i === 1
        ? t("tomorrow")
        : new Date(`${d}T12:00:00`).toLocaleDateString(locale, {
            weekday: "short",
            day: "numeric",
            month: "numeric",
          });

  return (
    <form
      className="reserve"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {offers.length > 1 ? (
        <fieldset>
          <legend>{t("what")}</legend>
          <div className="choice">
            {offers.map((o) => (
              <button
                key={o.id}
                type="button"
                className="chip"
                aria-pressed={o.id === offerId}
                onClick={() => setOfferId(o.id)}
              >
                {o.name}
              </button>
            ))}
          </div>
        </fieldset>
      ) : (
        <h2>{offer.name}</h2>
      )}

      <fieldset>
        <legend>{t("date")}</legend>
        <p className="muted">{t("dateHint")}</p>
        <div className="choice scroll">
          {dates.map((d, i) => (
            <button
              key={d}
              type="button"
              className="chip"
              aria-pressed={picks.includes(d)}
              onClick={() =>
                setPicks(
                  picks.includes(d)
                    ? picks.length > 1
                      ? picks.filter((x) => x !== d)
                      : picks
                    : [...picks, d],
                )
              }
            >
              {dayLabel(d, i)}
            </button>
          ))}
        </div>
      </fieldset>

      {slots.length > 0 ? (
        <fieldset>
          <legend>{t("slot")}</legend>
          <div className="choice">
            {slots.map((s) => (
              <button
                key={s.id}
                type="button"
                className="chip"
                aria-pressed={s.id === slotId}
                onClick={() => setSlotId(s.id)}
              >
                {s.name} ({s.starts_at}–{s.ends_at ?? tb("sunset")})
                {s.price_cents != null ? ` · ${formatEur(s.price_cents)}` : ""}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      {loading ? <p className="muted">{t("loading")}</p> : null}

      {!loading && blocked ? (
        <p className="notice">
          {blocked.state === "not_yet_open" && blocked.opens_at
            ? t("notYetOpen", {
                day: dayName(days[blockedAt] ?? today),
                when: new Date(blocked.opens_at).toLocaleString(locale, {
                  weekday: "long",
                  hour: "2-digit",
                  minute: "2-digit",
                  timeZone: "Europe/Zagreb",
                }),
              })
            : blocked.state === "unavailable"
              ? t("unavailable")
              : t("closed", { day: dayName(days[blockedAt] ?? today) })}
        </p>
      ) : null}

      {!loading && open && freeCount === 0 ? <p className="notice">{t("none")}</p> : null}

      {!loading && open && freeCount > 0 ? (
        guestChoice ? (
          <fieldset>
            <legend>{t("place")}</legend>
            <p className="muted">{t("placeHint")}</p>
            <div className="units">
              {units.map((u) => {
                const on = picked.includes(u.unit_id);
                return (
                  <button
                    key={u.unit_id}
                    type="button"
                    disabled={!u.is_free}
                    aria-pressed={on}
                    className={`unit${on ? " on" : ""}`}
                    onClick={() =>
                      setPicked(
                        on
                          ? picked.filter((x) => x !== u.unit_id)
                          : picked.length < 10
                            ? [...picked, u.unit_id]
                            : picked,
                      )
                    }
                  >
                    {u.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ) : (
          <fieldset>
            <legend>{t("quantity")}</legend>
            <div className="stepper">
              <button
                type="button"
                className="round lito-card"
                onClick={() => setQuantity(Math.max(1, quantity - 1))}
                aria-label="−"
              >
                −
              </button>
              <b>{quantity}</b>
              <button
                type="button"
                className="round lito-card"
                onClick={() => setQuantity(Math.min(freeCount, 10, quantity + 1))}
                aria-label="+"
              >
                +
              </button>
              <span className="muted">{t("free", { count: freeCount })}</span>
            </div>
          </fieldset>
        )
      ) : null}

      {open && freeCount > 0 ? (
        <>
          <label className="field">
            <span>{t("name")}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              required
            />
          </label>
          <label className="field">
            <span>{t("email")}</span>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              autoComplete="email"
              required
            />
            <small className="muted">{t("emailHint")}</small>
          </label>
          <label className="field">
            <span>{t("phone")}</span>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              type="tel"
              autoComplete="tel"
              placeholder="+385 91 234 5678"
              required
            />
          </label>
          <label className="field">
            <span>{t("note")}</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 500))}
              rows={3}
            />
            <small className="muted">{t("noteHint")}</small>
          </label>

          {unitPrice != null && count > 0 ? (
            <p className="muted">
              {t("price", { price: formatEur(unitPrice * count * days.length) })}
            </p>
          ) : null}

          <label className="terms lito-card">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
            />
            <span>
              {firstHold ? t("terms", { time: zagrebTime(firstHold, locale) }) : t("termsNoHold")}
              {business.reservation_note ? (
                <>
                  <br />
                  <span className="muted">{business.reservation_note}</span>
                </>
              ) : null}
            </span>
          </label>

          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}

          <p className="muted small">
            {tl.rich("accept", {
              terms: (chunks) => (
                <Link href="/uvjeti" target="_blank">
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link href="/privatnost" target="_blank">
                  {chunks}
                </Link>
              ),
            })}
          </p>

          <button type="submit" className="lito-btn submit" disabled={!canSend || sending}>
            {sending ? t("sending") : t("submit")}
          </button>
        </>
      ) : null}
    </form>
  );
}
