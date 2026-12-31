/** The row of key numbers at the top of a screen. */
export function Strip({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <dl className="flex flex-wrap gap-px overflow-hidden rounded-md border border-line bg-line">
      {items.map(({ label, value, note }) => (
        <div key={label} className="flex flex-[1_1_9rem] flex-col gap-0.5 bg-panel px-4.5 py-3.5">
          <dt className="text-[13px] text-muted">{label}</dt>
          <dd className="font-mono text-xl font-medium">{value}</dd>
          {note && <dd className="text-[13px] text-muted">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}
