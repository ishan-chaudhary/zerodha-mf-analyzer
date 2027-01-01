"use client";

import { useState, type FormEvent } from "react";
import { addUp, type Entry } from "@/analytics/netWorth";
import type { Source } from "@/db/netWorth";
import { formatDate, formatGain, formatRupees } from "../format";
import { saveNetWorth } from "./actions";
import { AddSource } from "./AddSource";
import { clearDraft, keepDraft, readAmount, readDraft, type Draft } from "./draft";
import { Field } from "./Field";
import { useAction } from "./useAction";

/** A value the app already knows, to fill in with one click. */
export type Suggestion = { worth: number; invested: number; from: string };

type Props = {
  today: string;
  sources: Source[];
  /** What each source was worth at the last check. */
  last: Entry[];
  lastDate?: string;
  savedDates: string[];
  suggestions: Record<string, Suggestion>;
};

/** Asks for the value of each source, one at a time, then shows everything before saving. */
export function UpdatePanel(props: Props) {
  const [draft, setDraft] = useState<Draft | null>(null); // null while the form is closed
  const [step, setStep] = useState(0);
  const { sources, last } = props;

  function start() {
    const saved = readDraft();
    const firstEmpty = sources.findIndex((source) => readAmount(saved[source.id]?.worth ?? "") === null);
    setDraft(saved);
    setStep(firstEmpty === -1 ? sources.length : firstEmpty);
  }

  if (!draft) {
    if (sources.length === 0) return null;
    return (
      <button type="button" className="button-main self-start" onClick={start}>
        Update my net worth
      </button>
    );
  }

  function change(id: string, values: Draft[string]) {
    const next = { ...draft, [id]: values };
    setDraft(next);
    keepDraft(next);
  }

  const source = sources[step];
  return (
    <section className="panel flex flex-col gap-4">
      {source ? (
        <SourceStep
          key={source.id}
          source={source}
          step={step}
          count={sources.length}
          values={draft[source.id]}
          last={last.find((entry) => entry.sourceId === source.id)}
          lastDate={props.lastDate}
          suggestion={props.suggestions[source.id]}
          onChange={(values) => change(source.id, values)}
          onBack={step > 0 ? () => setStep(step - 1) : undefined}
          onNext={() => setStep(step + 1)}
          onClose={() => setDraft(null)}
        />
      ) : (
        <Review {...props} draft={draft} onEdit={setStep} onClose={() => setDraft(null)} />
      )}
    </section>
  );
}

type SourceStepProps = {
  source: Source;
  step: number;
  count: number;
  values?: Draft[string];
  last?: Entry;
  lastDate?: string;
  suggestion?: Suggestion;
  onChange: (values: Draft[string]) => void;
  onBack?: () => void;
  onNext: () => void;
  onClose: () => void;
};

function SourceStep({ source, step, count, last, lastDate, suggestion, onChange, ...props }: SourceStepProps) {
  const [message, setMessage] = useState("");
  // The invested amount changes less often, so it starts from last time.
  const values = props.values ?? { worth: "", invested: last?.invested?.toString() ?? "" };

  function fill({ worth, invested }: { worth: number; invested: number | null }) {
    setMessage("");
    onChange({ worth: String(worth), invested: invested?.toString() ?? "" });
  }

  function next(event: FormEvent) {
    event.preventDefault();
    if (readAmount(values.worth) === null)
      return setMessage("Enter what it is worth, such as 1,25,000. Use 0 for nothing.");
    if (values.invested.trim() && readAmount(values.invested) === null)
      return setMessage("The invested amount is not a number. Leave it empty if you don't know it.");
    onChange(values); // also keeps an invested amount you left as it was
    props.onNext();
  }

  return (
    <form onSubmit={next} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-[13px] text-muted">
          Step {step + 1} of {count + 1}
        </p>
        <span aria-hidden className="h-1 rounded-full bg-track">
          <span
            className="block h-full rounded-full bg-chart"
            style={{ width: `${((step + 1) / (count + 1)) * 100}%` }}
          />
        </span>
      </div>
      <div>
        <h2 className="text-base font-semibold">{source.name}</h2>
        {source.hint && <p className="text-muted">Where to look: {source.hint}</p>}
      </div>
      <Field
        label="Worth now (₹)"
        value={values.worth}
        onChange={(worth) => onChange({ ...values, worth })}
        inputMode="decimal"
        autoComplete="off"
        autoFocus
      />
      <div className="-mt-1.5 flex flex-wrap gap-x-5 gap-y-2">
        {suggestion && (
          <button type="button" className="cursor-pointer text-link underline" onClick={() => fill(suggestion)}>
            Use {formatRupees(suggestion.worth)} from {suggestion.from}
          </button>
        )}
        {last && lastDate && (
          <button type="button" className="cursor-pointer text-link underline" onClick={() => fill(last)}>
            Same as {formatDate(lastDate)}: {formatRupees(last.worth)}
          </button>
        )}
      </div>
      <Field
        label="Invested so far (₹, optional)"
        value={values.invested}
        onChange={(invested) => onChange({ ...values, invested })}
        inputMode="decimal"
        autoComplete="off"
      />
      {message && (
        <p role="alert" className="text-on-review">
          {message}
        </p>
      )}
      <div className="flex flex-wrap gap-2.5">
        <button className="button-main">Next</button>
        {props.onBack && (
          <button type="button" className="button-quiet" onClick={props.onBack}>
            Back
          </button>
        )}
        <button type="button" className="button-quiet" onClick={props.onClose}>
          Finish later
        </button>
      </div>
    </form>
  );
}

