import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { bankApi } from "../api";
import { useBoardStore } from "../stores/board";
import type { BankTask } from "../types";

const DIFF_LABELS: Record<string, string> = { easy: "Лёгкое", medium: "Среднее", hard: "Сложное" };
const DIFF_DOT: Record<string, string> = {
  easy: "bg-emerald-400",
  medium: "bg-amber-400",
  hard: "bg-rose-400",
};
const OGE_NUMS = Array.from({ length: 10 }, (_, i) => i + 1);

type Props = { open: boolean; onClose: () => void; onAddTask: (task: BankTask) => void };

export default function BankSidebar({ open, onClose, onAddTask }: Props) {
  const { bankFilter, setBankFilter } = useBoardStore();
  const [tasks, setTasks] = useState<BankTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    bankApi
      .tasks({
        oge_task_number: bankFilter.ogeNum ?? undefined,
        difficulty: bankFilter.difficulty ?? undefined,
      })
      .then((data) => { setTasks(data); setError(null); })
      .catch((e: unknown) => {
        setTasks([]);
        setError(e instanceof Error ? e.message : "Ошибка загрузки");
      })
      .finally(() => setLoading(false));
  }, [open, bankFilter]);

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ x: "100%" }}
          animate={{ x: 0 }}
          exit={{ x: "100%" }}
          transition={{ type: "spring", stiffness: 320, damping: 34 }}
          className="absolute right-0 top-0 bottom-0 w-80 bg-white border-l border-surface-200 shadow-quiz z-20 flex flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-surface-100">
            <h2 className="font-semibold text-surface-900">Банк задач ОГЭ</h2>
            <button onClick={onClose} className="text-surface-700 hover:text-surface-900 text-lg leading-none">✕</button>
          </div>

          {/* Filters */}
          <div className="px-4 py-3 border-b border-surface-100 space-y-3">
            <div>
              <p className="text-xs font-medium text-surface-700 mb-1.5">Номер задания ОГЭ</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  onClick={() => setBankFilter({ ogeNum: null })}
                  className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                    bankFilter.ogeNum === null
                      ? "bg-brand-500 text-white border-brand-500"
                      : "border-surface-200 text-surface-700 hover:border-brand-400"
                  }`}
                >
                  Все
                </button>
                {OGE_NUMS.map((n) => (
                  <button
                    key={n}
                    onClick={() => setBankFilter({ ogeNum: n })}
                    className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                      bankFilter.ogeNum === n
                        ? "bg-brand-500 text-white border-brand-500"
                        : "border-surface-200 text-surface-700 hover:border-brand-400"
                    }`}
                  >
                    №{n}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-surface-700 mb-1.5">Сложность</p>
              <div className="flex gap-1.5">
                {([null, "easy", "medium", "hard"] as const).map((d) => (
                  <button
                    key={d ?? "all"}
                    onClick={() => setBankFilter({ difficulty: d })}
                    className={`text-xs px-2.5 py-1 rounded-full border transition-colors flex items-center gap-1 ${
                      bankFilter.difficulty === d
                        ? "bg-brand-500 text-white border-brand-500"
                        : "border-surface-200 text-surface-700 hover:border-brand-400"
                    }`}
                  >
                    {d && <span className={`w-1.5 h-1.5 rounded-full ${DIFF_DOT[d]}`} />}
                    {d ? DIFF_LABELS[d] : "Все"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Task list */}
          <div className="flex-1 overflow-y-auto scrollbar-hide p-3 space-y-2">
            {loading && (
              <div className="flex justify-center py-8">
                <div className="w-6 h-6 border-2 border-brand-300 border-t-brand-500 rounded-full animate-spin" />
              </div>
            )}
            {!loading && error && (
              <div className="text-xs text-rose-600 bg-rose-50 rounded-xl px-3 py-2.5 mt-2">
                <p className="font-medium mb-1">Ошибка подключения к бекенду</p>
                <p className="text-rose-500 font-mono break-all">{error}</p>
              </div>
            )}
            {!loading && !error && tasks.length === 0 && (
              <p className="text-sm text-surface-700 text-center py-8">Задачи не найдены</p>
            )}
            {!loading && tasks.map((task) => (
              <motion.div key={task.id} layout className="rounded-xl border border-surface-200 bg-surface-50 hover:border-brand-400 hover:bg-white transition-all group">
                <div
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData("application/teacheye-task", JSON.stringify(task));
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  className="p-3 cursor-grab active:cursor-grabbing"
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    {task.oge_task_number && (
                      <span className="text-[11px] font-bold text-brand-500 bg-brand-50 rounded px-1.5 py-0.5">
                        №{task.oge_task_number}
                      </span>
                    )}
                    {task.difficulty && (
                      <span className="flex items-center gap-1 text-[11px] text-surface-700">
                        <span className={`w-1.5 h-1.5 rounded-full ${DIFF_DOT[task.difficulty]}`} />
                        {DIFF_LABELS[task.difficulty]}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-surface-900 leading-snug line-clamp-2 mb-2">{task.title}</p>
                  <button
                    onClick={() => onAddTask(task)}
                    className="w-full text-xs text-brand-600 font-medium py-1 rounded-lg bg-brand-50 hover:bg-brand-100 transition-colors opacity-0 group-hover:opacity-100"
                  >
                    + Добавить на доску
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
