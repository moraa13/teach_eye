import { useState } from "react";
import { motion } from "framer-motion";
import type { WidgetProps } from "./types";
import { useGrade } from "./useGrade";

type Cfg = {
  task_id: number;
  nodes: string[];
  matrix: string[][];
  source: string;
  target: string;
  oge_task_number?: number | null;
};

/**
 * Task 4 — road table. Shows the symmetric distance table; the student enters the shortest-path
 * length between source and target (computed server-side via Dijkstra).
 */
export default function RoadTable({ widget, lessonRunId, sceneId, onCorrect, onWrong }: WidgetProps) {
  const cfg = widget.config as unknown as Cfg;
  const nodes = cfg.nodes ?? [];
  const matrix = cfg.matrix ?? [];
  const [val, setVal] = useState("");
  const { state, phrase, submit, reset } = useGrade(cfg.task_id, {
    lesson_run_id: lessonRunId,
    scene_id: sceneId,
  });

  async function check() {
    if (!val.trim()) return;
    const ok = await submit(val.trim());
    if (ok) setTimeout(() => onCorrect?.(), 800);
    else onWrong?.();
  }

  return (
    <div className="space-y-4">
      {cfg.oge_task_number && (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-500/15 rounded-full px-3 py-1">
          ОГЭ · Задание №{cfg.oge_task_number}
        </div>
      )}
      <p className="text-sm text-surface-800">
        Кратчайший путь из <b>{cfg.source}</b> в <b>{cfg.target}</b> по таблице дорог:
      </p>

      <div className="overflow-x-auto">
        <table className="mx-auto text-sm border-collapse">
          <thead>
            <tr>
              <th className="w-9 h-9 border border-surface-200 bg-surface-100" />
              {nodes.map((n) => (
                <th key={n} className="w-10 h-9 border border-surface-200 bg-surface-100 font-bold text-surface-700">{n}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {nodes.map((rn, i) => (
              <tr key={rn}>
                <th className="w-9 h-9 border border-surface-200 bg-surface-100 font-bold text-surface-700">{rn}</th>
                {nodes.map((cn, j) => (
                  <td key={cn} className={`w-10 h-9 border border-surface-200 text-center ${i === j ? "bg-surface-200" : "text-surface-900"}`}>
                    {i === j ? "" : matrix[i]?.[j] || ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {state === "correct" ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          className="text-center text-sm font-medium text-emerald-700 bg-emerald-50 rounded-xl px-4 py-2.5">
          <span className="mr-1">✓</span>{phrase || `Верно — ${val}`}
        </motion.div>
      ) : (
        <div className="flex gap-2">
          <input
            inputMode="numeric"
            value={val}
            onChange={(e) => { setVal(e.target.value.replace(/[^\d]/g, "")); if (state === "wrong") reset(); }}
            onKeyDown={(e) => e.key === "Enter" && check()}
            placeholder="длина пути"
            className={`flex-1 px-4 py-2.5 rounded-xl border-2 text-center text-lg focus:outline-none ${
              state === "wrong" ? "border-rose-300 bg-rose-50" : "border-surface-200 focus:border-brand-400"
            }`}
          />
          <button onClick={check} disabled={state === "loading" || !val.trim()}
            className="px-5 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600 disabled:opacity-40">
            {state === "loading" ? "…" : "→"}
          </button>
        </div>
      )}
      {state === "wrong" && <p className="text-center text-sm text-rose-600">{phrase || "Не та длина — попробуй ещё."}</p>}
    </div>
  );
}
