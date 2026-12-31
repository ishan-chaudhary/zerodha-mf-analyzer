import { APICallError, LoadAPIKeyError, RetryError } from "ai";

/**
 * What to tell the user when a request to Gemini failed. Null when the cause is something else.
 *
 * Every SDK error class has `isInstance`. Prefer it to `instanceof`, which fails if two copies of the
 * SDK end up installed.
 */
export function geminiProblem(error: unknown): string | null {
  // After its own retries run out, the SDK wraps the failures in a RetryError. The last one says most.
  if (RetryError.isInstance(error)) return geminiProblem(error.lastError);

  if (LoadAPIKeyError.isInstance(error)) {
    return "Add your Gemini key to .env.local as GOOGLE_GENERATIVE_AI_API_KEY, then restart the app.";
  }
  // APICallError: Gemini replied with an HTTP error.
  if (!APICallError.isInstance(error)) return null;
  // These codes mean the request was refused, nearly always because of a blank or wrong key.
  if ([400, 401, 403].includes(error.statusCode ?? 0)) {
    console.error("Gemini refused the request:", error.message);
    return "Gemini refused the request. Check GOOGLE_GENERATIVE_AI_API_KEY in .env.local, then restart the app.";
  }
  if (error.statusCode === 429) return "You have reached Gemini's free limit for now. Try again in a minute, or tomorrow.";
  return null;
}
