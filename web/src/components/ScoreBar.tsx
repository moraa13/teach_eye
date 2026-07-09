import { motion } from "framer-motion";
import type { ScoreInterval } from "../types";

type Props = {
  score: number;
  maxScore: number;
  intervals?: ScoreInterval[];
  /** If provided, shows the grade label from the config */
  grade?: string | null;
};

function motivationalMessage(pct: number): string {
  if (pct >= 1) return "Молодец! 100% 🎉";
  if (pct >= 0.9) return "Отлично! Почти всё!";
  if (pct >= 0.75) return "Хорошо! Молодец на 75%";
  if (pct >= 0.5) return "Молодец на 50%! Продолжай!";
  if (pct >= 0.25) return "Хорошее начало, не останавливайся!";
  return "Ты только начинаешь — вперёд!";
}

function barColor(pct: number): string {
  if (pct >= 0.75) return "bg-emerald-400";
  if (pct >= 0.5) return "bg-amber-400";
  return "bg-rose-400";
}

export default function ScoreBar({ score, maxScore, intervals, grade }: Props) {
  const pct = maxScore > 0 ? Math.min(score / maxScore, 1) : 0;
  const msg = motivationalMessage(pct);

  return (
    <div className="rounded-2xl border border-surface-200 bg-white px-5 py-4 shadow-card space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-surface-900">
          {score.toFixed(2)} / {maxScore.toFixed(2)} баллов
        </span>
        <div className="flex items-center gap-2">
          {grade && (
            <span className="text-sm font-bold px-3 py-0.5 rounded-full bg-brand-500/15 text-brand-700 border border-brand-200">
              Оценка: {grade}
            </span>
          )}
          <span className="text-xs text-surface-700">{msg}</span>
        </div>
      </div>

      <div className="h-3 rounded-full bg-surface-100 overflow-hidden">
        <motion.div
          className={`h-full rounded-full ${barColor(pct)}`}
          initial={{ width: 0 }}
          animate={{ width: `${pct * 100}%` }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        />
      </div>

      {intervals && intervals.length > 0 && (
        <div className="flex gap-1.5 flex-wrap pt-1">
          {[...intervals]
            .sort((a, b) => b.min_score - a.min_score)
            .map((iv) => (
              <span
                key={iv.grade}
                className={`text-[11px] px-2 py-0.5 rounded-full border ${
                  grade === iv.grade
                    ? "bg-brand-500/25 border-brand-400 text-brand-800 font-bold"
                    : "bg-surface-50 border-surface-200 text-surface-600"
                }`}
              >
                ≥{iv.min_score} → {iv.grade}
              </span>
            ))}
        </div>
      )}
    </div>
  );
}
