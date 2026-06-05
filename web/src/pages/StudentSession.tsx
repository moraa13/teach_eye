import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { runApi } from "../api";
import { useSessionStore } from "../stores/session";
import WidgetHost from "../widgets/WidgetHost";
import type { LessonRun, Scene, Widget } from "../types";

const POLL_MS = 2500;

export default function StudentSession() {
  const nav = useNavigate();
  const { student } = useSessionStore();

  const [run, setRun] = useState<LessonRun | null>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [activeWidget, setActiveWidget] = useState<Widget | null>(null);
  const [quizOpen, setQuizOpen] = useState(false);
  const [solvedIds, setSolvedIds] = useState<Set<number>>(new Set());
  const [stars, setStars] = useState(0);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!student) { nav("/student/cabinet"); return; }
    fetchState();
    pollRef.current = setInterval(fetchState, POLL_MS);
    return () => clearInterval(pollRef.current!);
  }, []);

  async function fetchState() {
    if (!student) return;
    try {
      const env = await runApi.get(student.runId);
      setRun(env.run);
      // The run carries the shared classroom scene index; resolve it against the lesson content.
      setScene(env.lesson.scenes[env.run.current_scene_index] ?? null);

      const partData = await runApi.participant(student.runId, student.sessionId);
      setStars(partData.stars_tenths);
    } catch {/* ignore polling errors */}
  }

  function openWidget(widget: Widget) {
    setActiveWidget(widget);
    setQuizOpen(true);
  }

  function handleCorrect() {
    if (activeWidget) {
      setSolvedIds((s) => new Set([...s, activeWidget.id]));
      setStars((s) => s + 2);
    }
    setTimeout(() => setQuizOpen(false), 400);
  }

  if (!student) return null;

  const currentSceneIdx = run?.current_scene_index ?? 0;
  const widgets = scene?.widgets ?? [];
  const solvedCount = widgets.filter((w) => solvedIds.has(w.id)).length;

  return (
    <div className="min-h-screen bg-surface-50 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-surface-200 px-4 py-3 flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-surface-900">{student.studentName}</p>
          <p className="text-xs text-surface-700">Сцена {currentSceneIdx + 1}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-amber-500">⭐ {(stars / 10).toFixed(1)}</span>
        </div>
      </header>

      {/* Progress bar */}
      {widgets.length > 0 && (
        <div className="h-1 bg-surface-200">
          <motion.div
            className="h-full bg-brand-500"
            animate={{ width: `${(solvedCount / widgets.length) * 100}%` }}
            transition={{ type: "spring", stiffness: 120 }}
          />
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col items-center justify-center p-6">
        {widgets.length === 0 ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-center space-y-2"
          >
            <p className="text-4xl">⏳</p>
            <p className="text-surface-700 font-medium">Ждём учителя…</p>
            <p className="text-sm text-surface-700">Урок скоро начнётся</p>
          </motion.div>
        ) : (
          <div className="w-full max-w-lg space-y-3">
            <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide mb-4">
              Задания — {solvedCount}/{widgets.length} выполнено
            </p>
            {widgets.map((w) => {
              const solved = solvedIds.has(w.id);
              return (
                <motion.button
                  key={w.id}
                  layout
                  onClick={() => !solved && openWidget(w)}
                  className={`w-full text-left rounded-2xl border-2 p-4 transition-all ${
                    solved
                      ? "border-emerald-300 bg-emerald-50 cursor-default"
                      : "border-surface-200 bg-white hover:border-brand-400 hover:shadow-card-hover cursor-pointer active:scale-[0.98]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 ${
                      solved ? "bg-emerald-400 text-white" : "bg-brand-50 text-brand-600"
                    }`}>
                      {solved ? "✓" : (w.config.oge_task_number as number | null) ? `№${w.config.oge_task_number}` : "?"}
                    </span>
                    <div className="min-w-0">
                      <p className={`text-sm font-medium truncate ${solved ? "text-emerald-700" : "text-surface-900"}`}>
                        {w.title}
                      </p>
                      <p className="text-xs text-surface-700 truncate">
                        {String(w.config.answer_format ?? "")}
                      </p>
                    </div>
                    {!solved && (
                      <span className="ml-auto text-brand-400 shrink-0">→</span>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>

      {/* Quiz overlay — Stepik style */}
      <AnimatePresence>
        {quizOpen && activeWidget && (
          <>
            {/* Backdrop */}
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setQuizOpen(false)}
              className="fixed inset-0 bg-black/20 backdrop-blur-sm z-30"
            />

            {/* Card sliding from bottom */}
            <motion.div
              key="quiz-card"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
              className="fixed bottom-0 left-0 right-0 z-40 bg-white rounded-t-3xl shadow-quiz px-6 pt-5 pb-8"
              style={{ maxHeight: "85vh", overflowY: "auto" }}
            >
              {/* Drag handle */}
              <div className="w-10 h-1 bg-surface-200 rounded-full mx-auto mb-5" />

              <WidgetHost
                widget={activeWidget}
                mode="play"
                onCorrect={handleCorrect}
                lessonRunId={run?.id}
                sceneId={scene?.id}
              />
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
