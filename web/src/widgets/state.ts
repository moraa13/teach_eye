// Shared game-state visuals for interactive widgets:
// neutral (empty) → yellow (placed / in-progress) → green (correct) / soft-red (wrong).

export type CellState = "empty" | "filled" | "correct" | "wrong";

export const CELL_CLASSES: Record<CellState, string> = {
  empty:   "border-dashed border-surface-300 bg-surface-50 text-surface-400",
  filled:  "border-amber-300 bg-amber-50 text-amber-800",
  correct: "border-emerald-400 bg-emerald-50 text-emerald-800",
  wrong:   "border-rose-300 bg-rose-50 text-rose-700",
};
