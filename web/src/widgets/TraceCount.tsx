import { useState } from "react";
import { motion } from "framer-motion";
import type { WidgetProps } from "./types";
import { useGrade } from "./useGrade";

type Cfg = {
  task_id: number;
  python_cond: string;
  pairs: [number, number][];
  oge_task_number?: number | null;
};

/**
 * Task 6 — program trace. Shows a Python program over (s, t) and the pairs; the student marks the
 * pairs that print "ДА". The count of marked pairs is the answer (graded server-side).
 */
export default function TraceCount({ widget, lessonRunId, sceneId, onCorrect, onWrong }: WidgetProps) {
  const cfg = widget.config as unknown as Cfg;
  const pairs = cfg.pairs ?? [];
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const { state, phrase, submit, reset } = useGrade(cfg.task_id, {
    lesson_run_id: lessonRunId,
    scene_id: sceneId,
  });

  function toggle(i: number) {
    if (state === "correct") return;
    if (state === "wrong") reset();
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(i)) n.delete(i); else n.add(i);
      return n;
    });
  }

  async function check() {
    const ok = await submit(String(selected.size));
    if (ok) setTimeout(() => onCorrect?.(), 800);
    else onWrong?.();
  }

  return (
    <div className="space-y-4">
      {cfg.oge_task_number && (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-50 rounded-full px-3 py-1">
          ОГЭ · Задание №{cfg.oge_task_number}
        </div>
      )}

      {/* Python program */}
      <pre className="text-xs bg-surface-900 text-surface-0 rounded-xl p-3 overflow-x-auto leading-relaxed">
{`s = int(input())
t = int(input())
if ${cfg.python_cond}:
    print("ДА")
else:
    print("НЕТ")`}
      </pre>

      <p className="text-sm text-surface-800">Отметь пары, для которых программа печатает «ДА»:</p>
      <div className="flex flex-wrap gap-2">
        {pairs.map(([s, t], i) => {
          const on = selected.has(i);
          return (
            <motion.button
              key={i}
              whileTap={{ scale: 0.94 }}
              onClick={() => toggle(i)}
              className={`px-3 py-1.5 rounded-xl border-2 text-sm font-mono transition-colors ${
                on ? "border-emerald-400 bg-emerald-50 text-emerald-700" : "border-surface-200 bg-white text-surface-700 hover:border-brand-300"
              }`}
            >
              ({s}, {t}){on && <span className="ml-1 font-sans font-semibold">ДА</span>}
            </motion.button>
          );
        })}
      </div>

      <p className="text-center text-sm text-surface-700">Отмечено «ДА»: <b className="text-surface-900">{selected.size}</b></p>

      {state === "correct" ? (
        <div className="text-center text-sm font-medium text-emerald-700 bg-emerald-50 rounded-xl px-4 py-2.5"><span className="mr-1">✓</span>{phrase || `Верно — ${selected.size}`}</div>
      ) : (
        <button onClick={check} disabled={state === "loading"} className="w-full py-2.5 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600 disabled:opacity-40">
          {state === "loading" ? "Проверяем…" : "Проверить"}
        </button>
      )}
      {state === "wrong" && <p className="text-center text-sm text-rose-600">{phrase || "Пока неверно — попробуй ещё."}</p>}
    </div>
  );
}
