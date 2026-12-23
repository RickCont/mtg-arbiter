import type { ReactNode } from "react";

interface Props {
  label: string;
  value: number;
  /** Di quanto cambiano i pulsanti, dal più piccolo: [1, 5] dà −5 −1 +1 +5. */
  steps: readonly number[];
  min?: number;
  format?: (value: number) => ReactNode;
  lethal?: boolean;
  onChange: (value: number) => void;
}

/** Un numero che si cambia solo a tocchi: in orizzontale la tastiera coprirebbe metà schermo. */
export function Stepper({ label, value, steps, min = -Infinity, format = String, lethal = false, onChange }: Props) {
  const button = (delta: number) => (
    <button
      key={delta}
      type="button"
      aria-label={`${label}: ${delta < 0 ? "togli" : "aggiungi"} ${Math.abs(delta)}`}
      disabled={delta < 0 && value <= min}
      onClick={() => onChange(Math.max(min, value + delta))}
    >
      {delta < 0 ? `−${-delta}` : `+${delta}`}
    </button>
  );
  return (
    <div className="stepper" role="group" aria-label={label}>
      {steps.toReversed().map((step) => button(-step))}
      <output className={lethal ? "lethal" : undefined}>{format(value)}</output>
      {steps.map(button)}
    </div>
  );
}
