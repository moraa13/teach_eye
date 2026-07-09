import { useState, useEffect } from "react";
import { bankApi } from "../../api";
import type { BankTask } from "../../types";

type Props = {
  onClose: () => void;
  onSelect: (taskId: number) => void;
};

const DIFF_LABELS: Record<string, string> = { easy: "Лёгкое", medium: "Среднее", hard: "Сложное" };
const DIFF_COLORS: Record<string, string> = {
  easy: "bg-emerald-50 text-emerald-700 border-emerald-200",
  medium: "bg-amber-50 text-amber-700 border-amber-200",
  hard: "bg-rose-50 text-rose-700 border-rose-200",
};

export default function TaskPickerDrawer({ onClose, onSelect }: Props) {
  const [tasks, setTasks] = useState<BankTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [ogeNum, setOgeNum] = useState<number | undefined>();
  const [difficulty, setDifficulty] = useState<string>("");

  useEffect(() => {
    setLoading(true);
    bankApi.tasks({
      q: searchQuery || undefined,
      oge_task_number: ogeNum,
      difficulty: difficulty || undefined,
    })
      .then(setTasks)
      .catch(() => setTasks([]))
      .finally(() => setLoading(false));
  }, [searchQuery, ogeNum, difficulty]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-surface-50 rounded-2xl shadow-xl w-[600px] max-h-[80vh] flex flex-col">
        <div className="p-4 border-b border-surface-200 shrink-0">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-surface-900">Выбрать задачу из банка</h3>
            <button onClick={onClose} className="text-xs text-surface-500 hover:text-surface-700">✕</button>
          </div>
          <div className="flex gap-2">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск..."
              className="flex-1 text-xs px-2 py-1.5 rounded-lg border border-surface-200 focus:outline-none focus:border-brand-400"
            />
            <select
              value={ogeNum ?? ""}
              onChange={(e) => setOgeNum(e.target.value ? Number(e.target.value) : undefined)}
              className="text-xs px-2 py-1.5 rounded-lg border border-surface-200 bg-surface-50"
            >
              <option value="">Все №</option>
              {Array.from({ length: 15 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>№ {n}</option>
              ))}
            </select>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="text-xs px-2 py-1.5 rounded-lg border border-surface-200 bg-surface-50"
            >
              <option value="">Любая</option>
              <option value="easy">Лёгкое</option>
              <option value="medium">Среднее</option>
              <option value="hard">Сложное</option>
            </select>
          </div>
        </div>
        <div className="flex-1 overflow-auto">
          {loading ? (
            <div className="p-4 text-center text-xs text-surface-500">Загрузка...</div>
          ) : tasks.length === 0 ? (
            <div className="p-4 text-center text-xs text-surface-500">Задач не найдено</div>
          ) : (
            tasks.map((t) => (
              <button
                key={t.id}
                onClick={() => onSelect(t.id)}
                className="w-full text-left px-4 py-2.5 border-b border-surface-100 hover:bg-surface-50 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-surface-900 flex-1 truncate">{t.title}</span>
                  {t.oge_task_number && (
                    <span className="text-[10px] text-surface-500">№{t.oge_task_number}</span>
                  )}
                  {t.difficulty && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border ${DIFF_COLORS[t.difficulty] || ""}`}>
                      {DIFF_LABELS[t.difficulty] || t.difficulty}
                    </span>
                  )}
                </div>
                {t.answer_format && (
                  <p className="text-[10px] text-surface-400 mt-0.5">Ответ: {t.answer_format}</p>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
