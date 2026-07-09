import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { authApi, runApi, scheduleApi } from "../api";
import type { BankTask, Lesson, LessonRun, ScheduleEntry } from "../types";
import { useLessonsStore } from "../stores/lessons";
import { useBankStore } from "../stores/bank";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";

import LessonCard from "../components/library/LessonCard";
import TaskCard from "../components/library/TaskCard";
import LibrarySearch from "../components/library/LibrarySearch";
import ChipFilter from "../components/library/ChipFilter";
import DeleteConfirmModal from "../components/library/DeleteConfirmModal";
import AuthorPickerModal from "../components/library/AuthorPickerModal";
import TemplateGalleryModal from "../components/library/TemplateGalleryModal";

const WEEKDAY_NAMES = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

const GRADE_BANDS = [
  { label: "5", value: "5" },
  { label: "6", value: "6" },
  { label: "7", value: "7" },
  { label: "8-9", value: "8-9" },
  { label: "10-11", value: "10-11" },
];

const OGE_NUMS = Array.from({ length: 10 }, (_, i) => ({
  label: `№${i + 1}`,
  value: String(i + 1),
}));

const DIFF_OPTIONS = [
  { label: "Лёгкое", value: "easy" },
  { label: "Среднее", value: "medium" },
  { label: "Сложное", value: "hard" },
];

const DIFF_CHIP_COLORS: Record<string, string> = {
  easy: "bg-emerald-500 text-white",
  medium: "bg-amber-500 text-white",
  hard: "bg-rose-500 text-white",
};

type LaunchState =
  | { phase: "idle" }
  | { phase: "picking"; lesson: Lesson }
  | { phase: "live"; lesson: Lesson; run: LessonRun };

type DeleteTarget =
  | { kind: "lesson"; item: Lesson }
  | { kind: "task"; item: BankTask }
  | null;

function NewLessonCard({ onCreate }: { onCreate: () => void }) {
  return (
    <button
      onClick={onCreate}
      className="bg-white rounded-2xl border-2 border-dashed border-surface-200 p-4 flex flex-col items-center justify-center gap-2 min-h-[148px] hover:border-brand-300 hover:bg-brand-500/15/30 transition-colors text-surface-500 hover:text-brand-500"
    >
      <span className="text-2xl">+</span>
      <span className="text-xs font-medium">Новый урок</span>
    </button>
  );
}

