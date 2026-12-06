import { radius, sun, touch } from "@obala/theme";
import { View } from "react-native";
import { useSun } from "@/lib/sun";
import { color, fonts, Label } from "./ui";

/** Sati u koracima od pola sata, "00:00" do "23:30". */
const TIMES = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, "0");
  return `${h}:${i % 2 ? "30" : "00"}`;
});

/**
 * Izbornik sata umjesto ručnog upisa. Aplikacija je samo web, pa je ovo pravi
 * <select>: na mobitelu se otvara kotačić sustava, na računalu padajući popis.
 * Ako je u bazi spremljen sat izvan koraka (npr. 08:15), ostaje ponuđen.
 */
export function TimeSelect({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const { sunMode } = useSun();
  const options = value && !TIMES.includes(value) ? [...TIMES, value].sort() : TIMES;
  return (
    <View style={{ gap: 0 }}>
      <Label>{label}</Label>
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        style={{
          minHeight: touch.button,
          borderRadius: radius.s,
          border: sunMode ? `2px solid ${sun.border}` : `1px solid ${color.seaLight}`,
          backgroundColor: color.surface,
          padding: "0 12px",
          fontFamily: fonts.body,
          fontSize: 16,
          color: color.text,
          width: "100%",
          opacity: disabled ? 0.6 : 1,
        }}
      >
        {options.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
    </View>
  );
}
