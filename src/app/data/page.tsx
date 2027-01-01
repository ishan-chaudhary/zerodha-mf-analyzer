import { connection } from "next/server";
import { Suspense } from "react";
import { localDate } from "@/services/dataStatus";
import { countFunds, formatDate } from "../format";
import { loadPortfolio } from "../loadPortfolio";
import { marketStatus } from "@/services/market";
import { fundsNeedingFile, stockListStatus } from "@/services/stockLists";
import { FundData } from "./FundData";
import { NeedsFile } from "./NeedsFile";
import { RefreshButton } from "./RefreshButton";
import { UploadForm } from "./UploadForm";

export default function DataPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Data</h1>
      <Suspense fallback={<p className="text-muted">Loading your data</p>}>
        <Data />
      </Suspense>
    </>
  );
}

async function Data() {
  await connection(); // today's date and the last upload must be fresh on each visit
  const { portfolio, problem } = await loadPortfolio();
  if (problem)
    return (
      <p role="alert" className="panel">
        {problem}
      </p>
    );

  const today = localDate(new Date());
  if (!portfolio) return <UploadForm today={today} lastUpload="Nothing uploaded yet" />;

  const { holdings, uploadedAsOf, funds, lastRefresh, market } = portfolio;
  const names = new Map(holdings.map((h) => [h.schemeCode, h.fundName]));
  return (
    <>
      <RefreshButton
        last={
          lastRefresh
            ? `Last refresh: ${formatDate(localDate(lastRefresh.finishedAt))}`
            : "Fund data has not been refreshed yet"
        }
      />
      <NeedsFile funds={fundsNeedingFile(holdings, funds, lastRefresh)} />
      <UploadForm
        today={today}
        lastUpload={`Last upload: ${formatDate(uploadedAsOf)}, ${countFunds(holdings.length)}`}
      />
      <FundData
        names={names}
        funds={funds}
        lastRefresh={lastRefresh}
        stockLists={stockListStatus(holdings, funds, lastRefresh)}
        similarFunds={marketStatus([...names.keys()], market, lastRefresh)}
      />
    </>
  );
}