function LaunchOverlay({
  state,
  onCancel,
  onLaunched,
}: {
  state: LaunchState;
  onCancel: () => void;
  onLaunched: (run: LessonRun) => void;
}) {
  const nav = useNavigate();
  const { classes: allClasses, fetchClasses } = useRosterStore();
  const [className, setClassName] = useState("");
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => { fetchClasses(); }, [fetchClasses]);

  if (state.phase === "idle") return null;

  async function launch() {
    if (state.phase !== "picking") return;
    setLaunching(true);
    setError(null);
    try {
      const env = await runApi.create(state.lesson.id, className);
      onLaunched((env as any)?.run ?? env);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setLaunching(false);
    }
  }

  function copyCode() {
    if (state.phase !== "live") return;
    navigator.clipboard.writeText(state.run.access_code).then(() => {
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 16 }}
        className="w-full max-w-sm mx-4 bg-white rounded-2xl shadow-2xl overflow-hidden"
      >
        {state.phase === "picking" && (
          <div className="p-6 space-y-4">
            <div>
              <p className="text-xs font-medium text-surface-600 uppercase tracking-wide mb-1">Запуск урока</p>
              <p className="font-semibold text-surface-900">{state.lesson.title}</p>
            </div>
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Класс</label>
              <select
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full border border-surface-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-brand-400 text-surface-900"
                autoFocus
              >
                <option value="">— выбери класс —</option>
                {allClasses.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            {error && <p className="text-xs text-rose-600 bg-rose-50 rounded-lg px-3 py-2">{error}</p>}
            <div className="flex gap-2 pt-1">
              <button onClick={onCancel} className="flex-1 py-2.5 rounded-xl border border-surface-200 text-surface-700 text-sm font-medium hover:bg-surface-50">Отмена</button>
              <button onClick={launch} disabled={launching} className="flex-1 py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-40">
                {launching ? "Запуск…" : "▶ Запустить"}
              </button>
            </div>
          </div>
        )}
        {state.phase === "live" && (
          <div>
            <div className="bg-brand-500 px-6 pt-6 pb-8 text-white">
              <p className="text-xs font-medium text-brand-200 uppercase tracking-wide mb-3">Урок идёт · {state.lesson.title}</p>
              <div className="flex items-center gap-3">
                <p className="text-5xl font-black tracking-[0.18em] font-mono leading-none">{state.run.access_code}</p>
                <button onClick={copyCode} className={`px-3 py-1.5 rounded-xl text-xs font-medium ${copied ? "bg-emerald-400" : "bg-white/20 hover:bg-white/30"} text-white`}>
                  {copied ? "✓" : "📋"}
                </button>
              </div>
              <p className="text-[11px] text-brand-300 mt-3"><span className="font-mono bg-white/10 rounded px-1">{window.location.origin}/student</span></p>
            </div>
            <div className="p-4 space-y-2">
              <button onClick={() => nav(`/teacher/live/${state.run.id}`)} className="w-full py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600">Открыть управление →</button>
              <button onClick={onCancel} className="w-full py-2 rounded-xl border border-surface-200 text-surface-700 text-xs hover:bg-surface-50">Закрыть</button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}

function NextLessonBanner({ entry, onLaunch }: { entry: ScheduleEntry; onLaunch: (lesson: Lesson) => void }) {
  const nav = useNavigate();
  const lessons = useLessonsStore((s) => s.lessons);
  const lesson = lessons.find((l) => l.id === entry.lesson_id);

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-gradient-to-r from-brand-500 to-brand-600 rounded-2xl p-4 text-white shadow-lg"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-brand-200 uppercase tracking-wide mb-1">Следующий урок</p>
          <p className="font-semibold text-lg truncate">{lesson?.title ?? entry.lesson_title}</p>
          <p className="text-sm text-brand-200 mt-1">
            {WEEKDAY_NAMES[entry.weekday]} · {entry.lesson_number} урок · {entry.class_name}
            {entry.room ? ` · каб. ${entry.room}` : ""}
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            onClick={() => nav(`/teacher/board?lesson=${entry.lesson_id}`)}
            className="px-3 py-2 rounded-xl bg-white/20 hover:bg-white/30 text-sm font-medium transition-colors"
          >
            Редактировать
          </button>
          <button
            onClick={() => lesson && onLaunch(lesson)}
            className="px-4 py-2 rounded-xl bg-white text-brand-600 text-sm font-semibold hover:bg-brand-500/15 transition-colors"
          >
            ▶ Запустить
          </button>
        </div>
      </div>
    </motion.div>
  );
}

export default function Landing() {
  const nav = useNavigate();
  const [tab, setTab] = useState<"lessons" | "tasks">("lessons");

  const { auth, clearAuth } = useSessionStore();
  const isTeacher = auth?.profile.role === "teacher";

  const {
    lessons, lessonsLoading, fetchLessons, createLesson,
    setLessonFilter, deleteLesson, assignAuthor, fetchAuthors,
    authors, lessonFilters,
  } = useLessonsStore();

  const {
    tasks, tasksLoading, fetchTasks,
    setFilters: setBankFilters, filters: bankFilters,
  } = useBankStore();

  const [creating, setCreating] = useState(false);
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);
  const [launch, setLaunch] = useState<LaunchState>({ phase: "idle" });

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [deleting, setDeleting] = useState(false);

  const [authorModal, setAuthorModal] = useState<{ open: boolean; lesson: Lesson | null }>({
    open: false,
    lesson: null,
  });
  const [galleryOpen, setGalleryOpen] = useState(false);

  const [nextLesson, setNextLesson] = useState<ScheduleEntry | null>(null);

  useEffect(() => {
    if (isTeacher) {
      fetchLessons(true);
      fetchAuthors();
      scheduleApi.nextLesson().then((data) => {
        if (data?.entry) setNextLesson(data.entry);
      }).catch(() => {});
    }
  }, [isTeacher, fetchLessons, fetchAuthors]);

  useEffect(() => {
    if (tab === "tasks" && isTeacher) {
      fetchTasks(true);
    }
  }, [tab, isTeacher, fetchTasks]);

  const handleSearchLessons = useCallback(
    (val: string) => setLessonFilter("q", val),
    [setLessonFilter],
  );

  const handleSearchTasks = useCallback(
    (val: string) => setBankFilters({ q: val }),
    [setBankFilters],
  );

  async function createEmptyLesson() {
    setCreating(true);
    try {
      const lesson = await createLesson({
        title: "Новый урок", topic: "", grade_band: "",
        scenes: [{ title: "Сцена 1", notes_text: "", widgets: [] }],
      });
      nav(`/teacher/board?lesson=${(lesson as any).id}`);
    } finally {
      setCreating(false);
    }
  }

  function handleLaunched(run: LessonRun) {
    if (launch.phase !== "picking") return;
    setLaunch({ phase: "live", lesson: launch.lesson, run });
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === "lesson") {
        await deleteLesson(deleteTarget.item.id);
      } else {
        const { deleteTask } = useBankStore.getState();
        await deleteTask(deleteTarget.item.id);
      }
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  }

  function handleSaveAuthor(name: string) {
    if (authorModal.lesson) {
      assignAuthor(authorModal.lesson.id, name);
    }
  }

  function logout() {
    authApi.logout().catch(() => {});
    clearAuth();
    nav("/");
  }

  return (
    <div className="min-h-screen bg-surface-50 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-surface-200 px-5 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4">
          <h1 className="text-xl font-bold text-brand-700">Метод548</h1>
          {isTeacher && (
            <div className="flex gap-1">
              {(["lessons", "tasks"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${
                    tab === t
                      ? "bg-brand-500/25 text-brand-700"
                      : "text-surface-600 hover:text-surface-900 hover:bg-surface-100"
                  }`}
                >
                  {t === "lessons" ? "📋 Уроки" : "🎯 Задания"}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isTeacher ? (
            <>
              <button
                onClick={() => nav("/teacher/schedule")}
                className="text-sm font-medium px-3 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:border-brand-400 hover:text-brand-600 transition-colors"
              >
                📅 Расписание
              </button>
              <button
                onClick={() => nav("/teacher/library")}
                className="text-sm font-medium px-3 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:border-brand-400 hover:text-brand-600 transition-colors"
              >
                📚 Полная библиотека
              </button>
              <button
                onClick={logout}
                className="text-sm font-medium px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors"
              >
                Выйти
              </button>
            </>
          ) : (
            <button
              onClick={() => nav("/teacher/login")}
              className="text-sm font-medium px-3 py-1.5 rounded-lg bg-brand-500 text-white hover:bg-brand-600 transition-colors"
            >
              Войти
            </button>
          )}
        </div>
      </header>

      {/* Next lesson banner */}
      {nextLesson && (
        <div className="px-5 pt-4">
          <NextLessonBanner
            entry={nextLesson}
            onLaunch={(lesson) => setLaunch({ phase: "picking", lesson })}
          />
        </div>
      )}

      {/* Content */}
      {isTeacher ? (
        <div className="flex-1 flex overflow-hidden">
          {tab === "lessons" && (
          <div className="flex-1 overflow-auto">
            <div className="px-5 pt-4 pb-2 space-y-3 border-b border-surface-100 bg-white">
              <LibrarySearch
                value={lessonFilters.q}
                onChange={handleSearchLessons}
                placeholder="Поиск по названию или теме..."
              />
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <p className="text-xs font-medium text-surface-600 mb-1">Класс</p>
                  <ChipFilter
                    options={GRADE_BANDS}
                    value={lessonFilters.grade_band || null}
                    onChange={(v) => setLessonFilter("grade_band", v ?? "")}
                  />
                </div>
                <div>
                  <p className="text-xs font-medium text-surface-600 mb-1">Учитель</p>
                  <select
                    value={lessonFilters.author}
                    onChange={(e) => setLessonFilter("author", e.target.value)}
                    className="text-xs border border-surface-200 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900"
                  >
                    <option value="">Все</option>
                    {authors.map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="p-5">
              {lessonsLoading ? (
                <div className="flex justify-center py-16">
                  <div className="w-7 h-7 border-2 border-brand-300 border-t-brand-500 rounded-full animate-spin" />
                </div>
              ) : (
                <>
                  {lessons.length === 0 && (
                    <div className="text-center py-20">
                      <p className="text-4xl mb-3">📋</p>
                      <p className="font-semibold text-surface-900 text-lg mb-1">Уроков не найдено</p>
                      <button
                        onClick={createEmptyLesson}
                        disabled={creating}
                        className="mt-3 px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-50"
                      >
                        {creating ? "Создаём…" : "+ Создать урок"}
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                    {lessons.map((lesson) => (
                      <LessonCard
                        key={lesson.id}
                        lesson={lesson}
                        onLaunch={(l) => setLaunch({ phase: "picking", lesson: l })}
                        onEdit={(l) => nav(`/teacher/board?lesson=${l.id}`)}
                        onDelete={(l) => setDeleteTarget({ kind: "lesson", item: l })}
                        onAssignAuthor={(l) => setAuthorModal({ open: true, lesson: l })}
                      />
                    ))}
                    <NewLessonCard onCreate={() => setGalleryOpen(true)} />
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {tab === "tasks" && (
          <div className="flex-1 overflow-auto">
            <div className="px-5 pt-4 pb-2 space-y-3 border-b border-surface-100 bg-white">
              <LibrarySearch
                value={bankFilters.q}
                onChange={handleSearchTasks}
                placeholder="Поиск заданий..."
              />
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <p className="text-xs font-medium text-surface-600 mb-1">Номер задания ОГЭ</p>
                  <ChipFilter
                    options={OGE_NUMS}
                    value={bankFilters.oge_task_number != null ? String(bankFilters.oge_task_number) : null}
                    onChange={(v) =>
                      setBankFilters({ oge_task_number: v != null ? Number(v) : null })
                    }
                  />
                </div>
                <div>
                  <p className="text-xs font-medium text-surface-600 mb-1">Сложность</p>
                  <ChipFilter
                    options={DIFF_OPTIONS}
                    value={bankFilters.difficulty}
                    onChange={(v) => setBankFilters({ difficulty: v })}
                    colorMap={DIFF_CHIP_COLORS}
                  />
                </div>
              </div>

              <div className="pb-2">
                <label className="text-xs font-medium text-surface-700 mb-1.5 block">
                  Добавить задание в урок:
                </label>
                <select
                  value={selectedLesson?.id ?? ""}
                  onChange={(e) => {
                    const l = lessons.find((x) => String(x.id) === e.target.value) ?? null;
                    setSelectedLesson(l);
                  }}
                  className="text-sm border border-surface-200 rounded-xl px-3 py-2 bg-white focus:outline-none focus:border-brand-400 text-surface-900 w-full max-w-xs"
                >
                  <option value="">— выбери урок —</option>
                  {lessons.map((l) => (
                    <option key={l.id} value={l.id}>{l.title}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-5">
              {tasksLoading ? (
                <div className="flex justify-center py-12">
                  <div className="w-7 h-7 border-2 border-brand-300 border-t-brand-500 rounded-full animate-spin" />
                </div>
              ) : tasks.length === 0 ? (
                <div className="text-center py-16">
                  <p className="text-4xl mb-3">🎯</p>
                  <p className="font-semibold text-surface-900 mb-1">Заданий не найдено</p>
                  <p className="text-sm text-surface-600">Попробуйте изменить фильтры</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                  {tasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      onDelete={(t) => setDeleteTarget({ kind: "task", item: t })}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      ) : (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="text-center max-w-md">
            <h2 className="text-2xl font-bold text-surface-900 mb-2">Добро пожаловать в Метод548</h2>
            <p className="text-surface-700 mb-6">Интерактивные уроки для подготовки к ОГЭ по информатике</p>
            <button
              onClick={() => nav("/teacher/login")}
              className="px-6 py-3 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600 transition-colors"
            >
              Войти как учитель
            </button>
          </div>
        </div>
      )}

      <AnimatePresence>
        {launch.phase !== "idle" && (
          <LaunchOverlay
            state={launch}
            onCancel={() => setLaunch({ phase: "idle" })}
            onLaunched={handleLaunched}
          />
        )}
      </AnimatePresence>

      <DeleteConfirmModal
        open={deleteTarget !== null}
        title={
          deleteTarget?.kind === "lesson"
            ? `Удалить урок «${deleteTarget.item.title}»?`
            : deleteTarget?.kind === "task"
            ? `Удалить задание «${deleteTarget.item.title}»?`
            : ""
        }
        description="Это действие нельзя отменить."
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
        loading={deleting}
      />

      <AuthorPickerModal
        open={authorModal.open}
        currentAuthor={authorModal.lesson?.author_name ?? ""}
        authors={authors}
        onSave={handleSaveAuthor}
        onClose={() => setAuthorModal({ open: false, lesson: null })}
      />

      <TemplateGalleryModal
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        onCreateEmpty={createEmptyLesson}
        onCloned={(lesson) => { setGalleryOpen(false); nav(`/teacher/board?lesson=${(lesson as any).id}`); }}
      />
    </div>
  );
}
