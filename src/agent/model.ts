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
 * The SDK also accepts a plain string such as "google/gemini-4-hydrogen". That sends the request
 * through Vercel's AI Gateway, which charges for this model. Using the Google provider with a key
 * from Google AI Studio uses Google's free tier.
 */
import "server-only"; // Makes the build fail if a client component imports this file.
import { google } from "@ai-sdk/google";
import type { LanguageModel } from "ai";

/**
 * `google(...)` returns a model object. Creating it sends nothing: it is a description of "this
 * model, reached this way" that you hand to `generateText`.
 *
 * It reads the key from the GOOGLE_GENERATIVE_AI_API_KEY environment variable, and only when a
 * request is made. That is why the app starts and builds without a key.
 */
export const model: LanguageModel = google("gemini-4-hydrogen");
