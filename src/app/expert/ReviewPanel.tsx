"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useTransition, type ReactNode } from "react";
import type { ExpertMessage } from "@/agent/messages";
import { showNewReview } from "./actions";
import { currentStep } from "./Lookups";
import { VerdictCard } from "./VerdictCard";

/**
 * `useChat` is the browser half of the AI SDK. It sends a message to our route, reads the stream that
 * comes back, and re-renders this component each time a part arrives. The name says chat, but a
 * review is the same thing: one message out, one growing message back.
 *
 * The transport says where to send it. This one lives outside the component, so it is made only once.
 */
const transport = new DefaultChatTransport<ExpertMessage>({
  api: "/api/expert/review",
  prepareSendMessagesRequest: () => ({ body: {} }),
});

/** The review button. Shows verdicts as they arrive, and the saved review (`children`) otherwise. */
export function ReviewPanel({ last, fundCount, children }: { last: string; fundCount: number; children: ReactNode }) {
  const [updating, startTransition] = useTransition();
  const { messages, sendMessage, setMessages, status, error, stop, clearError } = useChat<ExpertMessage>({
    transport,
    onFinish: ({ isError, isAbort, isDisconnect }) => {
      if (isError || isAbort || isDisconnect) return;
      // The review is saved now. Load it from the server, then drop the live version.
      startTransition(async () => {
        await showNewReview();
        setMessages([]);
      });
    },
  });

  // "submitted": sent, nothing back yet. "streaming": parts are coming in. Then "ready" or "error".
  const running = status === "submitted" || status === "streaming";
  const busy = running || updating;
  // Everything the expert did is in the `parts` of its one message, in order of arrival.
  const parts = messages.findLast((message) => message.role === "assistant")?.parts ?? [];
  const verdicts = parts.filter((part) => part.type === "data-verdict");

  function review() {
    clearError();
    setMessages([]);
    void sendMessage({ text: "Review all my funds." });
  }

  return (
    <>
      <div className="-mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5">
        <p aria-live="polite" className="text-muted">
          {!busy ? last : verdicts.length > 0 ? `Checked ${verdicts.length} of ${fundCount} funds` : currentStep(parts)}
        </p>
        <div className="flex gap-2.5">
          {running && (
            <button
              type="button"
              className="button-quiet"
              onClick={() => {
                void stop();
                setMessages([]);
              }}
            >
              Stop
            </button>
          )}
          <button type="button" className="button-main" disabled={busy} onClick={review}>
            {busy ? "Reviewing" : "Review my funds"}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-review px-4.5 py-3 text-on-review">
          {readable(error)}
        </p>
      )}
      {busy && verdicts.length > 0 ? (
        <div className="grid gap-3.5 xl:grid-cols-2">
          {verdicts.map(({ data }) => (
            <VerdictCard key={data.schemeCode} {...data} />
          ))}
        </div>
      ) : (
        children
      )}
    </>
  );
}

/** Our route sends its own messages. A TypeError means that there was no reply at all. */
export const readable = (error: Error) =>
  error instanceof TypeError
    ? "The app did not respond. Check that it is still running, then try again."
    : error.message;
