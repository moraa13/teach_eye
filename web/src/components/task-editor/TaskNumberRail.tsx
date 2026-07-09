/**
 * Vertical task-number rail for the EGE/OGE constructor sidebar.
 *
 * Replaces the wrap-grid picker. 27 numbers stack vertically in a thin column;
 * the active one carries an amber accent + left indicator bar. The whole rail
 * scrolls independently when the list overflows the viewport height.
 */
import type { TaskTemplate } from "../../api";

type Props = {
  templates: TaskTemplate[];
  active: TaskTemplate | null;
  onSelect: (t: TaskTemplate) => void;
  numberOf: (t: TaskTemplate, fallbackIdx: number) => number;
};

export default function TaskNumberRail({ templates, active, onSelect, numberOf }: Props) {
  return (
    <div className="w-16 shrink-0 border-r border-surface-200 overflow-y-auto py-2 bg-surface-50/30">
      <div className="flex flex-col items-center gap-1">
        {templates.map((t, i) => {
          const num = numberOf(t, i);
          const isActive = active?.id === t.id;
          return (
            <button
              key={t.id}
              onClick={() => onSelect(t)}
              title={`№${num} · ${t.title}`}
              className={`relative w-12 h-10 rounded-md text-sm font-semibold transition-colors ${
                isActive
                  ? "bg-amber-100 text-amber-700 ring-2 ring-amber-400"
                  : "text-surface-600 hover:bg-surface-100"
              }`}
            >
              {isActive && (
                <span className="absolute left-0 top-1 bottom-1 w-0.5 bg-amber-500 rounded-r" />
              )}
              {num}
            </button>
          );
        })}
      </div>
    </div>
  );
}
