import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { runApi } from "../api";
import { useSessionStore } from "../stores/session";
import WidgetHost from "../widgets/WidgetHost";
import RichText, { RevealText } from "../components/lesson/RichText";
import SpotlightView from "../components/SpotlightView";
import type { LessonRun, Scene, Widget } from "../types";

const POLL_MS = 2500;

function collectSolvedIds(progress: Record<string, Record<string, unknown>> | undefined): Set<number> {
  const ids = new Set<number>();
  for (const sceneProgress of Object.values(progress ?? {})) {
    for (const [widgetId, state] of Object.entries(sceneProgress ?? {})) {
      if (state && typeof state === "object" && (state as { completed?: unknown }).completed) {
        ids.add(Number(widgetId));
      }
    }
  }
  return ids;
}

type WidgetStatus = "solved" | "active" | "skipped" | "locked";

export default function StudentSession() {
  const nav = useNavigate();
  const { student, auth, clearStudent } = useSessionStore();

  const [run, setRun] = useState<LessonRun | null>(null);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [scene, setScene] = useState<Scene | null>(null);
  const [mySceneIdx, setMySceneIdx] = useState(0);
  const [highestUnlocked, setHighestUnlocked] = useState(0);
  const [solvedIds, setSolvedIds] = useState<Set<number>>(new Set());
  const [stars, setStars] = useState(0);
  const [revealedCount, setRevealedCount] = useState(1);
  const [activeWidgetId, setActiveWidgetId] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const [feedbackState, setFeedbackState] = useState<"idle" | "correct" | "wrong">("idle");
  const [navigating, setNavigating] = useState(false);
  const [syllabusOpen, setSyllabusOpen] = useState(false);
  const [guestSummary, setGuestSummary] = useState(false);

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
      setScenes(env.lesson?.scenes ?? []);
      setHighestUnlocked(env.run.highest_unlocked_scene_index);

      const partData = await runApi.participant(student.runId, student.sessionId);
      setMySceneIdx(partData.current_scene_index);
      setStars(partData.stars_tenths);

      const newSolved = collectSolvedIds(partData.progress);
      setSolvedIds((prev) => {
        if (prev.size === newSolved.size && [...prev].every((id) => newSolved.has(id))) {
          return prev;
        }
        return new Set([...prev, ...newSolved]);
      });
    } catch {/* ignore polling errors */ }
  }

  const widgets = scene?.widgets ?? [];
  const textBlocks = scene?.text_blocks ?? [];

  const orderedWidgets = useMemo(() => {
    if (textBlocks.length > 0) {
      const result: Widget[] = [];
      for (const block of textBlocks) {
        for (const wid of block.widget_ids) {
          const w = widgets.find((w) => w.id === wid);
          if (w) result.push(w);
        }
      }
      const inBlocks = new Set(textBlocks.flatMap((b) => b.widget_ids));
      for (const w of widgets) {
        if (!inBlocks.has(w.id)) result.push(w);
      }
      return result;
    }
    return widgets;
  }, [widgets, textBlocks]);

  useEffect(() => {
    setScene(scenes[mySceneIdx] ?? null);
  }, [scenes, mySceneIdx]);

  useEffect(() => {
    setRevealedCount(1);
    const firstId = orderedWidgets[0]?.id ?? null;
    setActiveWidgetId(firstId);
    setStreak(0);
    setFeedbackState("idle");
  }, [mySceneIdx]);

  useEffect(() => {
    if (feedbackState !== "idle") return;
    const firstUnsolved = orderedWidgets.findIndex((w) => !solvedIds.has(w.id));
    if (firstUnsolved >= 0) {
      setRevealedCount((prev) => Math.max(prev, firstUnsolved + 1));
      if (activeWidgetId == null || solvedIds.has(activeWidgetId)) {
        setActiveWidgetId(orderedWidgets[firstUnsolved].id);
      }
    }
  }, [orderedWidgets, solvedIds, feedbackState]);

  const isEnded = run?.status === "ended";
  const liveComment = run?.live_comment;
  const spotlightSessionId = run?.teacher_state?.spotlight_session_id ?? null;
  const spotlightParticipant = spotlightSessionId
    ? run?.participants.find((p) => p.session_id === spotlightSessionId)
    : null;
  const homeworkScenes = scenes.filter((s) => s.scene_type === "homework");
  const isHomeworkMode = homeworkScenes.length > 0 && homeworkScenes.some((s) => s.id === scene?.id);
  const quizState = run?.quiz ?? null;
  const quizActive = quizState?.status === "active";

  async function navigateToScene(idx: number) {
    if (!student) return;
    setNavigating(true);
    try {
      await runApi.navigate(student.runId, student.sessionId, idx);
      await fetchState();
    } catch { /* ignore */ }
    finally { setNavigating(false); }
  }

  function handleNextScene() {
    const unsolvedInScene = orderedWidgets.filter((w) => !solvedIds.has(w.id)).length;
    if (unsolvedInScene > 0) {
      if (!confirm(`Перейти к следующей сцене? Осталось заданий: ${unsolvedInScene}`)) return;
    }
    navigateToScene(mySceneIdx + 1);
  }

  async function handleCorrect(widgetId: number) {
    setSolvedIds((prev) => new Set([...prev, widgetId]));
    setStreak((s) => s + 1);
    setFeedbackState("correct");

    if (student && scene) {
      try {
        await runApi.commitWidgetState(student.runId, student.sessionId, widgetId, scene.id, { completed: true });
      } catch { /* ignore — optimisic state stays */ }
      await fetchState();
    }

    setTimeout(() => {
      setFeedbackState("idle");
      const idx = orderedWidgets.findIndex((w) => w.id === widgetId);
      const nextUnsolved = orderedWidgets.findIndex((w, i) => i > idx && !solvedIds.has(w.id));
      if (nextUnsolved >= 0) {
        const nextId = orderedWidgets[nextUnsolved].id;
        setActiveWidgetId(nextId);
        setRevealedCount((prev) => Math.max(prev, nextUnsolved + 1));
      } else {
        setActiveWidgetId(null);
      }
    }, 500);
  }

  function handleWrong() {
    setStreak(0);
    setFeedbackState("wrong");
    setTimeout(() => setFeedbackState("idle"), 600);
  }

  function handleSkip() {
    const activeIdx = orderedWidgets.findIndex((w) => w.id === activeWidgetId);
    const nextUnsolved = orderedWidgets.findIndex((w, i) => i > activeIdx && !solvedIds.has(w.id));
    if (nextUnsolved >= 0) {
      setActiveWidgetId(orderedWidgets[nextUnsolved].id);
      setRevealedCount((prev) => Math.max(prev, nextUnsolved + 1));
    }
    setStreak(0);
  }

  function handleWidgetClick(w: Widget) {
    if (solvedIds.has(w.id)) return;
    const idx = orderedWidgets.findIndex((ow) => ow.id === w.id);
    if (idx >= revealedCount) return;
    setActiveWidgetId(w.id);
  }

  if (!student) return null;

  const solvedCount = orderedWidgets.filter((w) => solvedIds.has(w.id)).length;
  const totalWidgets = orderedWidgets.length;
  const canGoBack = mySceneIdx > 0;
  const canGoNext = isHomeworkMode ? mySceneIdx < scenes.length - 1 : mySceneIdx < highestUnlocked;

  function getWidgetStatus(w: Widget, idx: number): WidgetStatus {
    if (solvedIds.has(w.id)) return "solved";
    if (w.id === activeWidgetId) return "active";
    if (idx < revealedCount) return "skipped";
    return "locked";
  }

  const activeWidget = orderedWidgets.find((w) => w.id === activeWidgetId) ?? null;
  const activeIdx = activeWidget ? orderedWidgets.findIndex((w) => w.id === activeWidget.id) : -1;

  return (
    <div className="h-screen bg-surface-50 flex flex-col overflow-hidden">
      <header className="bg-white border-b border-surface-200 px-4 py-3 flex items-center justify-between shrink-0">
        <div>
          <p className="text-sm font-semibold text-surface-900">{student.studentName}</p>
          <p className="text-xs text-surface-700">Сцена {mySceneIdx + 1}</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSyllabusOpen(!syllabusOpen)}
            className={`text-sm px-3 py-1.5 rounded-lg border transition-colors ${
              syllabusOpen
                ? "border-brand-400 bg-brand-50 text-brand-600"
                : "border-surface-200 text-surface-700 hover:border-brand-400"
            }`}
          >
            📋 {scenes.length} сцен
          </button>
          {streak >= 2 && (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="text-sm font-bold text-orange-500"
            >
              x{streak}
            </motion.span>
          )}
          <span className="text-sm font-bold text-amber-500">⭐ {(stars / 10).toFixed(1)}</span>
          <button
            onClick={() => {
              if (auth) {
                clearStudent();
                nav("/student/cabinet", { state: { fromFinishedSession: true } });
              } else {
                setGuestSummary(true);
              }
            }}
            className="text-sm px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors"
          >
            Завершить
          </button>
        </div>
      </header>

      <AnimatePresence>
        {syllabusOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSyllabusOpen(false)}
              className="fixed inset-0 bg-black/20 z-30"
            />
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 38 }}
              className="fixed top-14 right-0 bottom-0 w-72 bg-white border-l border-surface-200 shadow-xl z-40 overflow-y-auto"
            >
              <div className="p-4">
                <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide mb-3">
                  Содержание урока
                </p>
                <div className="space-y-2">
                  {scenes.map((sc, idx) => {
                    const scWidgets = sc.widgets ?? [];
                    const scSolved = scWidgets.filter((w) => solvedIds.has(w.id)).length;
                    const scTotal = scWidgets.length;
                    const progress = scTotal > 0 ? scSolved / scTotal : 0;
                    const isCurrent = idx === mySceneIdx;
                    const isCompleted = progress >= 1;
                    const isAvailable = isHomeworkMode || idx <= highestUnlocked;
                    const isLocked = !isAvailable && !isCurrent;

                    return (
                      <button
                        key={sc.id}
                        onClick={() => {
                          if (isAvailable || isCurrent) {
                            navigateToScene(idx);
                            setSyllabusOpen(false);
                          }
                        }}
                        disabled={isLocked}
                        className={`w-full text-left rounded-xl border-2 p-3 transition-all ${
                          isCurrent
                            ? "border-brand-400 bg-brand-50"
                            : isCompleted
                              ? "border-emerald-300 bg-emerald-50"
                              : isLocked
                                ? "border-surface-200 bg-surface-50 opacity-40 cursor-not-allowed"
                                : "border-surface-200 bg-white hover:border-brand-300"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                            isCurrent ? "bg-brand-500 text-white" : isCompleted ? "bg-emerald-400 text-white" : isLocked ? "bg-surface-200 text-surface-500" : "bg-brand-50 text-brand-600"
                          }`}>
                            {isCompleted ? "✓" : isLocked ? "🔒" : idx + 1}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className={`text-xs font-medium truncate ${isCurrent ? "text-brand-700" : isLocked ? "text-surface-500" : "text-surface-900"}`}>
                              {sc.title}
                            </p>
                            {scTotal > 0 && (
                              <p className="text-[10px] text-surface-500">
                                {scSolved}/{scTotal} заданий
                              </p>
                            )}
                          </div>
                        </div>
                        {scTotal > 0 && (
                          <div className="mt-2 h-1 bg-surface-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${isCompleted ? "bg-emerald-400" : "bg-brand-400"}`}
                              style={{ width: `${progress * 100}%` }}
                            />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {liveComment && !isEnded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden shrink-0"
          >
            <div className="bg-brand-50 border-b border-brand-200 px-4 py-2.5 flex items-center gap-2">
              <span className="text-sm"></span>
              <p className="text-sm text-brand-700 font-medium flex-1">{liveComment}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {spotlightParticipant && !isEnded && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={() => {}}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="max-w-2xl w-full max-h-[80vh] overflow-y-auto"
            >
              <SpotlightView participant={spotlightParticipant} scenes={scenes} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {quizActive && !isEnded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden shrink-0"
          >
            <div className="bg-purple-50 border-b border-purple-200 px-4 py-2.5 flex items-center gap-2">
              <span className="text-sm">🎯</span>
              <p className="text-sm text-purple-700 font-medium flex-1">
                Квиз-эстафета · Вопрос {(quizState?.current_index ?? 0) + 1}/{quizState?.questions?.length ?? 0}
              </p>
              <span className="text-xs font-semibold text-purple-600 bg-purple-100 rounded px-2 py-0.5">
                Твой счёт: {quizState?.scores?.[String(student?.sessionId)] ?? 0}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {guestSummary ? (
        <div className="flex-1 flex items-center justify-center">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center space-y-4 max-w-sm"
          >
            <p className="text-6xl">🎉</p>
            <h2 className="text-2xl font-bold text-surface-900">Сессия завершена!</h2>
            <p className="text-lg font-semibold text-amber-500">
              ⭐ {(stars / 10).toFixed(1)} звёзд
            </p>
            <p className="text-sm text-surface-700">Решено заданий: {solvedCount} из {totalWidgets}</p>
            <div className="space-y-2 pt-2">
              <button
                onClick={() => nav("/student/login")}
                className="w-full px-4 py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors"
              >
                Войти по PIN, чтобы сохранить
              </button>
              <button
                onClick={() => nav("/")}
                className="w-full px-4 py-2.5 rounded-xl border border-surface-200 text-surface-700 text-sm font-semibold hover:bg-surface-50 transition-colors"
              >
                На главную
              </button>
            </div>
          </motion.div>
        </div>
      ) : isEnded ? (
        <div className="flex-1 flex items-center justify-center">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center space-y-3"
          >
            <p className="text-6xl">🎉</p>
            <h2 className="text-2xl font-bold text-surface-900">Урок завершён!</h2>
            <p className="text-lg font-semibold text-amber-500">
              ⭐ {(stars / 10).toFixed(1)} звёзд
            </p>
            <p className="text-sm text-surface-700">Молодец!</p>
          </motion.div>
        </div>
      ) : totalWidgets === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-center space-y-2"
          >
            <p className="text-4xl"></p>
            <p className="text-surface-700 font-medium">Ждём учителя…</p>
            <p className="text-sm text-surface-700">Урок скоро начнётся</p>
          </motion.div>
        </div>
      ) : (
        <div className="flex-1 flex overflow-hidden">
          {/* Left: Active widget (70%) */}
          <div className="w-[70%] flex flex-col border-r border-surface-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-surface-100 bg-white shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-surface-700">
                  Задание {solvedCount + 1} из {totalWidgets}
                </span>
                <span className="text-xs text-surface-500">
                  {solvedCount} решено
                </span>
              </div>
              <div className="flex gap-1 mt-2">
                {orderedWidgets.map((w, i) => (
                  <div
                    key={w.id}
                    className={`flex-1 h-1 rounded-full transition-colors ${
                      solvedIds.has(w.id)
                        ? "bg-emerald-400"
                        : w.id === activeWidgetId
                          ? "bg-brand-500"
                          : i < revealedCount
                            ? "bg-surface-300"
                            : "bg-surface-200"
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {textBlocks.length > 0 && (
                <div className="mb-4 space-y-3">
                  {textBlocks.map((block, i) => (
                    <div key={block.id || `block-${i}`} className="rounded-xl bg-surface-50 border border-surface-200 p-4">
                      {block.reveal ? (
                        <RevealText
                          text={block.text}
                          delayMs={block.reveal_delay_ms ?? 2000}
                          className={block.variant === "heading" ? "text-base font-bold text-surface-900" : ""}
                        />
                      ) : (
                        <RichText
                          text={block.text}
                          className={block.variant === "heading" ? "text-base font-bold text-surface-900" : ""}
                        />
                      )}
                      {block.images && block.images.length > 0 && (
                        <div className="mt-2 flex gap-2 flex-wrap">
                          {block.images.map((url, i) => (
                            <img key={i} src={url} alt="" className="max-h-32 rounded-lg border border-surface-200 object-contain" />
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <AnimatePresence mode="wait">
                {activeWidget ? (
                  <motion.div
                    key={activeWidget.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -20 }}
                    transition={{ duration: 0.3 }}
                    className={`rounded-2xl border-2 p-6 ${
                      feedbackState === "correct"
                        ? "border-emerald-400 bg-emerald-50"
                        : feedbackState === "wrong"
                          ? "border-rose-400 bg-rose-50"
                          : "border-brand-200 bg-white"
                    }`}
                  >
                    <div className="flex items-center gap-3 mb-4">
                      <span className="w-10 h-10 rounded-xl bg-brand-500 text-white flex items-center justify-center text-sm font-bold">
                        {(activeWidget.config.oge_task_number as number | null) ? `№${activeWidget.config.oge_task_number}` : (activeIdx + 1)}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-base font-semibold text-surface-900 truncate">
                          {activeWidget.title}
                        </p>
                        <p className="text-xs text-surface-700">
                          {String(activeWidget.config.answer_format ?? "")}
                        </p>
                      </div>
                    </div>

                    <WidgetHost
                      widget={activeWidget}
                      mode="play"
                      onCorrect={() => handleCorrect(activeWidget.id)}
                      onWrong={handleWrong}
                      lessonRunId={run?.id}
                      sceneId={scene?.id}
                    />

                    <div className="mt-4 flex justify-end">
                      <button
                        onClick={handleSkip}
                        className="text-sm text-surface-500 hover:text-surface-700 underline"
                      >
                        Пропустить →
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="text-center py-12"
                  >
                    <p className="text-4xl mb-3">🎉</p>
                    <p className="text-lg font-semibold text-emerald-600">Сцена пройдена!</p>
                    <p className="text-sm text-surface-700 mt-2">Перейди к следующей сцене</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Right: Widget list (30%) */}
          <div className="w-[30%] flex flex-col bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-surface-100 shrink-0">
              <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide">
                Задания сцены
              </p>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {orderedWidgets.map((w, idx) => {
                const status = getWidgetStatus(w, idx);
                const isSolved = status === "solved";
                const isActive = status === "active";
                const isLocked = status === "locked";

                return (
                  <button
                    key={w.id}
                    onClick={() => !isSolved && !isLocked && handleWidgetClick(w)}
                    disabled={isSolved || isLocked}
                    className={`w-full text-left rounded-xl border-2 p-3 transition-all ${
                      isSolved
                        ? "border-emerald-300 bg-emerald-50"
                        : isActive
                          ? "border-brand-400 bg-brand-50 shadow-md"
                          : isLocked
                            ? "border-surface-200 bg-surface-50 opacity-40 cursor-not-allowed"
                            : "border-surface-200 bg-white hover:border-brand-300 cursor-pointer"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                        isSolved ? "bg-emerald-400 text-white" : isActive ? "bg-brand-500 text-white" : isLocked ? "bg-surface-200 text-surface-500" : "bg-brand-50 text-brand-600"
                      }`}>
                        {isSolved ? "✓" : isLocked ? "🔒" : (w.config.oge_task_number as number | null) ? `№${w.config.oge_task_number}` : (idx + 1)}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className={`text-xs font-medium truncate ${isSolved ? "text-emerald-700" : isLocked ? "text-surface-500" : "text-surface-900"}`}>
                          {w.title}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {!isEnded && totalWidgets > 0 && (
        <div className="bg-white border-t border-surface-200 px-4 py-3 flex items-center justify-between gap-3 shrink-0">
          <button
            onClick={() => navigateToScene(mySceneIdx - 1)}
            disabled={!canGoBack || navigating}
            className="px-4 py-2 rounded-xl border border-surface-200 text-sm font-semibold text-surface-700 hover:border-brand-400 hover:bg-brand-50 disabled:opacity-30 transition-colors"
          >
            ← Назад
          </button>
          {isHomeworkMode && (
            <span className="text-xs font-semibold text-amber-600 bg-amber-100 rounded-lg px-2 py-1">
              🏠 Домашнее задание
            </span>
          )}
          <button
            onClick={handleNextScene}
            disabled={!canGoNext || navigating}
            className="px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-30 transition-colors"
          >
            {canGoNext ? "Следующая сцена →" : isHomeworkMode ? "Последняя сцена" : "Ждём учителя…"}
          </button>
        </div>
      )}
    </div>
  );
}
