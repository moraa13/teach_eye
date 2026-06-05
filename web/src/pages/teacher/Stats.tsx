import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import TeacherLayout from "../../components/TeacherLayout";
import StudentStatsView from "../../components/StudentStatsView";
import { authApi, teacherApi } from "../../api";
import type { StudentStats, TeacherOverview, TeacherStudentRow } from "../../types";

function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

function accBar(accuracy: number): string {
  if (accuracy >= 0.75) return "bg-emerald-400";
  if (accuracy >= 0.5) return "bg-amber-400";
  return "bg-rose-400";
}

function accChip(accuracy: number, attempts: number): string {
  if (attempts === 0) return "bg-surface-100 text-surface-500";
  if (accuracy >= 0.75) return "bg-emerald-50 text-emerald-700";
  if (accuracy >= 0.5) return "bg-amber-50 text-amber-700";
  return "bg-rose-50 text-rose-700";
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-surface-200 bg-white px-4 py-3 shadow-card">
      <p className="text-[11px] uppercase tracking-wide text-surface-700">{label}</p>
      <p className="text-2xl font-bold text-surface-900 mt-0.5">{value}</p>
    </div>
  );
}

export default function TeacherStats() {
  const [classes, setClasses] = useState<string[]>([]);
  const [className, setClassName] = useState("");
  const [overview, setOverview] = useState<TeacherOverview | null>(null);
  const [loading, setLoading] = useState(false);

  // Drill-down state.
  const [drill, setDrill] = useState<{ row: TeacherStudentRow; stats: StudentStats | null } | null>(null);

  useEffect(() => {
    authApi.classes().then((r) => setClasses(r.classes)).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    teacherApi
      .overview(className || undefined)
      .then(setOverview)
      .catch(() => setOverview(null))
      .finally(() => setLoading(false));
  }, [className]);

  async function openDrill(row: TeacherStudentRow) {
    setDrill({ row, stats: null });
    try {
      const stats = await teacherApi.studentStats(row.id);
      setDrill({ row, stats });
    } catch {
      setDrill(null);
    }
  }

  const t = overview?.totals;
  // At-risk first, then by accuracy ascending — the teacher's triage order.
  const students = (overview?.students ?? [])
    .slice()
    .sort((a, b) => Number(b.at_risk) - Number(a.at_risk) || a.accuracy - b.accuracy);

  return (
    <TeacherLayout
      title="Статистика"
      actions={
        <select
          value={className}
          onChange={(e) => setClassName(e.target.value)}
          className="px-3 py-1.5 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none bg-white text-sm"
        >
          <option value="">Все классы</option>
          {classes.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      }
    >
      <div className="max-w-4xl mx-auto p-6 space-y-6">
        {loading || !overview ? (
          <p className="text-surface-700 text-sm py-8 text-center">Загрузка…</p>
        ) : (
          <>
            {/* Totals */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StatCard label="Учеников" value={String(t!.students)} />
              <StatCard label="Средняя верность" value={pct(t!.avg_accuracy)} />
              <StatCard label="Всего решений" value={String(t!.attempts)} />
              <StatCard label="В зоне риска" value={String(t!.at_risk)} />
            </div>

            {/* Class OGE heatmap */}
            {overview.by_oge.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-surface-900 mb-2">По заданиям ОГЭ (класс)</h3>
                <div className="flex flex-wrap gap-2">
                  {overview.by_oge.map((o) => (
                    <div
                      key={o.oge_task_number}
                      className={`rounded-xl px-3 py-2 text-center ${accChip(o.accuracy, o.attempts)}`}
                      title={`Верно ${o.correct} из ${o.attempts}`}
                    >
                      <p className="text-xs font-semibold">№{o.oge_task_number}</p>
                      <p className="text-[11px]">{pct(o.accuracy)}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Student list */}
            <div>
              <h3 className="text-sm font-semibold text-surface-900 mb-2">Ученики</h3>
              {students.length === 0 ? (
                <p className="text-surface-700 text-sm py-6 text-center">
                  В этом классе пока нет учеников.
                </p>
              ) : (
                <div className="space-y-2">
                  {students.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => openDrill(s)}
                      className="w-full flex items-center gap-3 rounded-2xl border border-surface-200 bg-white px-4 py-3 shadow-card hover:border-brand-400 hover:shadow-card-hover transition-all text-left"
                    >
                      <div className="w-9 h-9 rounded-full bg-brand-100 flex items-center justify-center text-brand-600 font-bold text-sm shrink-0">
                        {s.name.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-surface-900 truncate">{s.name}</p>
                        <p className="text-xs text-surface-700">
                          {s.class_name} · {s.attempts} решений · ⭐ {(s.stars_tenths / 10).toFixed(1)}
                        </p>
                      </div>
                      {s.at_risk && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 shrink-0">
                          риск
                        </span>
                      )}
                      <div className="w-24 shrink-0">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] text-surface-700">{pct(s.accuracy)}</span>
                        </div>
                        <div className="h-2 rounded-full bg-surface-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${accBar(s.accuracy)}`}
                            style={{ width: pct(s.accuracy) }}
                          />
                        </div>
                      </div>
                      <span className="text-brand-400 shrink-0">→</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Drill-down overlay */}
      <AnimatePresence>
        {drill && (
          <>
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrill(null)}
              className="fixed inset-0 bg-black/20 backdrop-blur-sm z-30"
            />
            <motion.div
              key="panel"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 36 }}
              className="fixed top-0 right-0 bottom-0 w-full max-w-2xl bg-surface-50 z-40 overflow-auto shadow-quiz"
            >
              <header className="h-14 flex items-center justify-between px-5 bg-white border-b border-surface-200 sticky top-0">
                <div>
                  <p className="font-semibold text-surface-900">{drill.row.name}</p>
                  <p className="text-[11px] text-surface-700">{drill.row.class_name}</p>
                </div>
                <button
                  onClick={() => setDrill(null)}
                  className="text-sm text-surface-700 hover:text-surface-900 px-3 py-1.5 rounded-lg hover:bg-surface-50"
                >
                  Закрыть ✕
                </button>
              </header>
              <div className="p-5">
                {drill.stats ? (
                  <StudentStatsView stats={drill.stats} />
                ) : (
                  <p className="text-surface-700 text-sm py-8 text-center">Загрузка…</p>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </TeacherLayout>
  );
}
