import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import type { WidgetProps } from "./types";
import { useGrade } from "./useGrade";

type Cfg = {
  task_id: number;
  target: number;
  bits: number;
  oge_task_number?: number | null;
  prompt?: string;
};

/**
 * Task 10 — "binary game". The student toggles power-of-two bits to assemble the target number.
 * The assembled binary string is the answer (graded server-side). Manipulation = answer.
 */
export default function BinaryGame({ widget, lessonRunId, sceneId, onCorrect, onWrong }: WidgetProps) {
  const cfg = widget.config as unknown as Cfg;
  const target = Number(cfg.target ?? 0);
  const bits = Math.max(Number(cfg.bits ?? 5), 1);

  // Positions from MSB to LSB, e.g. bits=5 → [4,3,2,1,0] → values 16,8,4,2,1.
  const positions = useMemo(() => Array.from({ length: bits }, (_, i) => bits - 1 - i), [bits]);
  const [on, setOn] = useState<Record<number, boolean>>({});
  const formed = positions.reduce((sum, p) => sum + (on[p] ? 2 ** p : 0), 0);

  const { state, phrase, submit, reset } = useGrade(cfg.task_id, {
    lesson_run_id: lessonRunId,
    scene_id: sceneId,
  });

  function toggle(p: number) {
    if (state === "correct") return;
    if (state === "wrong") reset();
    setOn((o) => ({ ...o, [p]: !o[p] }));
  }

  async function check() {
    const ok = await submit(formed.toString(2));
    if (ok) setTimeout(() => onCorrect?.(), 800);
    else onWrong?.();
  }

  return (
    <div className="space-y-5">
      {cfg.oge_task_number && (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-500/15 rounded-full px-3 py-1">
          ОГЭ · Задание №{cfg.oge_task_number}
        </div>
      )}

      <div className="text-center">
        <p className="text-sm text-surface-700">Собери число в двоичной системе</p>
        <p className="text-4xl font-black text-brand-700 mt-1">{target}</p>
      </div>

      {/* Bit toggles */}
      <div className="flex justify-center gap-2 flex-wrap">
        {positions.map((p) => {
          const active = !!on[p];
          return (
            <button
              key={p}
              onClick={() => toggle(p)}
              className={`w-14 h-16 rounded-2xl border-2 flex flex-col items-center justify-center transition-all active:scale-95 ${
                active
                  ? "border-brand-400 bg-brand-500 text-white shadow-card"
                  : "border-surface-200 bg-white text-surface-700 hover:border-brand-300"
              }`}
            >
              <span className="text-lg font-black leading-none">{active ? 1 : 0}</span>
              <span className={`text-[10px] mt-1 ${active ? "text-brand-100" : "text-surface-500"}`}>
                {2 ** p}
              </span>
            </button>
          );
        })}
      </div>

      {/* Running value */}
      <div className="text-center text-sm">
        <span className="font-mono text-lg tracking-widest text-surface-900">
          {positions.map((p) => (on[p] ? 1 : 0)).join("")}
        </span>
        <span className="text-surface-600">
          {"  = "}
          <span className={formed === target ? "text-emerald-600 font-semibold" : "text-surface-900 font-semibold"}>
            {formed}
          </span>
        </span>
      </div>

      {/* Feedback / check */}
      {state === "correct" ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-center gap-2 text-sm font-medium text-emerald-700 bg-emerald-50 rounded-xl px-4 py-2.5"
        >
          <span className="mr-1">✓</span>{phrase || `Верно — ${target} = ${formed.toString(2)}₂`}
        </motion.div>
      ) : (
        <button
          onClick={check}
          disabled={state === "loading"}
          className="w-full py-3 rounded-2xl bg-brand-500 text-white font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
        >
          {state === "loading" ? "Проверяем…" : "Проверить"}
        </button>
      )}
      {state === "wrong" && (
        <p className="text-center text-sm text-rose-600">{phrase || "Пока не то — попробуй ещё."}</p>
      )}
    </div>
  );
}
