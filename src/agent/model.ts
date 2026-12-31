/**
 * The one place that decides which AI model the app uses.
 *
 * HOW THE AI SDK IS SPLIT UP
 * The SDK comes in two parts:
 *   1. `ai` has the functions you call: `generateText`, `streamText` and so on. They work the
 *      same way whichever company's model you use.
 *   2. A "provider" package, here `@ai-sdk/google`, knows how to talk to one company's API: its
 *      URL, its login and its request format.
 *
 * Think of `fetch` and an adapter. The rest of the app only knows about part 1, so moving to
 * another model means editing this file and nothing else.
 *
 * WHY GOOGLE DIRECTLY
 * The SDK also accepts a plain string such as "google/gemini-3.5-flash-lite". That sends the request
 * through Vercel's AI Gateway, which charges for this model. Using the Google provider with a key
 * from Google AI Studio uses Google's free tier.
 */
import "server-only"; // Makes the build fail if a client component imports this file.
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { LanguageModel } from "ai";

/**
 * A `fetch` that logs each HTTP request to Gemini before handing back the response.
 *
 * The provider calls `fetch` once per HTTP attempt. When the SDK retries after a 429 or 503, that
 * is another call here, so each retry gets its own log line. The SDK exposes no per-retry callback,
 * so this is the place to see them.
 *
 * Only the status and the time are logged. The URL and headers are not, because they carry the key.
 */
const loggedFetch: typeof fetch = async (input, init) => {
  const started = Date.now();
  try {
    const response = await fetch(input, init);
    console.log(`[gemini] HTTP ${response.status} after ${Date.now() - started} ms`);
    return response;
  } catch (error) {
    // Reached when the request never got a reply, for example when the total timeout aborts it.
    console.error(`[gemini] no reply after ${Date.now() - started} ms:`, error);
    throw error;
  }
};

/**
 * `createGoogleGenerativeAI` builds a provider with settings. `google` is the same provider with no
 * settings. Passing `fetch` is the only change, so the app gets the logging above.
 *
 * It still reads GOOGLE_GENERATIVE_AI_API_KEY from the environment, and only when a request is
 * made. That is why the app starts and builds without a key.
 */
const gemini = createGoogleGenerativeAI({ fetch: loggedFetch });

/**
 * `gemini(...)` returns a model object. Creating it sends nothing: it is a description of "this
 * model, reached this way" that you hand to `generateText`.
 *
 * Why Flash-Lite: matching column names is a small job, and small models answer faster. In December
 * 2026 it took 1 to 2 seconds, while the larger gemini-4-hydrogen was overloaded and took 40 or
 * more. Pick the smallest model that gets the job right, and a stronger one only where it matters.
 */
export const model: LanguageModel = gemini("gemini-3.5-flash-lite");
