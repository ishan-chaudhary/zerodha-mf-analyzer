"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Preview } from "@/services/importHoldings";
import { formatNumber, formatPercent, formatRupees } from "../format";
import { Strip } from "../Strip";
import { confirmUpload, previewUpload, type ActionResult } from "./actions";
import { MAX_FILE_BYTES, TOO_LARGE } from "./limits";

export function UploadForm({ today, lastUpload }: { today: string; lastUpload: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  /** Runs a server action and shows its message if it fails. */
  function run<T>(action: () => Promise<ActionResult<T>>, onSuccess: (data: T) => void) {
    setMessage("");
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) onSuccess(result.data);
        else setMessage(result.message);
      } catch {
        setMessage("The app did not respond. Check that it is still running, then try again.");
      }
    });
  }

  function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return setMessage(TOO_LARGE);
    const form = new FormData();
    form.set("file", file);
    run(() => previewUpload(form), setPreview);
  }

  return (
    <>
      {message && (
        <p role="alert" className="rounded-md bg-review px-4.5 py-3 text-on-review">{message}</p>
      )}
      {preview ? (
        <PreviewPanel
          preview={preview}
          today={today}
          pending={pending}
          onCancel={() => {
            setPreview(null);
            setMessage("");
          }}
          onConfirm={(asOf, codes) =>
            run(
              () =>
                confirmUpload({
                  asOf,
                  fileHash: preview.fileHash,
                  rows: preview.rows.map(({ holding }, i) => ({ holding, schemeCode: codes[i] })),
                }),
              () => router.push("/"),
            )
          }
        />
      ) : (
        <section className="panel flex flex-col gap-3">
          <h2 className="text-[15px] font-semibold">Zerodha holdings</h2>
          <p className="text-muted">Your current units and average cost.</p>
          <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (!pending) upload(event.dataTransfer.files[0]);
            }}
            className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-md border border-dashed border-edge p-5"
          >
            <label className="button-main has-disabled:cursor-wait has-disabled:opacity-50 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-action">
              {pending ? "Reading file" : "Choose file"}
              <input
                type="file"
                accept=".csv,.xlsx"
                className="sr-only"
                disabled={pending}
                onChange={(event) => {
                  upload(event.target.files?.[0]);
                  event.target.value = ""; // so the same file can be chosen again
                }}
              />
            </label>
            <span className="text-muted">or drop a CSV or XLSX file here</span>
          </div>
          <p className="text-muted" aria-live="polite">
            {pending ? "Reading your file. A new file format takes a little longer." : lastUpload}
          </p>
        </section>
      )}
    </>
  );
}

type PreviewPanelProps = {
  preview: Preview;
  today: string;
  pending: boolean;
  onCancel: () => void;
  onConfirm: (asOf: string, schemeCodes: string[]) => void;
};

function PreviewPanel({ preview, today, pending, onCancel, onConfirm }: PreviewPanelProps) {
  const { rows, summary } = preview;
  const [asOf, setAsOf] = useState(today);
  const [codes, setCodes] = useState(() =>
    rows.map(({ match }) => (match.status === "matched" ? match.scheme.schemeCode : "")),
  );
  const unmatched = codes.filter((code) => !code).length;

  return (
    <>
      <Strip
        items={[
          { label: "Funds found", value: String(rows.length) },
          { label: "Worth now", value: formatRupees(summary.current) },
          { label: "Invested", value: formatRupees(summary.invested) },
          { label: "Gain %", value: formatPercent(summary.gainPercent) },
        ]}
      />
      <section className="panel flex flex-col gap-3">
        <h2 className="text-[15px] font-semibold">Check your funds</h2>
        <div className="overflow-x-auto">
          <table className="data-table min-w-[860px]">
            <thead>
              <tr>
                <th scope="col">In your file</th>
                <th scope="col">Official fund</th>
                <th scope="col" className="num">Units</th>
                <th scope="col" className="num">Invested</th>
                <th scope="col" className="num">Worth</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ holding, match }, i) => (
                <tr key={i}>
                  <th scope="row">{holding.fundName}</th>
                  <td>
                    {match.status === "matched" ? (
                      <>
                        {match.scheme.name}
                        <div className="text-xs text-muted">Direct Growth, {match.scheme.isin}</div>
                      </>
                    ) : match.candidates.length === 0 ? (
                      <span className="text-on-review">No similar fund found</span>
                    ) : (
                      <select
                        aria-label={`Official fund for ${holding.fundName}`}
                        value={codes[i]}
                        onChange={(event) => setCodes(codes.map((code, j) => (j === i ? event.target.value : code)))}
                        className="min-h-11 w-full max-w-md rounded-md border border-edge bg-ground px-3"
                      >
                        <option value="">Choose a fund</option>
                        {match.candidates.map((scheme) => (
                          <option key={scheme.schemeCode} value={scheme.schemeCode}>
                            {scheme.name} ({scheme.isin}, price {formatNumber(scheme.nav)})
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="num">{formatNumber(holding.quantity)}</td>
                  <td className="num">{formatRupees(holding.investedValue)}</td>
                  <td className="num">{formatRupees(holding.currentValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            onConfirm(asOf, codes);
          }}
        >
          <label className="flex flex-col gap-1 text-muted">
            As of
            <input
              type="date"
              required
              max={today}
              value={asOf}
              onChange={(event) => setAsOf(event.target.value)}
              className="min-h-11 rounded-md border border-edge bg-ground px-3 text-ink"
            />
          </label>
          <button type="submit" className="button-main" disabled={pending || unmatched > 0}>
            {pending ? "Saving" : "Save holdings"}
          </button>
          <button type="button" className="button-quiet" disabled={pending} onClick={onCancel}>
            Cancel
          </button>
          {unmatched > 0 && (
            <p className="py-3 text-on-review">
              {unmatched === 1 ? "1 fund still needs" : `${unmatched} funds still need`} a match.
            </p>
          )}
        </form>
      </section>
    </>
  );
}