type ReviewProps = Props & { draft: Draft; onEdit: (step: number) => void; onClose: () => void };

function Review({ today, sources, last, savedDates, draft, onEdit, onClose }: ReviewProps) {
  const [date, setDate] = useState(today);
  const { message, pending, run } = useAction();

  const entries = sources.flatMap(({ id }): Entry[] => {
    const worth = readAmount(draft[id]?.worth ?? "");
    return worth === null ? [] : [{ sourceId: id, worth, invested: readAmount(draft[id].invested) }];
  });
  const missing = sources.length - entries.length;

  function save() {
    run(
      () => saveNetWorth({ date, entries }),
      () => {
        clearDraft();
        onClose();
      },
    );
  }

  return (
    <>
      <div>
        <h2 className="text-base font-semibold">Check and save</h2>
        <p className="text-muted">Nothing is saved until you click Save.</p>
      </div>
      <div className="relative overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Source</th>
              <th scope="col" className="num">
                Worth
              </th>
              <th scope="col" className="num">
                Since last time
              </th>
              <th scope="col">
                <span className="sr-only">Change</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sources.map(({ id, name }, i) => {
              const entry = entries.find(({ sourceId }) => sourceId === id);
              const before = last.find(({ sourceId }) => sourceId === id);
              return (
                <tr key={id}>
                  <th scope="row">{name}</th>
                  <td className="num">{entry ? formatRupees(entry.worth) : "Not entered"}</td>
                  <td className="num">{entry && before ? formatGain(entry.worth - before.worth) : "n/a"}</td>
                  <td className="num">
                    <button
                      type="button"
                      className="cursor-pointer text-link underline"
                      aria-label={`Edit ${name}`}
                      onClick={() => onEdit(i)}
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              );
            })}
            <tr>
              <th scope="row">Total</th>
              <td className="num font-semibold">{formatRupees(addUp(entries).worth)}</td>
              <td className="num">
                {last.length > 0 && missing === 0 ? formatGain(addUp(entries).worth - addUp(last).worth) : "n/a"}
              </td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      {/* A new source becomes the step after the last one, which is where this screen is now. */}
      <AddSource />
      <Field label="Date of these values" type="date" value={date} max={today} onChange={setDate} />
      {savedDates.includes(date) && (
        <p className="text-on-watch">You already saved values for {formatDate(date)}. Saving will replace them.</p>
      )}
      {message && (
        <p role="alert" className="text-on-review">
          {message}
        </p>
      )}
      <div className="flex flex-wrap gap-2.5">
        <button type="button" className="button-main" disabled={pending || missing > 0 || !date} onClick={save}>
          {pending ? "Saving" : "Save"}
        </button>
        <button type="button" className="button-quiet" disabled={pending} onClick={() => onEdit(sources.length - 1)}>
          Back
        </button>
        <button type="button" className="button-quiet" disabled={pending} onClick={onClose}>
          Finish later
        </button>
      </div>
    </>
  );
}
