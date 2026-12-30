import "server-only";
import { createHash } from "node:crypto";
import type { LanguageModel } from "ai";
import type { Db } from "mongodb";
import { z } from "zod";
import { summarise, type PortfolioSummary } from "@/analytics/portfolio";
import { getMapping, saveMapping } from "@/db/columnMappings";
import { getSchemes } from "@/db/schemes";
import { saveSnapshot } from "@/db/snapshots";
import { toHoldings, type Holding } from "@/importers/holdings";
import { columnMappingSchema, mapColumns, type ColumnMapping } from "@/importers/mapColumns";
import { matchFund, searchSchemes, type Match } from "@/importers/matchFunds";
import { ImportError, readSheet, type Sheet } from "@/importers/readSheet";
import type { Scheme } from "@/sources/amfi";

/** What the import needs from outside. Tests pass in stand-ins for Gemini and AMFI. */
export type Deps = { db: Db; llm?: LanguageModel; loadSchemes?: () => Promise<Scheme[]> };

export type Preview = {
  fileHash: string;
  headers: string[];
  mapping: ColumnMapping;
  rows: { holding: Holding; match: Match }[];
  summary: PortfolioSummary;
};

/** Step 1: read the file and show what was found. Saves no holdings. */
export async function previewImport(
  file: { name: string; bytes: Uint8Array },
  { db, llm, loadSchemes }: Deps,
  { readColumnsAgain = false } = {},
): Promise<Preview> {
  const sheet = await readSheet(file.name, file.bytes);

  const savedMapping = readColumnsAgain ? null : await getMapping(db, sheet.headers);
  const { mapping, holdings } = await readHoldings(sheet, savedMapping, llm);

  const schemes = await schemeList(db, loadSchemes);
  return {
    fileHash: createHash("sha256").update(file.bytes).digest("hex"),
    headers: sheet.headers,
    mapping,
    rows: holdings.map((holding) => ({ holding, match: matchFund(holding, schemes) })),
    summary: summarise(holdings),
  };
}

/** Uses the remembered columns if they work, and asks Gemini if there are none or they fail. */
async function readHoldings(sheet: Sheet, saved: ColumnMapping | null, llm?: LanguageModel) {
  let problem: unknown;
  if (saved) {
    try {
      return { mapping: saved, holdings: toHoldings(sheet, saved) };
    } catch (error) {
      problem = error;
    }
  }
  const mapping = await mapColumns(sheet, llm).catch((error) => {
    throw problem ?? error; // what is wrong with the file is more useful than "Gemini is down"
  });
  return { mapping, holdings: toHoldings(sheet, mapping) };
}

/** Looks through every fund in India, for a holding that could not be matched. */
export async function findSchemes(query: string, { db, loadSchemes }: Deps): Promise<Scheme[]> {
  return searchSchemes(query, await schemeList(db, loadSchemes));
}

const amount = z.number().finite();

export const confirmSchema = z.object({
  asOf: z.iso.date("Choose a valid date."),
  fileHash: z.string().regex(/^[0-9a-f]{64}$/),
  headers: z.array(z.string()).min(1),
  mapping: columnMappingSchema,
  rows: z
    .array(
      z.object({
        schemeCode: z.string(),
        holding: z.object({
          fundName: z.string().min(1),
          isin: z.string().nullable(),
          quantity: amount,
          averageCost: amount,
          lastPrice: amount,
          investedValue: amount,
          currentValue: amount,
        }),
      }),
    )
    .min(1),
});
export type ConfirmInput = z.infer<typeof confirmSchema>;

/** Step 2: save what the user approved. Fund details are looked up again, never taken from the browser. */
export async function confirmImport(
  input: ConfirmInput,
  { db, loadSchemes }: Deps,
): Promise<{ id: string; alreadySaved: boolean }> {
  const parsed = confirmSchema.safeParse(input);
  if (!parsed.success) {
    const badDate = parsed.error.issues.some((issue) => issue.path[0] === "asOf");
    throw new ImportError(badDate ? "Choose a valid date." : "This upload is not valid. Choose the file again.");
  }
  const { asOf, fileHash, headers, mapping, rows } = parsed.data;
  if (asOf > today()) throw new ImportError("The date cannot be in the future.");

  const byCode = new Map((await schemeList(db, loadSchemes)).map((scheme) => [scheme.schemeCode, scheme]));
  const holdings = rows.map(({ holding, schemeCode }) => {
    const scheme = byCode.get(schemeCode);
    if (!scheme) throw new ImportError(`Choose a fund for ${holding.fundName}.`);
    const { isin, category, fundHouse } = scheme;
    return { ...holding, isin, schemeCode, category, fundHouse };
  });
  const result = await saveSnapshot(db, { asOf, fileHash, holdings });
  // Remember Gemini's columns only now that the user has seen the result and approved it.
  await saveMapping(db, headers, mapping);
  return result;
}

/** Today's date on this computer, as YYYY-MM-DD. */
export const today = () => new Date().toLocaleDateString("en-CA");

async function schemeList(db: Db, load?: () => Promise<Scheme[]>): Promise<Scheme[]> {
  try {
    return await getSchemes(db, load);
  } catch (error) {
    console.error("Could not load the AMFI list:", error);
    throw new ImportError("AMFI's fund list could not be downloaded. Check your internet connection and try again.");
  }
}
