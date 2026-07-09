import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { bankApi } from "../../api";
import { useStarStore } from "../../stores/star";
import { t } from "../../i18n/labels";
import type { Widget } from "../../types";

type Props = {
  widget: Widget;
  onCorrect: () => void;
  onWrong?: () => void;
  lessonRunId?: number;
  sceneId?: number;
};

type State = "idle" | "loading" | "correct" | "wrong";

export default function ShortAnswerCard({ widget, onCorrect, onWrong, lessonRunId, sceneId }: Props) {
  const cfg = widget.config as {
    task_id: number;
    prompt: string;
    /** Rich HTML stem (КЕГЭ/ОГЭ freeform: tables, images, attached files as data: URLs). */
    stem_html?: string;
    answer_format: string;
    oge_task_number: number | null;
    /** True when /grade returns a real verdict; False for open-ended (verify_kind="none") tasks. */
    auto_graded?: boolean;
    server_graded?: boolean;
  };

  const isAutoGraded = cfg.auto_graded ?? cfg.server_graded ?? true;

  const [answer, setAnswer] = useState("");
  const [state, setState] = useState<State>("idle");
  const [attempts, setAttempts] = useState(0);
  const [phrase, setPhrase] = useState("");
  const [scoreEarned, setScoreEarned] = useState<number | null>(null);
  const [attemptNumber, setAttemptNumber] = useState<number | null>(null);
  const showStar = useStarStore((s) => s.show);

  function submitSelfCheck() {
    // Open-ended task — no verdict, no grade call. Student writes their answer, marks "Готово",
    // teacher reviews answers in the dashboard afterwards.
    if (!answer.trim() || state === "correct") return;
    setState("correct");
    setPhrase("Ответ зафиксирован — учитель проверит вручную.");
    setTimeout(onCorrect, 1200);
  }

  async function submit() {
    if (!isAutoGraded) return submitSelfCheck();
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
        setPhrase(res.voice_line || t(key, `${cfg.task_id}:${nextAttempt}`));
      } else {
        setPhrase(res.voice_line || "");
      }
      if (res.score_earned != null) setScoreEarned(res.score_earned);
      if (res.attempt_number != null) setAttemptNumber(res.attempt_number);
      if (res.star_available) showStar(cfg.task_id);

      if (res.correct) {
        setState("correct");
        setTimeout(onCorrect, 1800);
      } else {
        setState("wrong");
        onWrong?.();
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

  const penaltyLabel =
    attemptNumber && attemptNumber > 1
      ? ` (попытка ${attemptNumber}, −${Math.round((1 - 1 / Math.pow(2, attemptNumber - 1)) * 100)}%)`
      : "";

  return (
    <div className="space-y-4">
      {cfg.oge_task_number && (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-500/15 rounded-full px-3 py-1">
          <span>ОГЭ</span>
          <span className="w-1 h-1 rounded-full bg-brand-300" />
          <span>Задание №{cfg.oge_task_number}</span>
        </div>
      )}

      {cfg.stem_html ? (
        // Trusted: stem_html is authored by the teacher or seeded server-side (e.g. КЕГЭ scrape) —
        // never raw student input. Carries inline images, tables, and `data:` URL file attachments
        // so the whole task travels as one block.
        <div
          className="kege-stem text-base text-surface-900 leading-relaxed space-y-3 [&_table]:border-collapse [&_td]:border [&_td]:border-surface-300 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-surface-300 [&_th]:px-2 [&_th]:py-1 [&_img]:max-w-full [&_img]:h-auto [&_img]:my-2 [&_a[download]]:inline-flex [&_a[download]]:items-center [&_a[download]]:gap-1.5 [&_a[download]]:px-3 [&_a[download]]:py-1.5 [&_a[download]]:rounded-lg [&_a[download]]:bg-brand-500/15 [&_a[download]]:text-brand-700 [&_a[download]]:font-medium [&_a[download]]:no-underline [&_a[download]]:hover:bg-brand-500/25"
          dangerouslySetInnerHTML={{ __html: cfg.stem_html }}
        />
      ) : (
        <p className="text-base text-surface-900 leading-relaxed whitespace-pre-line">
          {cfg.prompt}
        </p>
      )}

      {cfg.answer_format && (
        <p className="text-xs text-surface-700">Формат ответа: {cfg.answer_format}</p>
      )}

      {!isAutoGraded && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Открытый ответ — проверит учитель. Когда напишешь, нажми «Готово».
        </p>
      )}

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
          ) : isAutoGraded ? "→" : "Готово"}
        </button>
      </div>

      <AnimatePresence mode="wait">
        {state === "correct" && (
          <motion.div
            key="correct"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex items-center justify-between gap-2 text-sm font-medium text-emerald-700 bg-emerald-50 rounded-xl px-4 py-2.5"
          >
            <span className="flex items-center gap-2">
              <span className="text-lg">✓</span>
              {phrase || "Верно"}
            </span>
            {scoreEarned != null && (
              <span className="text-xs font-bold text-emerald-800 bg-emerald-100 rounded-full px-2.5 py-0.5 shrink-0">
                +{scoreEarned.toFixed(2)} б{penaltyLabel}
              </span>
            )}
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
