import {
  type CounterSale,
  counterTotals,
  formatEur,
  type PaymentMethod,
  PRICE_UNIT_LABEL,
  presentNow,
  zagrebClock,
} from "@obala/core";
import type { ItemType } from "@obala/db";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Body, Button, Card, color, fonts, Row, Stepper, space } from "./ui";

const PAY_LABEL: Record<PaymentMethod, string> = { cash: "gotovina", card: "kartica" };

/**
 * Bilježenje brojanjem (aquapark, masaža, škola ronjenja): nema mreže mjesta, nego broj
 * prodanih ulaznica ili usluga i način plaćanja. Iz toga su blagajna, izvještaj i gužva.
 */
export function CounterPanel({
  type,
  sales,
  isToday,
  now,
  onSell,
  onCancel,
}: {
  type: ItemType;
  sales: CounterSale[];
  isToday: boolean;
  now: Date;
  onSell: (quantity: number, payment: PaymentMethod) => void;
  onCancel: (sale: CounterSale) => void;
}) {
  const [qty, setQty] = useState(1);
  const totals = counterTotals(sales, type.id);
  const inside =
    isToday && type.capacity != null
      ? presentNow(sales, type.id, type.default_duration_min, type.capacity, now)
      : null;
  const price = type.price_cents;
  const recent = sales
    .filter((x) => x.item_type_id === type.id)
    .slice()
    .reverse()
    .slice(0, 30);

  return (
    <View style={{ gap: space.m }}>
      <Card style={s.totals}>
        <Text style={s.small}>{isToday ? "Danas prodano" : "Prodano"}</Text>
        <Text style={s.big} accessibilityLiveRegion="polite">
          {totals.quantity} kom
        </Text>
        <Text style={s.sub}>
          Gotovina {formatEur(totals.cash)} · Kartica {formatEur(totals.card)}
        </Text>
        {inside != null ? (
          <Text style={s.sub}>
            Unutra sada otprilike {inside} od {type.capacity}
          </Text>
        ) : null}
      </Card>

      {isToday ? (
        <View style={{ gap: space.s }}>
          <Row gap={space.l}>
            <Stepper label="Komada" value={qty} min={1} max={500} onChange={setQty} />
            <View style={{ flex: 1, justifyContent: "flex-end" }}>
              {price != null ? (
                <Text style={s.sum}>
                  {qty} × {formatEur(price)} = {formatEur(price * qty)}
                </Text>
              ) : (
                <Body muted>Bez cijene u cjeniku</Body>
              )}
              <Text style={s.small}>po {PRICE_UNIT_LABEL[type.price_unit]}</Text>
            </View>
          </Row>
          <Row gap={space.s}>
            <View style={{ flex: 1 }}>
              <Button
                title="Gotovina"
                block
                onPress={() => {
                  onSell(qty, "cash");
                  setQty(1);
                }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title="Kartica"
                block
                onPress={() => {
                  onSell(qty, "card");
                  setQty(1);
                }}
              />
            </View>
          </Row>
        </View>
      ) : null}

      {recent.length > 0 ? (
        <View>
          <Text style={s.heading}>{isToday ? "Zadnje prodaje" : "Prodaje"}</Text>
          {recent.map((x) => (
            <View key={x.id} style={s.row} accessible>
              <Text style={[s.rowText, x.cancelled_at ? s.cancelled : null]}>
                {zagrebClock(x.paid_at)} · {x.quantity} kom · {PAY_LABEL[x.payment_method]} ·{" "}
                {formatEur(x.price_cents)}
                {x.cancelled_at ? " · poništeno" : x.pending ? " · čeka slanje" : ""}
              </Text>
              {!x.cancelled_at && isToday ? (
                <Button title="Poništi" kind="text" onPress={() => onCancel(x)} />
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <Body muted>{isToday ? "Danas još nema prodaje." : "Taj dan nema prodaje."}</Body>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  totals: { gap: 4 },
  small: { fontFamily: fonts.bodyStrong, fontSize: 12.5, color: color.textMuted },
  big: { fontFamily: fonts.heading, fontSize: 34, color: color.text },
  sub: { fontFamily: fonts.body, fontSize: 14, color: color.textMuted },
  sum: { fontFamily: fonts.heading, fontSize: 18, color: color.text },
  heading: { fontFamily: fonts.bodyStrong, fontSize: 15, color: color.text, marginBottom: 4 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: color.border,
  },
  rowText: { flex: 1, fontFamily: fonts.body, fontSize: 14, color: color.text },
  cancelled: { color: color.textMuted, textDecorationLine: "line-through" },
});
