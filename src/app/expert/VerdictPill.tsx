import type { Verdict } from "@/agent/choices";

const LOOKS: Record<Verdict, { label: string; colours: string; icon: string[] }> = {
  keep: { label: "Keep", colours: "bg-keep text-on-keep", icon: ["M3 8.5l3.2 3.2L13 5"] },
  watch: {
    label: "Watch",
    colours: "bg-watch text-on-watch",
    icon: ["M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z", "M8 5v3.4l2 1.4"],
  },
  review: { label: "Review", colours: "bg-review text-on-review", icon: ["M8 2.5l6 11H2z", "M8 7v3M8 11.8v.1"] },
  "not enough data": { label: "Not enough data", colours: "bg-unknown text-on-unknown", icon: ["M3.5 8h9"] },
};

export function VerdictPill({ verdict }: { verdict?: Verdict }) {
  if (!verdict) return <span className="text-[13px] text-muted">Not reviewed</span>;
  const { label, colours, icon } = LOOKS[verdict];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-2 text-[13px] font-semibold whitespace-nowrap ${colours}`}
    >
      <svg
        aria-hidden
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {icon.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
      {label}
    </span>
  );
}
