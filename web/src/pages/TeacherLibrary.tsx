import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import TeacherLayout from "../components/TeacherLayout";
import TemplateEditor from "../components/TemplateEditor";
import { lessonApi, runApi, templateApi } from "../api";
import type { TaskTemplate, GenerateResult } from "../api";
import type { Lesson, LessonRun } from "../types";

// ── constants ─────────────────────────────────────────────────────────────────

const ALL_CLASSES = [
  "6Д","6Е","6З","6И","6Л",
  "8А","8Б","8В","8Д","8Ч","8Ш","8Ю","8Я",
  "9А","9Б","9В","9Д","9Ч","9Ш","9Ю","9Я",
  "11Ч",
];

const DIFF_COLOR: Record<string, string> = {
  easy:   "text-emerald-600 bg-emerald-50 border-emerald-200",
  medium: "text-amber-600 bg-amber-50 border-amber-200",
  hard:   "text-rose-600 bg-rose-50 border-rose-200",
};
const DIFF_LABEL: Record<string, string> = {
  easy: "Лёгкое", medium: "Среднее", hard: "Сложное",
};

// ── types ─────────────────────────────────────────────────────────────────────

type LaunchState =
  | { phase: "idle" }
  | { phase: "picking"; lesson: Lesson }
  | { phase: "live"; lesson: Lesson; run: LessonRun };

// ── LessonCard ─────────────────────────────────────────────────────────────────

function LessonCard({
  lesson,
  onLaunch,
  onEdit,
}: {
  lesson: Lesson;
  onLaunch: (l: Lesson) => void;
  onEdit: (l: Lesson) => void;
}) {
  const sceneCount = lesson.scenes?.length ?? 0;
  const widgetCount = lesson.scenes?.reduce((s, sc) => s + (sc.widgets?.length ?? 0), 0) ?? 0;
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white rounded-2xl border border-surface-200 shadow-card p-4 flex flex-col gap-3 hover:border-brand-300 transition-colors"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-surface-900 text-sm leading-snug line-clamp-2">{lesson.title}</p>
          {lesson.topic && <p className="text-xs text-surface-600 mt-0.5 truncate">{lesson.topic}</p>}
        </div>
        {lesson.grade_band && (
          <span className="shrink-0 text-[11px] font-bold text-brand-600 bg-brand-50 rounded-lg px-2 py-0.5">
            {lesson.grade_band} кл.
          </span>
        )}
      </div>
      <div className="flex items-center gap-3 text-[11px] text-surface-600">
        <span>{sceneCount} сцен</span>
        <span>·</span>
        <span>{widgetCount} заданий</span>
      </div>
      <div className="flex gap-2 mt-auto">
        <button
          onClick={() => onLaunch(lesson)}
          className="flex-1 py-2 rounded-xl bg-brand-500 text-white text-xs font-semibold hover:bg-brand-600 transition-colors"
        >
          ▶ Запустить
        </button>
        <button
          onClick={() => onEdit(lesson)}
          className="px-3 py-2 rounded-xl border border-surface-200 text-surface-700 text-xs font-medium hover:border-brand-400 hover:text-brand-600 transition-colors"
        >
          Изменить
        </button>
      </div>
    </motion.div>
  );
}

function NewLessonCard({ onCreate }: { onCreate: () => void }) {
  return (
    <button
      onClick={onCreate}
      className="bg-white rounded-2xl border-2 border-dashed border-surface-200 p-4 flex flex-col items-center justify-center gap-2 min-h-[148px] hover:border-brand-300 hover:bg-brand-50/30 transition-colors text-surface-500 hover:text-brand-500"
    >
      <span className="text-2xl">+</span>
      <span className="text-xs font-medium">Новый урок</span>
    </button>
  );
}

