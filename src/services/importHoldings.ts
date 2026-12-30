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
import { mapColumns } from "@/importers/mapColumns";
import { matchFund, type Match } from "@/importers/matchFunds";
import { ImportError, readSheet } from "@/importers/readSheet";
import type { Scheme } from "@/sources/amfi";

/** What the import needs from outside. Tests pass in stand-ins for Gemini and AMFI. */
export type Deps = { db: Db; llm?: LanguageModel; loadSchemes?: () => Promise<Scheme[]> };

export type Preview = {
  fileHash: string;
  rows: { holding: Holding; match: Match }[];
  summary: PortfolioSummary;
};

/** Step 1: read the file and show what was found. Saves no holdings. */
export async function previewImport(
  file: { name: string; bytes: Uint8Array },
  { db, llm, loadSchemes }: Deps,
): Promise<Preview> {
  const sheet = await readSheet(file.name, file.bytes);

  const savedMapping = await getMapping(db, sheet.headers);
  const mapping = savedMapping ?? (await mapColumns(sheet, llm));
  const holdings = toHoldings(sheet, mapping);
  // Remember Gemini's answer only now that the numbers have proved it right.
  if (!savedMapping) await saveMapping(db, sheet.headers, mapping);

  const schemes = await schemeList(db, loadSchemes);
  return {
    fileHash: createHash("sha256").update(file.bytes).digest("hex"),
    rows: holdings.map((holding) => ({ holding, match: matchFund(holding, schemes) })),
    summary: summarise(holdings),
  };
}

const amount = z.number().finite();

export const confirmSchema = z.object({
  asOf: z.iso.date("Choose a valid date."),
  fileHash: z.string().regex(/^[0-9a-f]{64}$/),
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
  const { asOf, fileHash, rows } = parsed.data;
  if (asOf > today()) throw new ImportError("The date cannot be in the future.");

  const byCode = new Map((await schemeList(db, loadSchemes)).map((scheme) => [scheme.schemeCode, scheme]));
  const holdings = rows.map(({ holding, schemeCode }) => {
    const scheme = byCode.get(schemeCode);
    if (!scheme) throw new ImportError(`Choose a fund for ${holding.fundName}.`);
    const { isin, category, fundHouse } = scheme;
    return { ...holding, isin, schemeCode, category, fundHouse };
  });
  return saveSnapshot(db, { asOf, fileHash, holdings });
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
