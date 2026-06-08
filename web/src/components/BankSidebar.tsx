import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useBoardStore } from "../stores/board";
import { useBankStore } from "../stores/bank";
import type { BankTask, SceneColor } from "../types";
import { getSceneColorDef } from "./lesson/sceneColors";

const DIFF_LABELS: Record<string, string> = { easy: "Лёгкое", medium: "Среднее", hard: "Сложное" };
const DIFF_DOT: Record<string, string> = {
  easy: "bg-emerald-400",
  medium: "bg-amber-400",
  hard: "bg-rose-400",
};
const OGE_NUMS = Array.from({ length: 10 }, (_, i) => i + 1);

type Props = {
  open: boolean;
  onClose: () => void;
  onAddTask: (task: BankTask) => void;
  sceneColor?: SceneColor;
  onDeleteTasks?: () => void;
  taskCount?: number;
};

export default function BankSidebar({ open, onClose, onAddTask, sceneColor, onDeleteTasks, taskCount }: Props) {
  const { bankFilter, setBankFilter } = useBoardStore();
  const { tasks, tasksLoading, tasksError, fetchTasks, setFilters } = useBankStore();
  const [searchQuery, setSearchQuery] = useState("");
  const [trashOpen, setTrashOpen] = useState(false);

  const colorDef = getSceneColorDef(sceneColor);

  useEffect(() => {
    if (bankFilter.ogeNum !== useBankStore.getState().filters.oge_task_number) {
      setFilters({ oge_task_number: bankFilter.ogeNum });
    }
    if (bankFilter.difficulty !== useBankStore.getState().filters.difficulty) {
      setFilters({ difficulty: bankFilter.difficulty });
    }
  }, [bankFilter, setFilters]);

  useEffect(() => {
    if (open) fetchTasks();
  }, [open, fetchTasks]);

  const filteredTasks = searchQuery.trim()
    ? tasks.filter((t) => t.title.toLowerCase().includes(searchQuery.toLowerCase()))
    : tasks;

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Trash can panel - attached to the left of BankSidebar */}
          <motion.div
            initial={{ x: "100%", opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: "100%", opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 34, delay: 0.05 }}
            className="absolute right-80 top-0 bottom-0 w-12 bg-white border-l border-surface-200 shadow-lg z-20 flex flex-col items-center pt-3"
          >
            <button
              onClick={() => setTrashOpen(!trashOpen)}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all ${
                trashOpen
                  ? "bg-rose-100 text-rose-600 shadow-sm"
                  : "bg-surface-50 text-surface-500 hover:bg-rose-50 hover:text-rose-500"
              }`}
              title="Корзина"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                <line x1="10" y1="11" x2="10" y2="17" />
                <line x1="14" y1="11" x2="14" y2="17" />
              </svg>
            </button>

            {taskCount !== undefined && taskCount > 0 && (
              <span className="text-[10px] font-bold text-surface-500 mt-1">{taskCount}</span>
            )}

            <AnimatePresence>
              {trashOpen && (
                <motion.div
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -8 }}
                  className="absolute right-full mr-2 top-12 w-48 bg-white rounded-xl border border-surface-200 shadow-xl p-3 z-30"
                >
                  <p className="text-xs font-semibold text-surface-900 mb-1">Корзина</p>
                  <p className="text-[11px] text-surface-500 mb-3">Удалить все задания из сцены?</p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => { onDeleteTasks?.(); setTrashOpen(false); }}
                      className="flex-1 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-medium hover:bg-rose-600 transition-colors"
                    >
                      Удалить все
                    </button>
                    <button
                      onClick={() => setTrashOpen(false)}
                      className="flex-1 py-1.5 rounded-lg border border-surface-200 text-surface-600 text-xs font-medium hover:bg-surface-50 transition-colors"
                    >
                      Отмена
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          {/* Bank Sidebar */}
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
            className="absolute right-0 top-0 bottom-0 w-80 bg-white shadow-quiz z-20 flex flex-col"
            style={{ borderLeft: `3px solid ${colorDef.accent}` }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-surface-100">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: colorDef.accent }} />
                <h2 className="font-semibold text-surface-900">Банк задач ОГЭ</h2>
              </div>
              <button onClick={onClose} className="text-surface-700 hover:text-surface-900 text-lg leading-none">✕</button>
            </div>

            {/* Filters */}
            <div className="px-4 py-3 border-b border-surface-100 space-y-3">
              <div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Поиск по названию..."
                  className="w-full border border-surface-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:border-brand-400 text-surface-900"
                />
              </div>
              <div>
                <p className="text-xs font-medium text-surface-700 mb-1.5">Номер задания ОГЭ</p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => setBankFilter({ ogeNum: null })}
                    className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                      bankFilter.ogeNum === null
                        ? "text-white border-transparent"
                        : "border-surface-200 text-surface-700 hover:border-brand-400"
                    }`}
                    style={bankFilter.ogeNum === null ? { backgroundColor: colorDef.accent } : {}}
                  >
                    Все
                  </button>
                  {OGE_NUMS.map((n) => (
                    <button
                      key={n}
                      onClick={() => setBankFilter({ ogeNum: n })}
                      className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                        bankFilter.ogeNum === n
                          ? "text-white border-transparent"
                          : "border-surface-200 text-surface-700 hover:border-brand-400"
                      }`}
                      style={bankFilter.ogeNum === n ? { backgroundColor: colorDef.accent } : {}}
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
                          ? "text-white border-transparent"
                          : "border-surface-200 text-surface-700 hover:border-brand-400"
                      }`}
                      style={bankFilter.difficulty === d ? { backgroundColor: colorDef.accent } : {}}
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
              {tasksLoading && (
                <div className="flex justify-center py-8">
                  <div className="w-6 h-6 border-2 rounded-full animate-spin" style={{ borderColor: `${colorDef.accent}33`, borderTopColor: colorDef.accent }} />
                </div>
              )}
              {!tasksLoading && tasksError && (
                <div className="text-xs text-rose-600 bg-rose-50 rounded-xl px-3 py-2.5 mt-2">
                  <p className="font-medium mb-1">Ошибка подключения к бекенду</p>
                  <p className="text-rose-500 font-mono break-all">{tasksError}</p>
                </div>
              )}
              {!tasksLoading && !tasksError && filteredTasks.length === 0 && (
                <p className="text-sm text-surface-700 text-center py-8">Задачи не найдены</p>
              )}
              {!tasksLoading && filteredTasks.map((task) => (
                <motion.div key={task.id} layout className="rounded-xl border border-surface-200 bg-surface-50 hover:bg-white transition-all group" style={{ ["--hover-border" as string]: colorDef.accent }}>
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
                        <span className="text-[11px] font-bold rounded px-1.5 py-0.5" style={{ color: colorDef.accent, backgroundColor: `${colorDef.accent}15` }}>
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
                      className="w-full text-xs font-medium py-1 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                      style={{ color: colorDef.accent, backgroundColor: `${colorDef.accent}12` }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = `${colorDef.accent}22`)}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = `${colorDef.accent}12`)}
                    >
                      + Добавить в сцену
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
