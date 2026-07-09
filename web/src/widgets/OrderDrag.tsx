import { useState } from "react";
import { motion } from "framer-motion";
import type { WidgetProps } from "./types";
import { useGrade } from "./useGrade";
import { CELL_CLASSES, type CellState } from "./state";

type Item = { label: string; text: string };
type Cfg = { task_id: number; items: Item[]; oge_task_number?: number | null };

/**
 * Task 7 — restore order. The student drags (or taps) labelled fragments into the correct sequence;
 * the assembled letter order is the answer (graded server-side).
 */
export default function OrderDrag({ widget, lessonRunId, sceneId, onCorrect, onWrong }: WidgetProps) {
  const cfg = widget.config as unknown as Cfg;
  const items = cfg.items ?? [];
  const byLabel = new Map(items.map((it) => [it.label, it.text]));
  const [order, setOrder] = useState<string[]>([]);
  const { state, phrase, submit, reset } = useGrade(cfg.task_id, {
    lesson_run_id: lessonRunId,
    scene_id: sceneId,
  });

  const remaining = items.filter((it) => !order.includes(it.label));

  function place(label: string) {
    if (state === "correct") return;
    if (state === "wrong") reset();
    setOrder((o) => (o.includes(label) ? o : [...o, label]));
  }
  function unplace(label: string) {
    if (state === "correct") return;
    if (state === "wrong") reset();
    setOrder((o) => o.filter((l) => l !== label));
  }

  async function check() {
    const ok = await submit(order.join(""));
    if (ok) setTimeout(() => onCorrect?.(), 800);
    else onWrong?.();
  }

  const zoneState: CellState =
    state === "correct" ? "correct" : state === "wrong" ? "wrong" : order.length ? "filled" : "empty";

  return (
    <div className="space-y-4">
      {cfg.oge_task_number && (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-500/15 rounded-full px-3 py-1">
          ОГЭ · Задание №{cfg.oge_task_number}
        </div>
      )}
      <p className="text-sm text-surface-800">Собери адрес: перетащи фрагменты в правильном порядке.</p>

      {/* Assembled order */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const l = e.dataTransfer.getData("text/plain");
          if (l) place(l);
        }}
        className={`min-h-[54px] rounded-xl border-2 flex flex-wrap gap-1.5 items-center p-2 transition-colors ${CELL_CLASSES[zoneState]}`}
      >
        {order.length === 0 && <span className="text-xs px-1">Перетащи сюда фрагменты по порядку…</span>}
        {order.map((label) => (
          <motion.button
            layout
            key={label}
            onClick={() => unplace(label)}
            className="px-2.5 py-1 rounded-lg bg-white border border-surface-300 text-sm text-surface-900 hover:border-rose-300"
          >
            <span className="font-bold text-brand-600 mr-1">{label}</span>
            <span className="font-mono">{byLabel.get(label)}</span>
          </motion.button>
        ))}
      </div>

      {/* Assembled preview */}
      {order.length > 0 && (
        <p className="text-center font-mono text-sm bg-surface-50 rounded-lg py-1.5 text-surface-800">
          {order.map((l) => byLabel.get(l)).join("")}
        </p>
      )}

      {/* Palette */}
      <div className="flex flex-wrap gap-2">
        {remaining.map((it) => (
          <button
            key={it.label}
            draggable
            onDragStart={(e) => e.dataTransfer.setData("text/plain", it.label)}
            onClick={() => place(it.label)}
            className="px-3 py-2 rounded-xl border-2 border-surface-200 bg-white hover:border-brand-300 text-sm text-surface-900 cursor-grab active:cursor-grabbing"
          >
            <span className="font-bold text-brand-600 mr-1">{it.label}</span>
            <span className="font-mono">{it.text}</span>
          </button>
        ))}
      </div>

      {/* Controls */}
      {state === "correct" ? (
        <div className="text-center text-sm font-medium text-emerald-700 bg-emerald-50 rounded-xl px-4 py-2.5"><span className="mr-1">✓</span>{phrase || "Верно"}</div>
      ) : (
        <div className="flex gap-2">
          <button
            onClick={check}
            disabled={state === "loading" || remaining.length > 0}
            className="flex-1 py-2.5 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
          >
            {state === "loading" ? "Проверяем…" : "Проверить"}
          </button>
          <button onClick={() => { setOrder([]); reset(); }} className="px-4 py-2.5 rounded-xl border border-surface-200 text-surface-700 hover:bg-surface-50">
            Очистить
          </button>
        </div>
      )}
      {state === "wrong" && <p className="text-center text-sm text-rose-600">{phrase || "Порядок неверный — попробуй иначе."}</p>}
    </div>
  );
}
