import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { runApi, lessonApi } from "../../api";
import type { LessonRun } from "../../types";
import TeacherLayout from "../../components/TeacherLayout";

export default function TeacherSchedule() {
  const nav = useNavigate();
  const [runs, setRuns] = useState<LessonRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterClass, setFilterClass] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    fetchHistory();
  }, [filterClass]);

  async function fetchHistory() {
    setLoading(true);
    try {
      const data = await runApi.list();
      const ended = data.filter((r) => r.status === "ended");
      const filtered = filterClass ? ended.filter((r) => r.class_name === filterClass) : ended;
      const sorted = filtered.sort((a, b) =>
        (b.ended_at ?? "").localeCompare(a.ended_at ?? "")
      );
      setRuns(sorted);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }

  async function handleClone(run: LessonRun) {
    try {
      const lesson = await lessonApi.get(run.lesson_id);
      const { id: _id, ...rest } = lesson;
      await lessonApi.create({
        ...rest,
        is_template: true,
        title: `${lesson.title} (шаблон)`,
        status: "draft",
      });
      setToast("Шаблон создан!");
      setTimeout(() => setToast(null), 3000);
    } catch {
      setToast("Ошибка при создании шаблона");
      setTimeout(() => setToast(null), 3000);
    }
  }

  function formatDate(iso: string | null): string {
    if (!iso) return "—";
    const d = new Date(iso);
    return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" }) +
      " " + d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  }

  return (
    <TeacherLayout title="Расписание уроков">
      <div className="max-w-4xl mx-auto p-6 space-y-4">
        {/* Toast */}
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className={`fixed top-4 right-4 z-50 px-4 py-2 rounded-xl text-sm font-medium shadow-lg ${
              toast.includes("Ошибка") ? "bg-rose-500 text-white" : "bg-emerald-500 text-white"
            }`}
          >
            {toast}
          </motion.div>
        )}

        {/* Filters */}
        <div className="flex gap-3 flex-wrap">
          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="px-3 py-2 rounded-xl border border-surface-200 text-sm bg-white focus:outline-none focus:border-brand-400"
          >
            <option value="">Все классы</option>
            {["6Д","6Е","6З","6И","6Л","8А","8Б","8В","8Д","8Ч","8Ш","8Ю","8Я","9А","9Б","9В","9Д","9Ч","9Ш","9Ю","9Я","11Ч"].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <p className="text-xs text-surface-500">
          Редактируется исходный урок (конструктор). Live-добавленное во время урока живёт в снапшоте run'а.
        </p>

        {/* Runs list */}
        {loading ? (
          <div className="text-center py-12">
            <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm text-surface-700 mt-3">Загрузка…</p>
          </div>
        ) : runs.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-4xl mb-3"></p>
            <p className="text-surface-700 font-medium">Уроков пока нет</p>
            <p className="text-sm text-surface-500 mt-1">Проведённые уроки появятся здесь</p>
          </div>
        ) : (
          <div className="space-y-2">
            {runs.map((run) => (
              <motion.div
                key={run.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-2xl border border-surface-200 bg-white p-4 hover:shadow-card transition-all"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-surface-100 text-surface-600">
                        Завершён
                      </span>
                      <span className="text-xs text-surface-500">{run.class_name}</span>
                    </div>
                    <h3 className="text-base font-semibold text-surface-900 truncate">{run.lesson_title}</h3>
                    <p className="text-xs text-surface-700 mt-1">
                      {formatDate(run.ended_at ?? null)} · {run.participants.length} учеников · {run.scene_count} сцен
                    </p>
                  </div>

                  <div className="flex gap-2 shrink-0">
                    <button
                      onClick={() => nav(`/teacher/board?lesson=${run.lesson_id}`)}
                      className="px-3 py-1.5 rounded-lg border border-surface-200 text-sm text-surface-700 hover:border-brand-400 hover:bg-brand-50 transition-colors"
                      title="Редактировать урок"
                    >
                      Редактировать
                    </button>
                    <button
                      onClick={() => handleClone(run)}
                      className="px-3 py-1.5 rounded-lg bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors"
                      title="Сохранить как шаблон"
                    >
                      Шаблон
                    </button>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </TeacherLayout>
  );
}
