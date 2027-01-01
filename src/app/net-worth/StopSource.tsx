"use client";

import { stopSource } from "./actions";
import { useAction } from "./useAction";

export function StopSource({ id, name }: { id: string; name: string }) {
  const { message, pending, run } = useAction();
  return (
    <>
      <button
        type="button"
        className="cursor-pointer text-muted underline hover:text-ink"
        aria-label={`Stop tracking ${name}`}
        disabled={pending}
        onClick={() => {
          const question = `Stop asking for ${name}? Your saved values stay. Add it again with the same name to bring it back.`;
          if (window.confirm(question)) run(() => stopSource(id));
        }}
      >
        Stop tracking
      </button>
      {message && <span role="alert"> {message}</span>}
    </>
  );
}
