"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "../actionResult";

/** Runs a server action, and keeps its message when it fails. */
export function useAction() {
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult<null>>, onSuccess?: () => void) {
    setMessage("");
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) onSuccess?.();
        else setMessage(result.message);
      } catch {
        setMessage("The app did not respond. Check that it is still running, then try again.");
      }
    });
  }

  return { message, pending, run };
}
