"use client";

import { useState, type FormEvent } from "react";
import { addSource } from "./actions";
import { Field } from "./Field";
import { useAction } from "./useAction";

/** A button that opens a small form for a new source. */
export function AddSource() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [hint, setHint] = useState("");
  const { message, pending, run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    run(
      () => addSource({ name, hint }),
      () => {
        setOpen(false);
        setName("");
        setHint("");
      },
    );
  }

  if (!open) {
    return (
      <button type="button" className="button-quiet self-start" onClick={() => setOpen(true)}>
        Add a source
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-md border border-line p-4">
      <h3 className="font-semibold">Add a source</h3>
      <Field label="Name" value={name} onChange={setName} maxLength={60} placeholder="Gold" autoFocus required />
      <Field
        label="Where to find its value (optional)"
        value={hint}
        onChange={setHint}
        maxLength={200}
        placeholder="Bank app, under Deposits"
      />
      {message && (
        <p role="alert" className="text-on-review">
          {message}
        </p>
      )}
      <div className="flex gap-2.5">
        <button className="button-main" disabled={pending}>
          {pending ? "Adding" : "Add"}
        </button>
        <button type="button" className="button-quiet" disabled={pending} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
