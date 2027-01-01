import "server-only";
import { MongoServerSelectionError } from "mongodb";
import { cache } from "react";
import { growth, valueHoldings } from "@/analytics/growth";
import { getDb } from "@/db/client";
import { getFundData, latestRefresh } from "@/db/fundData";
import { getMarket } from "@/db/market";
import { latestReview } from "@/db/reviews";
import { allSnapshots } from "@/db/snapshots";

export const DATABASE_DOWN = "MongoDB is not running. Open Docker, then run: docker start mongodb";

/**
 * Your holdings at the newest prices, with their history. `portfolio` is null before the first
 * upload. The menu and the page both call this; cache() makes them share one read per request.
 */
export const loadPortfolio = cache(async () => {
  try {
    const db = await getDb();
    const [uploads, lastRefresh, review, market] = await Promise.all([
      allSnapshots(db),
      latestRefresh(db),
      latestReview(db),
      getMarket(db),
    ]);
    const latest = uploads.at(-1);
    if (!latest) return { portfolio: null };

    const codes = new Set(uploads.flatMap((upload) => upload.holdings.map((h) => h.schemeCode)));
    const funds = await getFundData(db, [...codes]);
    const prices = new Map([...funds].map(([code, fund]) => [code, fund.prices]));
    return {
      portfolio: {
        uploadedAsOf: latest.asOf,
        holdings: valueHoldings(latest, prices),
        points: growth(uploads, prices),
        funds,
        lastRefresh,
        review,
        market,
      },
    };
  } catch (error) {
    if (!(error instanceof MongoServerSelectionError)) throw error;
    return { portfolio: null, problem: DATABASE_DOWN };
  }
});
