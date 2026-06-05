import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { bankApi } from "../../api";
import { t } from "../../i18n/labels";
import type { Widget } from "../../types";

type Props = {
  widget: Widget;
  onCorrect: () => void;
  // Live-lesson context so the graded attempt is attributed to this run/scene in the student's stats.
  lessonRunId?: number;
  sceneId?: number;
};

type State = "idle" | "loading" | "correct" | "wrong";

export default function ShortAnswerCard({ widget, onCorrect, lessonRunId, sceneId }: Props) {
  const cfg = widget.config as {
    task_id: number;
    prompt: string;
    answer_format: string;
    oge_task_number: number | null;
  };

  const [answer, setAnswer] = useState("");
  const [state, setState] = useState<State>("idle");
  const [attempts, setAttempts] = useState(0);
  const [phrase, setPhrase] = useState("");

  async function submit() {
    if (!answer.trim() || state === "loading" || state === "correct") return;
    setState("loading");
    try {
      const res = await bankApi.grade(cfg.task_id, answer.trim(), {
        lesson_run_id: lessonRunId,
        scene_id: sceneId,
      });
      const nextAttempt = attempts + 1;
      setAttempts(nextAttempt);
      const ogeNum = res.oge_task_number;
      if (ogeNum != null) {
        const key = res.correct ? `task.correct.${ogeNum}` : `task.incorrect.${ogeNum}`;
        setPhrase(t(key, `${cfg.task_id}:${nextAttempt}`));
      } else {
        setPhrase("");
      }
      if (res.correct) {
        setState("correct");
        setTimeout(onCorrect, 1200);
      } else {
        setState("wrong");
        setTimeout(() => setState("idle"), 2000);
      }
    } catch {
      setState("idle");
    }
  }

  const borderColor =
    state === "correct" ? "border-emerald-400" :
    state === "wrong"   ? "border-rose-400" :
    "border-surface-200 focus-within:border-brand-400";

  return (
    <div className="space-y-4">
      {/* OGE badge */}
      {cfg.oge_task_number && (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-50 rounded-full px-3 py-1">
          <span>ОГЭ</span>
          <span className="w-1 h-1 rounded-full bg-brand-300" />
          <span>Задание №{cfg.oge_task_number}</span>
        </div>
      )}

      {/* Prompt */}
      <p className="text-base text-surface-900 leading-relaxed whitespace-pre-line">
        {cfg.prompt}
      </p>

      {/* Format hint */}
      {cfg.answer_format && (
        <p className="text-xs text-surface-700">Формат ответа: {cfg.answer_format}</p>
      )}

      {/* Input */}
      <div className={`flex rounded-xl border-2 transition-colors overflow-hidden ${borderColor}`}>
        <input
          type="text"
          value={answer}
          disabled={state === "correct"}
          onChange={(e) => setAnswer(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="Введи ответ..."
          className="flex-1 px-4 py-3 text-sm bg-transparent outline-none placeholder:text-surface-700/50 text-surface-900"
        />
        <button
          onClick={submit}
          disabled={!answer.trim() || state === "loading" || state === "correct"}
          className="px-5 py-3 bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors shrink-0"
        >
          {state === "loading" ? (
            <span className="block w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
          ) : "→"}
        </button>
      </div>

      {/* Feedback */}
      <AnimatePresence mode="wait">
        {state === "correct" && (
          <motion.div
            key="correct"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex items-center gap-2 text-sm font-medium text-emerald-700 bg-emerald-50 rounded-xl px-4 py-2.5"
          >
            <span className="text-lg">✓</span>
            {phrase || "Верно"}
          </motion.div>
        )}
        {state === "wrong" && (
          <motion.div
            key="wrong"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex items-center gap-2 text-sm font-medium text-rose-700 bg-rose-50 rounded-xl px-4 py-2.5"
          >
            <span className="text-lg">✗</span>
            {phrase || (attempts >= 2 ? "Попробуй ещё раз." : "Пока неверно — попробуй ещё.")}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
