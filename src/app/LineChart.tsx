"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { dateTicks, valueTicks } from "./chartScale";
import { formatDate, formatNumber, formatRupees, formatShortRupees } from "./format";

type Props = {
  /** YYYY-MM-DD, oldest first. */
  dates: string[];
  /** The first series is the main one. At most two. */
  series: { name: string; values: number[] }[];
  /** Show paise, for the price of one unit. */
  exact?: boolean;
};

const HEIGHT = 190;
const LINE = ["stroke-chart", "stroke-chart-quiet"];
const KEY = ["bg-chart", "bg-chart-quiet"];

export function LineChart({ dates, series, exact = false }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const last = dates.length - 1;
  const format = exact ? (n: number) => `₹${formatNumber(n)}` : formatRupees;

  const start = Date.parse(dates[0]);
  const span = Date.parse(dates[last]) - start || 1;
  const xOf = (i: number) => (Date.parse(dates[i]) - start) / span;
  const ticks = valueTicks(Math.max(...series.flatMap((s) => s.values)));
  const top = ticks[ticks.length - 1];
  const yOf = (value: number) => HEIGHT * (1 - value / top);
  const points = (values: number[]) => values.map((v, i) => `${xOf(i) * 1000},${yOf(v)}`).join(" ");

  function follow(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const time = start + ((event.clientX - box.left) / box.width) * span;
    const next = dates.findIndex((date) => Date.parse(date) >= time);
    if (next <= 0) return setActive(next === 0 ? 0 : last);
    setActive(time - Date.parse(dates[next - 1]) < Date.parse(dates[next]) - time ? next - 1 : next);
  }

  function step(event: KeyboardEvent) {
    const from = active ?? last;
    const keys: Record<string, number> = {
      ArrowLeft: from - 1,
      ArrowRight: from + 1,
      PageUp: from - 20, // about a month
      PageDown: from + 20,
      Home: 0,
      End: last,
    };
    if (!(event.key in keys)) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, keys[event.key])));
  }

  const describe = (i: number) =>
    `${formatDate(dates[i])}: ${series.map((s) => `${s.name} ${format(s.values[i])}`).join(", ")}`;
  // The table shows the last day of each month, which is enough to read the shape.
  const monthEnds = dates.flatMap((date, i) => (date.slice(0, 7) !== dates[i + 1]?.slice(0, 7) ? [i] : []));

  return (
    <div className="flex flex-col gap-3">
      {series.length > 1 && (
        <div className="flex flex-wrap gap-5 text-[13px]">
          {series.map((s, i) => (
            <span key={s.name} className="inline-flex items-center gap-2">
              <span className={`h-[3px] w-4 rounded-full ${KEY[i]}`} />
              {s.name}
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-2.5">
        <div className="min-w-0 flex-1">
          <div
            // To a screen reader the chart is a slider along its days: arrow keys move, and it reads out the day.
            role="slider"
            tabIndex={0}
            aria-label={`Line chart of ${series.map((s) => s.name).join(" and ")}, by day`}
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={active ?? last}
            aria-valuetext={describe(active ?? last)}
            className="relative touch-pan-y"
            onPointerMove={follow}
            onPointerLeave={() => setActive(null)}
            onKeyDown={step}
            onBlur={() => setActive(null)}
          >
            <svg
              aria-hidden
              viewBox={`0 0 1000 ${HEIGHT}`}
              preserveAspectRatio="none"
              className="block h-[190px] w-full overflow-visible"
            >
              {ticks.map((tick) => (
                <path key={tick} d={`M0 ${yOf(tick)}H1000`} className="stroke-line" vectorEffect="non-scaling-stroke" />
              ))}
              <polygon points={`0,${HEIGHT} ${points(series[0].values)} 1000,${HEIGHT}`} className="fill-chart/10" />
              {series
                .map((s, i) => (
                  <polyline
                    key={s.name}
                    points={points(s.values)}
                    fill="none"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    className={LINE[i]}
                    vectorEffect="non-scaling-stroke"
                  />
                ))
                .reverse()}
            </svg>
            {active !== null && (
              <>
                <span
                  className="pointer-events-none absolute inset-y-0 w-px bg-edge"
                  style={{ left: `${xOf(active) * 100}%` }}
                />
                {series.map((s, i) => (
                  <span
                    key={s.name}
                    className={`pointer-events-none absolute size-2.5 -translate-1/2 rounded-full ring-2 ring-panel ${KEY[i]}`}
                    style={{ left: `${xOf(active) * 100}%`, top: yOf(s.values[active]) }}
                  />
                ))}
                <div
                  className={`pointer-events-none absolute top-0 z-10 rounded-md border border-line bg-raised px-3 py-2 text-[13px] whitespace-nowrap ${xOf(active) > 0.5 ? "-translate-x-full -ml-3" : "ml-3"}`}
                  style={{ left: `${xOf(active) * 100}%` }}
                >
                  <div className="text-muted">{formatDate(dates[active])}</div>
                  {series.map((s) => (
                    <div key={s.name} className="tabular-nums">
                      {s.name} <strong className="font-semibold">{format(s.values[active])}</strong>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
          <div aria-hidden className="relative mt-2 h-4.5 text-xs text-muted">
            {dateTicks(dates[0], dates[last]).map(({ label, position }, i, all) => (
              <span
                key={position}
                // On phones, only the first and last labels fit.
                className={`absolute whitespace-nowrap ${i === 0 ? "" : i === all.length - 1 ? "-translate-x-full" : "-translate-x-1/2 max-sm:hidden"}`}
                style={{ left: `${position * 100}%` }}
              >
                {label}
              </span>
            ))}
          </div>
        </div>
        <div aria-hidden className="relative h-[190px] w-12 text-xs text-muted">
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: yOf(tick) }}>
              {formatShortRupees(tick)}
            </span>
          ))}
        </div>
      </div>
      <details className="text-[13px]">
        <summary className="cursor-pointer text-muted">Show as a table</summary>
        <div className="mt-2 max-h-72 overflow-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Month end</th>
                {series.map((s) => (
                  <th key={s.name} scope="col" className="num">
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthEnds.reverse().map((i) => (
                <tr key={dates[i]}>
                  <th scope="row">{formatDate(dates[i])}</th>
                  {series.map((s) => (
                    <td key={s.name} className="num">
                      {format(s.values[i])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
