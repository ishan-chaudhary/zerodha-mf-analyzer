"use client";

import { useState, useTransition } from "react";
import type { fundsNeedingFile } from "@/services/stockLists";
import { formatMonth } from "../format";
import { uploadStockLists } from "./actions";
import { MAX_STOCK_FILE_BYTES, STOCK_FILE_TOO_LARGE } from "./limits";

type Needed = ReturnType<typeof fundsNeedingFile>;

/** Funds whose stock list you have to fetch yourself, with where to get it and a place to put it. */
export function NeedsFile({ funds }: { funds: Needed }) {
  const [messages, setMessages] = useState<{ ok: boolean; text: string }[]>([]);
  const [pending, startTransition] = useTransition();

  function upload(files: File[]) {
    if (files.length === 0) return;
    setMessages([]);
    startTransition(async () => {
      for (const file of files) {
        const message = await uploadOne(file);
        setMessages((old) => [...old, message]);
      }
    });
  }

  if (funds.length === 0 && messages.length === 0) return null;
  const houses = [...Map.groupBy(funds, (fund) => fund.fundHouse)];
  return (
    <section className="flex flex-col gap-3.5 rounded-md border border-needs-edge bg-needs p-4.5 text-on-needs">
      {funds.length > 0 && (
        <>
          <div className="flex flex-col gap-1">
            <h2 className="text-[15px] font-semibold text-ink">
              {funds.length === 1 ? `${funds[0].fundName} needs a file` : `${funds.length} funds need a file`}
            </h2>
            <p>
              {funds.every((fund) => !fund.problem) &&
                "These fund house websites don't allow automatic downloads. To skip this step, add a free BharatStock key (see the README). Or "}
              {funds.every((fund) => !fund.problem) ? "get" : "Get"} the {formatMonth(funds[0].month)} monthly portfolio
              file from the fund house&apos;s website, then upload it here.
            </p>
          </div>
          <ul className="flex flex-col gap-3">
            {houses.map(([house, list]) => (
              <li
                key={house}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 border-t border-needs-edge pt-3"
              >
                <div>
                  <p className="font-semibold text-ink">{list.map((fund) => fund.fundName).join(", ")}</p>
                  {list
                    .flatMap((fund) => fund.problem ?? [])
                    .map((problem, i) => (
                      <p key={i} className="text-[13px]">
                        The automatic download failed: {problem}
                      </p>
                    ))}
                </div>
                <a href={list[0].page} target="_blank" rel="noreferrer" className="button-quiet">
                  Open {house.replace(/ Mutual Fund$/, "")} page
                </a>
              </li>
            ))}
          </ul>
          <label className="button-main self-start has-disabled:cursor-wait has-disabled:opacity-50 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-action">
            {pending ? "Reading files" : "Upload files"}
            <input
              type="file"
              multiple
              accept=".xlsx,.zip"
              className="sr-only"
              disabled={pending}
              onChange={(event) => {
                upload([...(event.target.files ?? [])]);
                event.target.value = ""; // so the same file can be chosen again
              }}
            />
          </label>
        </>
      )}
      <ul aria-live="polite" className="flex flex-col gap-1 empty:hidden">
        {messages.map(({ ok, text }, i) => (
          <li key={i} className={ok ? "text-on-keep" : "text-on-review"}>
            {text}
          </li>
        ))}
      </ul>
    </section>
  );
}

async function uploadOne(file: File): Promise<{ ok: boolean; text: string }> {
  if (file.size > MAX_STOCK_FILE_BYTES) return { ok: false, text: `${file.name}: ${STOCK_FILE_TOO_LARGE}` };
  const form = new FormData();
  form.set("file", file);
  const result = await uploadStockLists(form).catch(() => null);
  if (!result)
    return {
      ok: false,
      text: `${file.name}: the app did not respond. Check that it is still running, then try again.`,
    };
  if (!result.ok) return { ok: false, text: `${file.name}: ${result.message}` };
  return { ok: true, text: `Saved the ${formatMonth(result.data.asOf)} list of ${result.data.saved.join(", ")}.` };
}
