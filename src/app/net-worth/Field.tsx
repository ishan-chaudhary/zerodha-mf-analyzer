import type { ComponentProps } from "react";

type Props = Omit<ComponentProps<"input">, "onChange" | "value"> & {
  label: string;
  value: string;
  onChange: (value: string) => void;
};

/** A text box with its label above it. */
export function Field({ label, onChange, ...input }: Props) {
  return (
    <label className="flex max-w-md flex-col gap-1.5">
      <span className="text-[13px] text-muted">{label}</span>
      <input
        {...input}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 rounded-md border border-edge bg-ground px-3 tabular-nums"
      />
    </label>
  );
}
