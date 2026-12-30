import { connection } from "next/server";
import { Suspense } from "react";
import { today } from "@/services/importHoldings";
import { formatDate } from "../format";
import { loadPortfolio } from "../loadPortfolio";
import { UploadForm } from "./UploadForm";

export default function DataPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Data</h1>
      <Suspense fallback={<p className="text-muted">Loading your data</p>}>
        <Uploads />
      </Suspense>
    </>
  );
}

async function Uploads() {
  await connection(); // today's date and the last upload must be fresh on each visit
  const { snapshot, problem } = await loadPortfolio();
  if (problem) return <p role="alert" className="panel">{problem}</p>;

  const count = snapshot?.holdings.length ?? 0;
  const lastUpload = snapshot
    ? `Last upload: ${formatDate(snapshot.asOf)}, ${count} ${count === 1 ? "fund" : "funds"}`
    : "Nothing uploaded yet";
  return <UploadForm today={today()} lastUpload={lastUpload} />;
}
