/**
 * Asks Gemini which column of an uploaded file means what.
 *
 * WHERE THIS SITS
 *   upload -> readSheet -> [mapColumns] -> toHoldings -> matchFund -> preview
 *
 * Zerodha calls a column "Avg. cost" today and may call it "Buy average" tomorrow. Matching names
 * by meaning is something a language model does well. Copying numbers exactly is not, so Gemini
 * only ever answers "which column is the average cost?" and our own code reads the numbers.
 *
 * PRIVACY
 * Gemini sees the column names and a few invented rows. Your real rows never leave this computer.
 * Column names come from the file, so they are checked for personal details before anything is sent.
 */
import "server-only";
import {
  APICallError,
  generateText,
  LoadAPIKeyError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
} from "ai";
import type { LanguageModel } from "ai";
import { z } from "zod";
import { model } from "@/agent/model";
import { parseNumber } from "./numbers";
import { ImportError, type Sheet } from "./readSheet";

/**
 * The shape of the answer we want.
 *
 * This one zod schema does three jobs:
 *   1. The SDK converts it to JSON Schema and sends it to Gemini, which must reply in that shape.
 *   2. The SDK checks the reply against it, so malformed JSON never reaches our code.
 *   3. TypeScript works out the `ColumnMapping` type from it, so the type can't drift.
 *
 * `.describe()` is not a code comment. The text is sent to the model with the field, so treat it
 * as part of the prompt: it is the best place for an instruction about a single field.
 *
 * `.nullable()` gives the model an honest way to say "this file doesn't have one". Without it, a
 * model that must fill in every field will usually invent something.
 */
export const columnMappingSchema = z.object({
  fundName: z.string().describe("Column with the name of the mutual fund"),
  quantity: z.string().describe("Column with the number of units held"),
  averageCost: z.string().describe("Column with the average price paid for one unit"),
  lastPrice: z.string().describe("Column with the latest price (NAV) of one unit"),
  currentValue: z.string().describe("Column with what the whole holding is worth now, not the profit"),
  investedValue: z
    .string()
    .nullable()
    .describe("Column with the total amount paid for the holding, or null if there is none"),
  isin: z
    .string()
    .nullable()
    .describe("Column with the ISIN, a 12 character ID starting with INF, or null if there is none"),
});

/** Each value is the exact name of a column in the file. */
export type ColumnMapping = z.infer<typeof columnMappingSchema>;

/**
 * Rules that hold for every request. See `instructions` below for why they are separate from the
 * data.
 */
const INSTRUCTIONS = `You match the columns of a mutual fund holdings file from an Indian broker to known fields.
Answer with column names copied exactly from the "columns" list, including punctuation and capitals.
Never answer with a name that is not in the list, and never use one column for two fields.
The sample rows are invented. Use them only to see which columns hold text and which hold numbers.
LTP means last traded price. For a mutual fund that is the latest NAV.`;

/** Three rows that keep only one fact about each real column: whether it holds text or numbers. */
export function makeSampleRows(sheet: Sheet): string[][] {
  const realCells = new Set(sheet.rows.flat());
  const invented = ["7.7", "88.8", "999.9", "6.6", "55.5", "444.4", "3.3", "22.2", "111.1"].filter(
    (value) => !realCells.has(value),
  );
  return [0, 1, 2].map((row) =>
    sheet.headers.map((_, column) => {
      const filled = sheet.rows.map((cells) => cells[column]).filter(Boolean);
      const holdsNumbers = filled.length > 0 && filled.every((cell) => parseNumber(cell) !== null);
      return holdsNumbers ? invented[row % invented.length] : `Example ${row + 1}`;
    }),
  );
}

/**
 * @param llm The model to ask. The app uses the default. Tests pass in `MockLanguageModelV4` from
 *   "ai/test", a stand-in with a canned reply, so they are fast, free and work offline. Taking the
 *   model as a parameter is the usual way to make AI SDK code testable.
 */
export async function mapColumns(sheet: Sheet, llm: LanguageModel = model): Promise<ColumnMapping> {
  if (sheet.headers.some((header) => PERSONAL.test(header))) {
    throw new ImportError(
      "The column names in this file seem to include personal details, so nothing was sent to Gemini. Remove the rows above the table and try again.",
    );
  }
  const mapping = await askModel(sheet, llm);

  // The SDK has checked the SHAPE of the answer: every field is a string or null. It can't check
  // that the answer is TRUE. "Units" is a perfectly good string even if the file has no such
  // column. Always follow a structured answer with your own check of the facts. toHoldings() adds a
  // second one: it makes sure the numbers multiply up correctly.
  const used = Object.values(mapping).filter((column) => column !== null);
  const allExist = used.every((column) => sheet.headers.includes(column));
  if (!allExist || new Set(used).size !== used.length) throw new ImportError(UNCLEAR);

  // `null` means "the file has no such column", and that can be checked too.
  const missedInvested = !mapping.investedValue && sheet.headers.some((header) => /invest/i.test(header));
  if (missedInvested) throw new ImportError(UNCLEAR);
  return mapping;
}

