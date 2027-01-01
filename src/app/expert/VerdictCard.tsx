import type { SavedVerdict } from "@/db/reviews";
import { shortFundName } from "../format";
import { Figures } from "./Figures";
import { VerdictPill } from "./VerdictPill";

export function VerdictCard({ name, verdict, summary, reasons, wouldChange, facts }: SavedVerdict) {
  return (
    <section className="panel flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold">{shortFundName(name)}</h2>
        <VerdictPill verdict={verdict} />
      </div>
      <p>{summary}</p>
      <Figures quotes={reasons} />
      <p className="text-[13px] text-muted">What would change this: {wouldChange}</p>
      {facts.notes.map((note) => (
        <p key={note} className="text-[13px] text-muted">
          {note}
        </p>
      ))}
    </section>
  );
}
