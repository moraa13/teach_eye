import { useEffect, useState, useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  flexRender,
  createColumnHelper,
  type SortingState,
} from "@tanstack/react-table";
import TeacherLayout from "../../components/TeacherLayout";
import StudentStatsView from "../../components/StudentStatsView";
import ScoreBar from "../../components/ScoreBar";
import { useRosterStore } from "../../stores/roster";
import { useStatsStore } from "../../stores/stats";
import { useSessionStore } from "../../stores/session";
import { teacherApi, runApi } from "../../api";
import type { StudentStats, TeacherStudentRow, ScoreConfig, ScoreInterval, LessonRun } from "../../types";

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

// ── Score Config Editor ────────────────────────────────────────────────────────

function ScoreConfigEditor({
  existing,
  lessonRunId,
  onSaved,
  onClose,
}: {
  existing: ScoreConfig | null;
  lessonRunId?: number | null;
  onSaved: (cfg: ScoreConfig) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(existing?.name ?? "");
  const [basePts, setBasePts] = useState(existing?.base_points_per_task ?? 1.0);
  const [intervals, setIntervals] = useState<ScoreInterval[]>(
    existing?.intervals.length
      ? [...existing.intervals].sort((a, b) => b.min_score - a.min_score)
      : [{ min_score: 9, grade: "5" }, { min_score: 7, grade: "4" }, { min_score: 5, grade: "3" }, { min_score: 0, grade: "2" }],
  );
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  function addInterval() {
    setIntervals((prev) => [{ min_score: 0, grade: "" }, ...prev]);
  }
  function removeInterval(i: number) {
    setIntervals((prev) => prev.filter((_, idx) => idx !== i));
  }
  function updateInterval(i: number, field: keyof ScoreInterval, value: string) {
    setIntervals((prev) =>
      prev.map((iv, idx) =>
        idx === i ? { ...iv, [field]: field === "min_score" ? parseFloat(value) || 0 : value } : iv,
      ),
    );
  }

  async function save() {
    setSaving(true);
    setErr("");
    try {
      const payload = {
        lesson_run_id: lessonRunId ?? null,
        name: name || null,
        base_points_per_task: basePts,
        intervals: intervals.filter((iv) => iv.grade.trim()),
      };
      const saved = existing
        ? await teacherApi.updateScoreConfig(existing.id, payload)
        : await teacherApi.createScoreConfig(payload);
      onSaved(saved);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Ошибка сохранения");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="text-xs text-surface-700 mb-1 block">Название (необязательно)</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Контрольная работа №1"
          className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:border-brand-400 focus:outline-none"
        />
      </div>
      <div>
        <label className="text-xs text-surface-700 mb-1 block">Баллов за задание (базовых)</label>
        <input
          type="number"
          min={0.1}
          step={0.5}
          value={basePts}
          onChange={(e) => setBasePts(parseFloat(e.target.value) || 1)}
          className="w-32 px-3 py-2 rounded-xl border border-surface-200 text-sm focus:border-brand-400 focus:outline-none"
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-surface-900">Интервалы оценок</p>
          <button
            onClick={addInterval}
            className="text-xs px-2 py-1 rounded-lg bg-brand-500/15 text-brand-700 hover:bg-brand-500/25"
          >
            + Добавить
          </button>
        </div>
        <div className="space-y-2">
          {intervals.map((iv, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-xs text-surface-700 shrink-0">≥</span>
              <input
                type="number"
                value={iv.min_score}
                onChange={(e) => updateInterval(i, "min_score", e.target.value)}
                className="w-20 px-2 py-1.5 rounded-lg border border-surface-200 text-sm focus:border-brand-400 focus:outline-none"
              />
              <span className="text-xs text-surface-700 shrink-0">→</span>
              <input
                value={iv.grade}
                onChange={(e) => updateInterval(i, "grade", e.target.value)}
                placeholder="5"
                className="w-20 px-2 py-1.5 rounded-lg border border-surface-200 text-sm focus:border-brand-400 focus:outline-none"
              />
              <button
                onClick={() => removeInterval(i)}
                className="text-rose-400 hover:text-rose-600 text-sm px-1"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      </div>

      {err && <p className="text-xs text-rose-600">{err}</p>}

      <div className="flex gap-2">
        <button
          onClick={save}
          disabled={saving}
          className="flex-1 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-50"
        >
          {saving ? "Сохраняем…" : "Сохранить"}
        </button>
        <button
          onClick={onClose}
          className="px-4 py-2 rounded-xl border border-surface-200 text-sm hover:bg-surface-50"
        >
          Отмена
        </button>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function TeacherStats() {
  const { classes, selectedClass, fetchClasses, setSelectedClass } = useRosterStore();
  const { teacherOverview, teacherOverviewLoading, fetchTeacherOverview, fetchDrillDownStats } = useStatsStore();

  const [drill, setDrill] = useState<{ row: TeacherStudentRow; stats: StudentStats | null } | null>(null);
  const [showConfigEditor, setShowConfigEditor] = useState(false);
  const [configs, setConfigs] = useState<ScoreConfig[]>([]);
  const [lessonRuns, setLessonRuns] = useState<LessonRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);

  useEffect(() => { fetchClasses(); }, [fetchClasses]);

  useEffect(() => {
    fetchTeacherOverview(selectedClass || undefined);
  }, [selectedClass, fetchTeacherOverview]);

  useEffect(() => {
    loadLessonRuns();
  }, []);

  useEffect(() => {
    loadConfigs();
  }, [selectedRunId]);

  async function loadLessonRuns() {
    try {
      const runs = await runApi.list();
      setLessonRuns(runs);
      if (runs.length > 0 && !selectedRunId) {
        setSelectedRunId(runs[0].id);
      }
    } catch { /* ignore */ }
  }

  async function loadConfigs() {
    try {
      const data = selectedRunId
        ? await teacherApi.scoreConfigs(selectedRunId)
        : await teacherApi.scoreConfigs();
      setConfigs(data);
    } catch { /* ignore */ }
  }

  async function openDrill(row: TeacherStudentRow) {
    setDrill({ row, stats: null });
    await fetchDrillDownStats(row.id);
    const stats = useStatsStore.getState().drillDownStats;
    setDrill({ row, stats });
  }

  function downloadExcel() {
    const url = teacherApi.exportExcelUrl(
      selectedClass ? { class_name: selectedClass } : undefined,
    );
    const token = useSessionStore.getState().auth?.token ?? "";
    fetch(`/api${url}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => r.blob())
      .then((blob) => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `stats_${selectedClass || "all"}.xlsx`;
        a.click();
        URL.revokeObjectURL(a.href);
      })
      .catch(() => {});
  }

  const t = teacherOverview?.totals;
  const maxScore = teacherOverview?.students.reduce((m, s) => Math.max(m, s.total_score), 0) ?? 0;

  const students = (teacherOverview?.students ?? [])
    .slice()
    .sort((a, b) => Number(b.at_risk) - Number(a.at_risk) || a.accuracy - b.accuracy);

  // TanStack Table for student list
  const [sorting, setSorting] = useState<SortingState>([]);
  const columnHelper = createColumnHelper<TeacherStudentRow>();

  const columns = useMemo(() => [
    columnHelper.accessor("name", {
      header: "Ученик",
      cell: (info) => {
        const s = info.row.original;
        return (
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-brand-500/25 flex items-center justify-center text-brand-600 font-bold text-sm shrink-0">
              {s.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="font-medium text-surface-900 truncate">{s.name}</p>
              <p className="text-xs text-surface-700">{s.class_name}</p>
            </div>
          </div>
        );
      },
    }),
    columnHelper.accessor("attempts", {
      header: "Решений",
      cell: (info) => <span className="text-sm text-surface-900">{info.getValue()}</span>,
    }),
    columnHelper.accessor("total_score", {
      header: "Баллы",
      cell: (info) => {
        const score = info.getValue();
        return (
          <div className="w-20">
            <p className="text-[10px] text-surface-700 text-right mb-0.5">{score.toFixed(1)}б</p>
            <div className="h-1.5 rounded-full bg-surface-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-brand-400"
                style={{ width: `${maxScore > 0 ? Math.min((score / maxScore) * 100, 100) : 0}%` }}
              />
            </div>
          </div>
        );
      },
    }),
    columnHelper.accessor("accuracy", {
      header: "Верность",
      cell: (info) => {
        const acc = info.getValue();
        return (
          <div className="w-24">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] text-surface-700">{pct(acc)}</span>
            </div>
            <div className="h-2 rounded-full bg-surface-100 overflow-hidden">
              <div className={`h-full rounded-full ${accBar(acc)}`} style={{ width: pct(acc) }} />
            </div>
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "grade",
      header: "Оценка",
      cell: (info) => {
        const s = info.row.original;
        const activeConfig = configs[0];
        const grade = activeConfig
          ? (activeConfig.intervals
              .slice()
              .sort((a, b) => b.min_score - a.min_score)
              .find((iv) => s.total_score >= iv.min_score)?.grade ?? null)
          : null;
        return grade ? (
          <span className="text-sm font-bold px-2.5 py-0.5 rounded-full bg-brand-500/15 text-brand-700 border border-brand-200">
            {grade}
          </span>
        ) : null;
      },
    }),
    columnHelper.display({
      id: "risk",
      header: "",
      cell: (info) => {
        const s = info.row.original;
        return s.at_risk ? (
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-rose-50 text-rose-700">риск</span>
        ) : null;
      },
    }),
    columnHelper.display({
      id: "actions",
      header: "",
      cell: () => <span className="text-brand-400">→</span>,
    }),
  ], [configs, maxScore]);

  const table = useReactTable({
    data: students,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <TeacherLayout
      title="Статистика"
      actions={
        <div className="flex items-center gap-2">
          <select
            value={selectedRunId ?? ""}
            onChange={(e) => setSelectedRunId(e.target.value ? Number(e.target.value) : null)}
            className="px-3 py-1.5 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none bg-white text-sm max-w-[200px]"
          >
            <option value="">Все уроки</option>
            {lessonRuns.map((r) => (
              <option key={r.id} value={r.id}>
                #{r.id} · {r.class_name} · {r.status}
              </option>
            ))}
          </select>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none bg-white text-sm"
          >
            <option value="">Все классы</option>
            {classes.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button
            onClick={downloadExcel}
            className="px-3 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-700 text-sm font-medium hover:bg-emerald-100 flex items-center gap-1.5"
            title="Скачать Excel"
          >
            ↓ Excel
          </button>
          <button
            onClick={() => setShowConfigEditor((v) => !v)}
            className="px-3 py-1.5 rounded-xl border border-brand-200 bg-brand-500/15 text-brand-700 text-sm font-medium hover:bg-brand-500/25"
          >
            Разбалловка
          </button>
        </div>
      }
    >
      <div className="max-w-4xl mx-auto p-6 space-y-6">
        {/* Score config editor panel */}
        <AnimatePresence>
          {showConfigEditor && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="rounded-2xl border border-brand-200 bg-brand-500/15/40 p-5 shadow-card"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-surface-900">Настройка разбалловки</h3>
                <button
                  onClick={() => setShowConfigEditor(false)}
                  className="text-xs text-surface-700 hover:text-surface-900"
                >
                  ✕
                </button>
              </div>
              <ScoreConfigEditor
                existing={configs[0] ?? null}
                lessonRunId={selectedRunId}
                onSaved={(cfg) => {
                  setConfigs((prev) => {
                    const idx = prev.findIndex((c) => c.id === cfg.id);
                    return idx >= 0 ? prev.map((c) => (c.id === cfg.id ? cfg : c)) : [cfg, ...prev];
                  });
                  setShowConfigEditor(false);
                }}
                onClose={() => setShowConfigEditor(false)}
              />
              {configs.length > 0 && (
                <div className="mt-4 pt-4 border-t border-brand-200">
                  <p className="text-xs font-semibold text-surface-700 mb-2">Сохранённые конфигурации</p>
                  <div className="space-y-1">
                    {configs.map((cfg) => (
                      <div key={cfg.id} className="flex items-center gap-2 text-xs text-surface-700">
                        <span className="flex-1 truncate">{cfg.name || `Конфиг #${cfg.id}`}</span>
                        <span>{cfg.base_points_per_task}б/зад</span>
                        {cfg.intervals.map((iv) => (
                          <span key={iv.grade} className="px-1.5 py-0.5 rounded bg-white border border-surface-200">
                            ≥{iv.min_score}→{iv.grade}
                          </span>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {teacherOverviewLoading || !teacherOverview ? (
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
            {teacherOverview.by_oge.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-surface-900 mb-2">По заданиям ОГЭ (класс)</h3>
                <div className="flex flex-wrap gap-2">
                  {teacherOverview.by_oge.map((o) => (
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
                <div className="bg-white rounded-2xl border border-surface-200 overflow-hidden shadow-card">
                  <table className="w-full">
                    <thead className="bg-surface-50 border-b border-surface-200">
                      {table.getHeaderGroups().map((headerGroup) => (
                        <tr key={headerGroup.id}>
                          {headerGroup.headers.map((header) => (
                            <th
                              key={header.id}
                              className="px-4 py-3 text-left text-xs font-semibold text-surface-700 uppercase tracking-wide cursor-pointer hover:bg-surface-100 transition-colors"
                              onClick={header.column.getToggleSortingHandler()}
                            >
                              <div className="flex items-center gap-1">
                                {header.isPlaceholder
                                  ? null
                                  : flexRender(header.column.columnDef.header, header.getContext())}
                                {{ asc: " ↑", desc: " ↓" }[header.column.getIsSorted() as string] ?? null}
                              </div>
                            </th>
                          ))}
                        </tr>
                      ))}
                    </thead>
                    <tbody>
                      {table.getRowModel().rows.map((row) => (
                        <tr
                          key={row.id}
                          onClick={() => openDrill(row.original)}
                          className="border-b border-surface-100 last:border-b-0 hover:bg-brand-500/15/30 cursor-pointer transition-colors"
                        >
                          {row.getVisibleCells().map((cell) => (
                            <td key={cell.id} className="px-4 py-3">
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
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
                  <p className="text-[11px] text-surface-700">
                    {drill.row.class_name} · {drill.row.total_score.toFixed(2)} баллов
                  </p>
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
                  <>
                    {configs[0] && (
                      <div className="mb-5">
                        <ScoreBar
                          score={drill.row.total_score}
                          maxScore={configs[0].base_points_per_task * (drill.stats.totals.unique_tasks || 1)}
                          intervals={configs[0].intervals}
                          grade={
                            configs[0].intervals
                              .slice()
                              .sort((a, b) => b.min_score - a.min_score)
                              .find((iv) => drill.row.total_score >= iv.min_score)?.grade ?? null
                          }
                        />
                      </div>
                    )}
                    <StudentStatsView stats={drill.stats} />
                  </>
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