// ── LaunchOverlay ─────────────────────────────────────────────────────────────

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
  const [className, setClassName] = useState("");
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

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
                {ALL_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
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
              <p className="text-[11px] text-brand-300 mt-3"><span className="font-mono bg-white/10 rounded px-1">localhost:5173/student</span></p>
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

// ── Template card ─────────────────────────────────────────────────────────────

function TemplateCard({
  template,
  active,
  onOpen,
}: {
  template: TaskTemplate;
  active: boolean;
  onOpen: () => void;
}) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={onOpen}
      className={`cursor-pointer rounded-2xl border p-4 transition-all ${
        active
          ? "border-brand-400 bg-brand-50/60 shadow-card-hover"
          : "border-surface-200 bg-white hover:border-brand-300 hover:shadow-card"
      }`}
    >
      <div className="flex items-start gap-2 mb-2">
        <span className="text-[11px] font-black text-brand-600 bg-brand-100 rounded-lg px-2 py-1 shrink-0 leading-none">
          №{template.oge_task_number}
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-surface-900 leading-snug">{template.title}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className={`text-[10px] border rounded px-1.5 py-0.5 ${DIFF_COLOR[template.difficulty] ?? ""}`}>
          {DIFF_LABEL[template.difficulty] ?? template.difficulty}
        </span>
        <span className="text-[10px] text-surface-500">{template.slots.filter(s => s.type !== "computed").length} слотов</span>
      </div>
      <button
        onClick={(e) => { e.stopPropagation(); onOpen(); }}
        className={`mt-3 w-full py-1.5 rounded-xl text-xs font-medium transition-colors ${
          active
            ? "bg-brand-500 text-white"
            : "bg-brand-50 text-brand-600 hover:bg-brand-100"
        }`}
      >
        {active ? "Открыто" : "Настроить"}
      </button>
    </motion.div>
  );
}

// ── main page ─────────────────────────────────────────────────────────────────

