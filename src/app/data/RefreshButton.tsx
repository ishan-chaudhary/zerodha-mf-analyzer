"use client";

import { useState, useTransition } from "react";
import { refreshNow } from "./actions";

export function RefreshButton({ last }: { last: string }) {
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function refresh() {
    setMessage("");
    startTransition(async () => {
      const result = await refreshNow().catch(() => null);
      if (!result) setMessage("The app did not respond. Check that it is still running, then try again.");
      else if (!result.ok) setMessage(result.message);
      else if (result.data.problems > 0) setMessage("Some data could not be refreshed. See Fund data below.");
      else setMessage("Everything is refreshed.");
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5">
      <p aria-live="polite" className="text-muted">
        {pending
          ? "Getting prices and fund details. This can take a minute."
          : [last, message].filter(Boolean).join(". ")}
      </p>
      <button type="button" className="button-quiet" disabled={pending} onClick={refresh}>
        {pending ? "Refreshing" : "Refresh now"}
      </button>
    </div>
  );
}
