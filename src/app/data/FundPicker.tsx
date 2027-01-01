"use client";

import { useState, useTransition } from "react";
import type { Scheme } from "@/sources/amfi";
import { formatNumber } from "../format";
import { searchFunds } from "./actions";

type Props = {
  fundName: string;
  candidates: Scheme[];
  value: string;
  onChange: (schemeCode: string) => void;
};

/** Picks the official fund for a row we could not match: from our guesses, or by searching them all. */
export function FundPicker({ fundName, candidates, value, onChange }: Props) {
  const [options, setOptions] = useState(candidates);
  const [message, setMessage] = useState(candidates.length ? "" : "No similar fund found. Search for it.");
  const [pending, startTransition] = useTransition();

  function search(form: FormData) {
    const query = String(form.get("query"));
    startTransition(async () => {
      const result = await searchFunds(query).catch(() => null);
      if (!result?.ok) return setMessage(result?.message ?? "The search failed. Try again.");
      if (result.data.length === 0) return setMessage("No fund found. Try fewer words.");
      setMessage(`${result.data.length} found. Choose one from the list.`);
      setOptions(result.data);
      onChange("");
    });
  }

  return (
    <div className="flex max-w-lg flex-col gap-2">
      <select
        aria-label={`Official fund for ${fundName}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 rounded-md border border-edge bg-ground px-3"
      >
        <option value="">Choose a fund</option>
        {options.map((scheme) => (
          <option key={scheme.schemeCode} value={scheme.schemeCode}>
            {scheme.name} ({planLabel(scheme)}, price {formatNumber(scheme.nav)})
          </option>
        ))}
      </select>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          search(new FormData(event.currentTarget));
        }}
      >
        <input
          name="query"
          required
          aria-label={`Search all funds for ${fundName}`}
          placeholder="Search all funds"
          className="min-h-11 min-w-0 flex-1 rounded-md border border-edge bg-ground px-3"
        />
        <button type="submit" className="button-quiet" disabled={pending}>
          {pending ? "Searching" : "Search"}
        </button>
      </form>
      <p aria-live="polite" className="text-xs text-on-review empty:hidden">
        {message}
      </p>
    </div>
  );
}

/** "Direct, Growth" */
export function planLabel({ plan, option }: Scheme): string {
  const name = { direct: "Direct", regular: "Regular", other: "" }[plan];
  return [name, option].filter(Boolean).join(", ") || "Plan not stated";
}