/** A client ID, a PAN, an email address, a phone or account number, or a label for one of them. */
const PERSONAL = /\b[A-Z]{2,3}\d{4}\b|\b[A-Z]{5}\d{4}[A-Z]\b|@|\d{6,}|\bclient\b|\bPAN\b/i;

const UNCLEAR = "Gemini could not work out the columns in this file. Check that it is a Zerodha holdings file.";

async function askModel(sheet: Sheet, llm: LanguageModel): Promise<ColumnMapping> {
  try {
    /**
     * `generateText` sends one request and waits for the complete reply. Despite its name it is
     * also how you get structured data: that is what the `output` option is for.
     *
     * Its sibling `streamText` takes the same options but gives you the reply piece by piece as it
     * is written. That suits a chat box, where someone is reading along. Here nothing is useful
     * until the whole answer is in, so `generateText` is simpler.
     *
     * The returned object holds more than the answer. `result.usage` has the token counts, which
     * is what you pay for, and `result.finishReason` says why the model stopped.
     */
    const result = await generateText({
      model: llm,

      // `instructions` are the standing rules: who the model is and how to behave. `prompt` is the
      // input for this one request. Models give instructions more weight, so keeping them apart
      // makes it harder for text inside an uploaded file to change the rules. (Older versions of
      // the SDK, and many tutorials, call this option `system`.)
      instructions: INSTRUCTIONS,
      prompt: JSON.stringify({ columns: sheet.headers, sampleRows: makeSampleRows(sheet) }),

      // `Output.object` switches from free text to structured data. Others exist too, such as
      // `Output.array` for a list and `Output.choice` to pick one of several words.
      output: Output.object({ schema: columnMappingSchema }),

      // The SDK retries by itself, with growing pauses, when the failure looks temporary: network
      // trouble, a busy server or a rate limit. The default is 2 retries.
      maxRetries: 2,
      // `timeout` takes a number of milliseconds, or an object. `totalMs` is the budget for the whole
      // call, retries included, so the upload screen can't hang. A normal reply takes a
      // second or two, so 30 seconds leaves room for retries. Each HTTP attempt is logged by the
      // fetch wrapper in src/agent/model.ts, so a retry shows up in the server log.
      timeout: { totalMs: 30_000 },

      // There is no `tools` option here. Tools are functions the model can ask us to run, and they
      // are what turn a single call like this into an agent that loops: ask, run a tool, send back
      // the result, ask again. This question needs one answer and no lookups. The fund expert in
      // stage 4 is where tools come in.
    });

    // `output` is a getter, not a plain property: reading it throws if there is no valid answer.
    // Keep it inside the `try`.
    return result.output;
  } catch (error) {
    throw explain(error);
  }
}

/**
 * Turns SDK errors into something worth reading. Every SDK error class has `isInstance`. Prefer it
 * to `instanceof`, which fails if two copies of the SDK end up installed.
 */
function explain(error: unknown): ImportError {
  if (LoadAPIKeyError.isInstance(error)) {
    return new ImportError(
      "Add your Gemini key to .env.local as GOOGLE_GENERATIVE_AI_API_KEY, then restart the app.",
    );
  }
  // APICallError: Gemini replied with an HTTP error. These codes mean the request was refused, which
  // is nearly always a blank or wrong key, so the SDK does not retry them.
  if (APICallError.isInstance(error) && [400, 401, 403].includes(error.statusCode ?? 0)) {
    console.error("Gemini refused the request:", error.message);
    return new ImportError(
      "Gemini refused the request. Check GOOGLE_GENERATIVE_AI_API_KEY in .env.local, then restart the app.",
    );
  }
  // NoObjectGeneratedError: a reply came back, but it wasn't valid JSON or didn't fit the schema.
  // NoOutputGeneratedError: the call finished without a final answer, for example cut off early.
  if (NoObjectGeneratedError.isInstance(error) || NoOutputGeneratedError.isInstance(error)) {
    return new ImportError(UNCLEAR);
  }
  // Everything else: offline, timed out or rate limited. Log it for the developer.
  // The request held no personal data, so neither does the error.
  console.error("Gemini column mapping failed:", error);
  return new ImportError(
    "Gemini could not be reached to read this new file format. Try again in a few minutes.",
  );
}