export default function TeacherLibrary() {
  const nav = useNavigate();
  const [tab, setTab] = useState<"lessons" | "tasks">("lessons");

  // Lessons
  const [lessons, setLessons]         = useState<Lesson[]>([]);
  const [lessonLoad, setLessonLoad]   = useState(false);
  const [creating, setCreating]       = useState(false);
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);

  // Templates
  const [templates, setTemplates]     = useState<TaskTemplate[]>([]);
  const [templateLoad, setTemplateLoad] = useState(false);
  const [activeTemplate, setActiveTemplate] = useState<TaskTemplate | null>(null);

  // Launch overlay
  const [launch, setLaunch]           = useState<LaunchState>({ phase: "idle" });

  // Fetch lessons
  useEffect(() => {
    setLessonLoad(true);
    lessonApi.list()
      .then((list) => { setLessons(list); })
      .catch(() => {})
      .finally(() => setLessonLoad(false));
  }, []);

  // Fetch templates when Tasks tab is opened
  useEffect(() => {
    if (tab !== "tasks") return;
    if (templates.length > 0) return; // already loaded
    setTemplateLoad(true);
    templateApi.list()
      .then(setTemplates)
      .catch(() => {})
      .finally(() => setTemplateLoad(false));
  }, [tab]);

  async function createEmptyLesson() {
    setCreating(true);
    try {
      const lesson = await lessonApi.create({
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

  function handleGenerated(result: GenerateResult) {
    // Could show a toast or refresh lesson count — for now just log
    console.log("[library] task generated:", result.task_id, "already_in_lesson:", result.already_in_lesson);
  }

  const actions = (
    <div className="flex items-center gap-2">
      {tab === "tasks" && selectedLesson && (
        <span className="text-xs text-surface-600 bg-surface-100 rounded-lg px-2.5 py-1.5 max-w-[160px] truncate">
          В урок: <span className="font-medium text-surface-900">{selectedLesson.title}</span>
        </span>
      )}
      <button
        onClick={createEmptyLesson}
        disabled={creating}
        className="text-sm font-medium px-3 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:border-brand-400 hover:text-brand-600 disabled:opacity-40 transition-colors"
      >
        {creating ? "Создаём…" : "+ Пустой урок"}
      </button>
    </div>
  );

  return (
    <TeacherLayout title="Библиотека" actions={actions}>
      {/* Tabs */}
      <div className="border-b border-surface-200 bg-white px-5 shrink-0">
        <div className="flex">
          {(["lessons", "tasks"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                tab === t
                  ? "border-brand-500 text-brand-600"
                  : "border-transparent text-surface-600 hover:text-surface-900"
              }`}
            >
              {t === "lessons" ? "📋 Уроки" : "🎯 Задания ОГЭ"}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 flex overflow-hidden">

        {/* ── LESSONS TAB ── */}
        {tab === "lessons" && (
          <div className="flex-1 overflow-auto p-5">
            {lessonLoad ? (
              <div className="flex justify-center py-16">
                <div className="w-7 h-7 border-2 border-brand-300 border-t-brand-500 rounded-full animate-spin" />
              </div>
            ) : (
              <>
                {lessons.length === 0 && (
                  <div className="text-center py-20">
                    <p className="text-4xl mb-3">📋</p>
                    <p className="font-semibold text-surface-900 text-lg mb-1">Уроков пока нет</p>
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
                    />
                  ))}
                  <NewLessonCard onCreate={createEmptyLesson} />
                </div>
              </>
            )}
          </div>
        )}

        {/* ── TASKS TAB ── */}
        {tab === "tasks" && (
          <div className="flex-1 flex overflow-hidden">
            {/* Left: template grid */}
            <div className="flex-1 overflow-auto p-5">

              {/* Lesson selector for "Add to lesson" */}
              <div className="mb-4">
                <label className="text-xs font-medium text-surface-700 mb-1.5 block">
                  Добавить задание в урок:
                </label>
                <select
                  value={selectedLesson?.id ?? ""}
                  onChange={(e) => {
                    const l = lessons.find(x => String(x.id) === e.target.value) ?? null;
                    setSelectedLesson(l);
                  }}
                  className="text-sm border border-surface-200 rounded-xl px-3 py-2 bg-white focus:outline-none focus:border-brand-400 text-surface-900 w-full max-w-xs"
                >
                  <option value="">— выбери урок —</option>
                  {lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                </select>
              </div>

              {templateLoad ? (
                <div className="flex justify-center py-12">
                  <div className="w-7 h-7 border-2 border-brand-300 border-t-brand-500 rounded-full animate-spin" />
                </div>
              ) : templates.length === 0 ? (
                <div className="text-center py-16">
                  <p className="text-4xl mb-3">🎯</p>
                  <p className="font-semibold text-surface-900 mb-1">Шаблоны не загружены</p>
                  <p className="text-sm text-surface-600">Запусти <code className="bg-surface-100 rounded px-1">python -m server.seed_templates</code></p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                  {templates.map((tpl) => (
                    <TemplateCard
                      key={tpl.id}
                      template={tpl}
                      active={activeTemplate?.id === tpl.id}
                      onOpen={() => setActiveTemplate(activeTemplate?.id === tpl.id ? null : tpl)}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Right: template editor panel */}
            <AnimatePresence>
              {activeTemplate && (
                <motion.aside
                  initial={{ x: "100%", opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={{ x: "100%", opacity: 0 }}
                  transition={{ type: "spring", stiffness: 320, damping: 34 }}
                  className="w-96 border-l border-surface-200 bg-white flex flex-col overflow-hidden shrink-0"
                >
                  <TemplateEditor
                    template={activeTemplate}
                    lessonId={selectedLesson?.id ?? null}
                    lessonTitle={selectedLesson?.title}
                    onAdded={handleGenerated}
                    onClose={() => setActiveTemplate(null)}
                  />
                </motion.aside>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Launch overlay */}
      <AnimatePresence>
        {launch.phase !== "idle" && (
          <LaunchOverlay
            state={launch}
            onCancel={() => setLaunch({ phase: "idle" })}
            onLaunched={handleLaunched}
          />
        )}
      </AnimatePresence>
    </TeacherLayout>
  );
}
