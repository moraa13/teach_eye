import { useState } from "react";
import { motion } from "framer-motion";
import type { WidgetProps } from "./types";
import { useGrade } from "./useGrade";

type Cfg = {
  task_id: number;
  words: string[];
  encoding: string;
  bits_per_char: string;
  delta_bytes: string;
  oge_task_number?: number | null;
};

/**
 * Task 1 — text volume. The student clicks which word was erased; the clicked word is the answer.
 */
export default function TextVolumePick({ widget, lessonRunId, sceneId, onCorrect, onWrong }: WidgetProps) {
  const cfg = widget.config as unknown as Cfg;
  const words = cfg.words ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const { state, phrase, submit, reset } = useGrade(cfg.task_id, {
    lesson_run_id: lessonRunId,
    scene_id: sceneId,
  });

  async function pick(w: string) {
    if (state === "loading" || state === "correct") return;
    setPicked(w);
    const ok = await submit(w);
    if (ok) setTimeout(() => onCorrect?.(), 800);
    else {
      onWrong?.();
      setTimeout(() => reset(), 1200);
    }
  }

  function chipClass(w: string): string {
    if (picked !== w) return "border-surface-200 bg-white text-surface-800 hover:border-brand-300";
    if (state === "correct") return "border-emerald-400 bg-emerald-50 text-emerald-700";
    if (state === "wrong") return "border-rose-300 bg-rose-50 text-rose-700";
    return "border-amber-300 bg-amber-50 text-amber-800"; // loading / placed
  }

  return (
    <div className="space-y-4">
      {cfg.oge_task_number && (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-500/15 rounded-full px-3 py-1">
          ОГЭ · Задание №{cfg.oge_task_number}
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm text-surface-800 leading-relaxed">
          В кодировке <b>{cfg.encoding}</b> каждый символ кодируется <b>{cfg.bits_per_char}</b> битами.
          В текстовом документе записан список:
        </p>
        <p className="text-base font-semibold text-surface-900 bg-surface-50 rounded-lg px-3 py-2 inline-block">
          «{words.join(", ")}»
        </p>
        <p className="text-sm text-surface-800 leading-relaxed">
          Из текста вычеркнули одно слово вместе с запятой и пробелом, идущими после него.
          При этом информационный объём текста уменьшился на <b>{cfg.delta_bytes}</b> байт.
        </p>
      </div>
      <p className="text-sm font-medium text-surface-900">Какое слово было вычеркнуто?</p>

      <div className="flex flex-wrap gap-2">
        {words.map((w) => (
          <motion.button
            key={w}
            whileTap={{ scale: 0.95 }}
            onClick={() => pick(w)}
            className={`px-3 py-2 rounded-xl border-2 text-sm font-medium transition-colors ${chipClass(w)}`}
          >
            {w}
          </motion.button>
        ))}
      </div>

      {state === "correct" && (
        <p className="text-sm font-medium text-emerald-700 bg-emerald-50 rounded-xl px-4 py-2.5">
          <span className="mr-1">✓</span>{phrase || "Верно"}
        </p>
      )}
      {state === "wrong" && (
        <p className="text-sm text-rose-600">{phrase || "Не то слово — попробуй ещё."}</p>
      )}
    </div>
  );
}
