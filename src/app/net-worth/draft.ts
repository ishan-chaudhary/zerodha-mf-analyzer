import { parseNumber } from "@/importers/numbers";

/** What you have typed so far, by source ID. */
export type Draft = Record<string, { worth: string; invested: string }>;

// Collecting the values can take a while, so a reload must not lose them. This stays in your browser.
const KEY = "net-worth-draft";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // older values would be wrong by now

export function readDraft(): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { at: number; draft: Draft } | null;
    return saved && Date.now() - saved.at < MAX_AGE_MS ? saved.draft : {};
  } catch {
    return {};
  }
}

export function keepDraft(draft: Draft) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), draft }));
  } catch {
    // Without storage the form still works. Only a reload would lose what was typed.
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}

/** "₹1,25,000" -> 125000. Null when it is empty, unclear or below zero. */
export function readAmount(text: string): number | null {
  const amount = parseNumber(text);
  return amount !== null && amount >= 0 ? amount : null;
}
