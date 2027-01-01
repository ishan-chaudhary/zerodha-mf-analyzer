"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useState } from "react";
import type { ExpertMessage } from "@/agent/messages";
import { Figures } from "./Figures";
import { currentStep, Lookups } from "./Lookups";
import { readable } from "./ReviewPanel";

/**
 * `useChat` is explained in ReviewPanel.tsx. By default it sends the whole conversation each time.
 * Here each question stands alone, so `prepareSendMessagesRequest` sends only the last one.
 */
const transport = new DefaultChatTransport<ExpertMessage>({
  api: "/api/expert/ask",
  prepareSendMessagesRequest: ({ messages }) => ({
    body: {
      question: messages
        .at(-1)
        ?.parts.map((part) => (part.type === "text" ? part.text : ""))
        .join(""),
    },
  }),
});

export function AskBox() {
  // The SDK leaves the text field to you: it only handles the messages.
  const [input, setInput] = useState("");
  const [stopped, setStopped] = useState(false);
  const { messages, sendMessage, setMessages, status, error, stop, clearError } = useChat<ExpertMessage>({ transport });
  const running = status === "submitted" || status === "streaming";
  const question = messages
    .find((message) => message.role === "user")
    ?.parts.find((part) => part.type === "text")?.text;
  const parts = messages.find((message) => message.role === "assistant")?.parts ?? [];
  const answer = parts.find((part) => part.type === "data-answer")?.data;

  function send() {
    const text = input.trim();
    if (!text || running) return;
    clearError();
    setStopped(false);
    setMessages([]);
    void sendMessage({ text });
  }

  return (
    <section className="panel flex flex-col gap-3">
      <label htmlFor="ask" className="text-[15px] font-semibold">
        Ask about your funds
      </label>
      <form
        className="flex flex-wrap gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input
          id="ask"
          value={input}
          maxLength={500}
          autoComplete="off"
          aria-describedby="ask-privacy"
          placeholder="Which of my funds costs the most?"
          onChange={(event) => setInput(event.target.value)}
          className="min-h-11 min-w-0 flex-[1_1_240px] rounded-md border border-edge bg-ground px-3.5"
        />
        {running ? (
          // The keys keep these two apart. Without them React turns Stop into Ask during the click, and the click then sends the form again.
          <button
            key="stop"
            type="button"
            className="button-quiet"
            onClick={() => {
              setStopped(true);
              void stop();
            }}
          >
            Stop
          </button>
        ) : (
          <button key="ask" type="submit" className="button-quiet" disabled={!input.trim()}>
            Ask
          </button>
        )}
      </form>
      <p id="ask-privacy" className="text-[13px] text-muted">
        Your question goes to Gemini, so leave out amounts and personal details. Each question is answered on its own.
      </p>
      {question && <p className="font-semibold">{question}</p>}
      <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
        {running && !answer && <p className="text-muted">{currentStep(parts)}</p>}
        {error && <p className="text-on-review">{readable(error)}</p>}
        {answer?.answer && <p className="max-w-[70ch] whitespace-pre-line">{answer.answer}</p>}
        {answer?.note && <p className="max-w-[70ch] text-[13px] text-muted">Gemini adds, unchecked: {answer.note}</p>}
        {stopped && !running && <p className="text-muted">Stopped</p>}
        {answer && <Figures quotes={answer.quotes} />}
      </div>
      <Lookups parts={parts} />
    </section>
  );
}
