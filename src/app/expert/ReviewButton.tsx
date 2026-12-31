"use client";

import { useState, useTransition } from "react";
import { reviewNow } from "./actions";

export function ReviewButton({ last }: { last: string }) {
  const [problem, setProblem] = useState("");
  const [pending, startTransition] = useTransition();

  function review() {
    setProblem("");
    startTransition(async () => {
      const result = await reviewNow().catch(() => null);
      if (!result) setProblem("The app did not respond. Check that it is still running, then try again.");
      else if (!result.ok) setProblem(result.message);
    });
  }

  return (
    <>
      <div className="-mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5">
        <p aria-live="polite" className="text-muted">{pending ? "Reviewing your funds. This can take a minute." : last}</p>
        <button type="button" className="button-main" disabled={pending} onClick={review}>
          {pending ? "Reviewing" : "Review my funds"}
        </button>
      </div>
      {problem && <p role="alert" className="rounded-md bg-review px-4.5 py-3 text-on-review">{problem}</p>}
    </>
  );
}
