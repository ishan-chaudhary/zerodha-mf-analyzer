import { formatDate } from "./format";

/** Round axis values from 0 to just above `max`, at most 5 of them. */
export function valueTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough) ?? 10 * power;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

/** Up to 6 evenly spaced dates. `position` runs from 0 (left) to 1 (right). */
export function dateTicks(from: string, to: string): { label: string; position: number }[] {
  const start = Date.parse(from);
  const span = Date.parse(to) - start;
  const days = span / 86_400_000;
  const gaps = days < 10 ? 1 : 5;
  return Array.from({ length: gaps + 1 }, (_, i) => {
    const date = formatDate(new Date(start + (span * i) / gaps).toISOString().slice(0, 10));
    const [day, month, year] = date.split(" ");
    return { label: days < 400 ? `${day} ${month}` : `${month} ${year}`, position: i / gaps };
  });
}
