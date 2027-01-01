"use client";

import { useState } from "react";
import type { SharedStock } from "@/analytics/overlap";

/** `a` and `b` are positions in the list of fund names. `top` holds only the largest shared stocks. */
export type Pair = { a: number; b: number; percent: number; count: number; top: SharedStock[] };

const STEPS = [
  { from: 50, label: "50% or more", color: "bg-heat-4 text-on-action" },
  { from: 30, label: "30 to 49%", color: "bg-heat-3" },
  { from: 20, label: "20 to 29%", color: "bg-heat-2" },
  { from: 10, label: "10 to 19%", color: "bg-heat-1" },
  { from: 0, label: "Under 10%", color: "bg-heat-0" },
];
// Rounded first, so the colour always agrees with the number shown.
const colorOf = (percent: number) => STEPS.find((step) => Math.round(percent) >= step.from)!.color;

export function PairGrid({ names, pairs, start }: { names: string[]; pairs: Pair[]; start: number }) {
  const [chosen, setChosen] = useState(start);
  const pair = pairs[chosen] ?? pairs[start]; // the funds can change while this page stays open
  const indexOf = (x: number, y: number) => pairs.findIndex((p) => p.a === Math.min(x, y) && p.b === Math.max(x, y));

  return (
    <div className="flex flex-wrap items-start gap-3.5">
      <section className="panel flex min-w-0 flex-[2_1_520px] flex-col gap-3">
        <h2 className="text-[15px] font-semibold">All pairs</h2>
        <div className="relative overflow-x-auto p-0.5">
          <table className="w-full border-separate border-spacing-0.5 text-[13px]">
            <thead>
              <tr>
                <td />
                {names.map((name, i) => (
                  <th key={i} scope="col" className="min-w-11 font-medium text-muted" title={name}>
                    <span aria-hidden>{i + 1}</span>
                    <span className="sr-only">{name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {names.map((name, row) => (
                <tr key={row}>
                  <th scope="row" className="min-w-40 py-1 pr-2 text-left font-medium">
                    <span aria-hidden className="mr-1.5 inline-block w-5 text-right text-muted">
                      {row + 1}
                    </span>
                    {name}
                  </th>
                  {names.map((other, column) => {
                    if (row === column)
                      return (
                        <td key={column} className="text-center text-xs text-muted">
                          Same
                        </td>
                      );
                    const index = indexOf(row, column);
                    const { percent } = pairs[index];
                    return (
                      <td key={column} className="p-0">
                        <button
                          type="button"
                          aria-pressed={pairs[index] === pair}
                          aria-label={`${name} and ${other}, ${percent.toFixed(0)} percent overlap`}
                          onClick={() => setChosen(index)}
                          className={`h-11 w-full min-w-11 cursor-pointer rounded-sm font-semibold tabular-nums aria-pressed:outline-2 aria-pressed:outline-ink ${colorOf(percent)}`}
                        >
                          {percent.toFixed(0)}%
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted">
          {STEPS.toReversed().map(({ label, color }) => (
            <li key={label} className="flex items-center gap-1.5">
              <span aria-hidden className={`size-3.5 rounded-[3px] ${color}`} />
              {label}
            </li>
          ))}
        </ul>
      </section>
      <SharedStocks pair={pair} a={names[pair.a]} b={names[pair.b]} />
    </div>
  );
}

function SharedStocks({ pair, a, b }: { pair: Pair; a: string; b: string }) {
  const rest = pair.percent - pair.top.reduce((sum, stock) => sum + stock.shared, 0);
  const more = pair.count - pair.top.length;
  return (
    <section aria-live="polite" className="panel flex min-w-0 flex-[1_1_340px] flex-col gap-3">
      <h2 className="text-[15px] font-semibold">
        {a} and {b}: {pair.count} shared {pair.count === 1 ? "stock" : "stocks"}
      </h2>
      {pair.count === 0 ? (
        <p className="text-muted">These two funds hold no stock in common.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table min-w-[340px]">
            <thead>
              <tr>
                <th scope="col">Stock</th>
                <th scope="col" className="num whitespace-normal!">
                  {a}
                </th>
                <th scope="col" className="num whitespace-normal!">
                  {b}
                </th>
                <th scope="col" className="num">
                  Shared
                </th>
              </tr>
            </thead>
            <tbody>
              {pair.top.map((stock) => (
                <tr key={stock.isin}>
                  <th scope="row">{stock.name}</th>
                  <td className="num">{stock.a.toFixed(1)}%</td>
                  <td className="num">{stock.b.toFixed(1)}%</td>
                  <td className="num">{stock.shared.toFixed(1)}%</td>
                </tr>
              ))}
              {more > 0 && (
                <tr>
                  <th scope="row" className="font-normal! text-muted">
                    {more} more {more === 1 ? "stock" : "stocks"}
                  </th>
                  <td />
                  <td />
                  <td className="num">{rest.toFixed(1)}%</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
