import { motion } from "framer-motion";
import type { BankTask } from "../../types";

const DIFF_COLOR: Record<string, string> = {
  easy:   "text-emerald-600 bg-emerald-50 border-emerald-200",
  medium: "text-amber-600 bg-amber-50 border-amber-200",
  hard:   "text-rose-600 bg-rose-50 border-rose-200",
};
const DIFF_LABEL: Record<string, string> = {
  easy: "Лёгкое", medium: "Среднее", hard: "Сложное",
};

type Props = {
  task: BankTask;
  onDelete: (t: BankTask) => void;
  onAddToLesson?: (t: BankTask) => void;
};

export default function TaskCard({ task, onDelete, onAddToLesson }: Props) {
  const primaryTopic = task.topics?.find((t) => t.is_primary) ?? task.topics?.[0];

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white rounded-2xl border border-surface-200 shadow-card p-4 flex flex-col gap-2.5 hover:border-brand-300 transition-colors"
    >
      <div className="flex items-start gap-2">
        {task.oge_task_number != null && (
          <span className="shrink-0 text-[11px] font-black text-brand-600 bg-brand-500/25 rounded-lg px-2 py-0.5 leading-none">
            №{task.oge_task_number}
          </span>
        )}
        {task.difficulty && (
          <span className={`shrink-0 text-[10px] border rounded-lg px-1.5 py-0.5 ${DIFF_COLOR[task.difficulty] ?? ""}`}>
            {DIFF_LABEL[task.difficulty] ?? task.difficulty}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-surface-900 leading-snug line-clamp-2">
            {task.title}
          </p>
        </div>
      </div>

      {primaryTopic && (
        <p className="text-[11px] text-surface-500 truncate">
          {primaryTopic.title}
        </p>
      )}

      <div className="flex gap-2 mt-auto">
        {onAddToLesson && (
          <button
            onClick={() => onAddToLesson(task)}
            className="flex-1 py-1.5 rounded-xl bg-brand-500/15 text-brand-600 text-xs font-medium hover:bg-brand-500/25 transition-colors"
          >
            + В урок
          </button>
        )}
        <button
          onClick={() => onDelete(task)}
          className="px-3 py-1.5 rounded-xl border border-surface-200 text-surface-500 text-xs hover:border-rose-300 hover:text-rose-600 transition-colors"
          aria-label="Удалить задание"
        >
          🗑
        </button>
      </div>
    </motion.div>
  );
}
