"use client";

import { useState, useTransition } from "react";
import type { ExpertAnswer } from "@/agent/expert";
import { ask } from "./actions";
import { Figures } from "./Figures";

export function AskBox() {
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<{ question: string; answer?: ExpertAnswer; problem?: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function send() {
    const text = question.trim();
    if (!text || pending) return;
    setAsked(null);
    startTransition(async () => {
      const result = await ask(text).catch(() => null);
      if (!result) setAsked({ question: text, problem: "The app did not respond. Check that it is still running, then try again." });
      else setAsked(result.ok ? { question: text, answer: result.data } : { question: text, problem: result.message });
    });
  }

  return (
    <section className="panel flex flex-col gap-3">
      <label htmlFor="ask" className="text-[15px] font-semibold">Ask about your funds</label>
      <form
        className="flex flex-wrap gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input
          id="ask"
          value={question}
          maxLength={500}
          autoComplete="off"
          aria-describedby="ask-privacy"
          placeholder="Which of my funds costs the most?"
          onChange={(event) => setQuestion(event.target.value)}
          className="min-h-11 min-w-0 flex-[1_1_240px] rounded-md border border-edge bg-ground px-3.5"
        />
        <button type="submit" className="button-quiet" disabled={pending || !question.trim()}>{pending ? "Asking" : "Ask"}</button>
      </form>
      <p id="ask-privacy" className="text-[13px] text-muted">
        Your question goes to Gemini, so leave out amounts and personal details. Each question is answered on its own.
      </p>
      <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
        {pending && <p className="text-muted">Looking it up</p>}
        {asked && (
          <>
            <p className="font-semibold">{asked.question}</p>
            {asked.problem && <p className="text-on-review">{asked.problem}</p>}
            {asked.answer && <p className="max-w-[70ch] whitespace-pre-line">{asked.answer.answer}</p>}
            {asked.answer && <Figures quotes={asked.answer.quotes} />}
          </>
        )}
      </div>
    </section>
  );
}
