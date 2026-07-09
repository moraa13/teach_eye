import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { runApi, teacherApi, uploadApi } from "../api";
import type { ParticipantInspect, RosterStudent } from "../api";
import TeacherLayout from "../components/TeacherLayout";
import BankSidebar from "../components/BankSidebar";
import RichText from "../components/lesson/RichText";
import SpotlightView from "../components/SpotlightView";
import LiveBoardTeacher from "../components/board/LiveBoardTeacher";
import type { BankTask, LessonRun, Participant, Scene, Widget } from "../types";

const POLL_MS = 2500;

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function useTimer(startedAt: string | null | undefined, active: boolean) {
  const [elapsed, setElapsed] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!startedAt || !active) {
      setElapsed(0);
      return;
    }
    const startMs = new Date(startedAt).getTime();
    const tick = () => setElapsed(Date.now() - startMs);
    tick();
    intervalRef.current = setInterval(tick, 1000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [startedAt, active]);

  return elapsed;
}

function StarBar({ value, max = 50 }: { value: number; max?: number }) {
  return (
    <div className="w-full h-1.5 bg-surface-100 rounded-full overflow-hidden">
      <motion.div
        className="h-full bg-amber-400 rounded-full"
        animate={{ width: `${Math.min(100, (value / max) * 100)}%` }}
        transition={{ type: "spring", stiffness: 120 }}
      />
    </div>
  );
}

function ParticipantCard({ p, sceneCount, onClick, isSpotlight, onSpotlight }: {
  p: Participant;
  sceneCount: number;
  onClick: () => void;
  isSpotlight: boolean;
  onSpotlight: (e: React.MouseEvent) => void;
}) {
  const solved = Object.values(p.progress).reduce(
    (sum, scene) => sum + Object.keys(scene).length, 0,
  );
  const initials = p.student_name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onClick(); }}
      className={`bg-white rounded-2xl border-2 p-4 shadow-card cursor-pointer transition-all active:scale-[0.98] ${
        isSpotlight ? "border-amber-400 bg-amber-50" : "border-surface-200 hover:border-brand-400 hover:shadow-card-hover"
      }`}
    >
      <div className="flex items-start gap-3 mb-3">
        <div className="w-9 h-9 rounded-xl bg-brand-500/25 flex items-center justify-center text-brand-600 font-bold text-sm shrink-0">
          {initials || "?"}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-semibold text-surface-900 truncate">{p.student_name}</p>
            {p.is_guest && (
              <span className="text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-700 rounded px-1.5 py-0.5 shrink-0">
                Гость
              </span>
            )}
            {isSpotlight && (
              <span className="text-[10px] font-bold uppercase tracking-wide bg-amber-400 text-white rounded px-1.5 py-0.5 shrink-0">
                У доски
              </span>
            )}
          </div>
          <p className="text-xs text-surface-700">
            {p.class_name || "—"} · Сцена {p.current_scene_index + 1}/{sceneCount}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <button
            onClick={onSpotlight}
            className={`text-xs px-2 py-1 rounded-lg transition-colors ${
              isSpotlight
                ? "bg-amber-400 text-white hover:bg-amber-500"
                : "bg-surface-100 text-surface-600 hover:bg-amber-100 hover:text-amber-700"
            }`}
            title={isSpotlight ? "Убрать с доски" : "Вызвать к доске"}
          >
            {isSpotlight ? "" : "📣"}
          </button>
          <span className="text-sm font-bold text-amber-500">
            ⭐ {(p.stars_tenths / 10).toFixed(1)}
          </span>
          {(p.homework_bonus_tenths ?? 0) > 0 && (
            <span className="text-[10px] font-bold text-emerald-600 bg-emerald-100 rounded px-1.5 py-0.5">
              +{((p.homework_bonus_tenths ?? 0) / 10).toFixed(1)}🏠
            </span>
          )}
        </div>
      </div>
      <StarBar value={p.stars_tenths} />
      <p className="text-[11px] text-surface-700 mt-1.5">
        Задания выполнены: {solved}
      </p>
    </motion.div>
  );
}

function TransferGuestPanel({
  runId,
  participant,
  onDone,
}: {
  runId: number;
  participant: Participant;
  onDone: () => void;
}) {
  const [students, setStudents] = useState<RosterStudent[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    let alive = true;
    teacherApi.students(participant.class_name || undefined)
      .then((s) => { if (alive) setStudents(s); })
      .catch(() => {})
      .finally(() => { if (alive) setFetching(false); });
    return () => { alive = false; };
  }, [participant.class_name]);

  if (participant.claimed_by_student_id != null) {
    return (
      <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">
        Прогресс передан ученику
      </div>
    );
  }

  async function handleClaim() {
    if (selectedId == null) return;
    setLoading(true);
    setError("");
    try {
      await runApi.claimGuestProgress(runId, participant.session_id, selectedId);
      onDone();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("409")) {
        setError("Ученик уже участвовал в этом уроке");
      } else {
        setError(msg || "Ошибка передачи");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide">
        Передать прогресс ученику
      </p>
      {fetching ? (
        <p className="text-sm text-surface-500">Загрузка…</p>
      ) : (
        <>
          <select
            value={selectedId ?? ""}
            onChange={(e) => setSelectedId(e.target.value ? Number(e.target.value) : null)}
            className="w-full border border-surface-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-brand-400"
          >
            <option value="">Выберите ученика…</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.class_name})</option>
            ))}
          </select>
          {error && <p className="text-xs text-rose-600">{error}</p>}
          <button
            onClick={handleClaim}
            disabled={selectedId == null || loading}
            className="w-full py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
          >
            {loading ? "…" : "Назначить прогресс"}
          </button>
        </>
      )}
    </div>
  );
}

function InspectDrawer({ runId, sessionId, onClose }: { runId: number; sessionId: number; onClose: () => void }) {
  const [data, setData] = useState<ParticipantInspect | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(() => {
    runApi.inspect(runId, sessionId)
      .then((d) => setData(d))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [runId, sessionId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const widgets = data?.scene?.widgets ?? [];
  const sceneProgress = data?.scene ? (data.participant.progress[String(data.scene.id)] ?? {}) : {};
  const participant = data?.participant;

  return (
    <>
      <motion.div
        key="inspect-backdrop"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40"
      />
      <motion.div
        key="inspect-panel"
        initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 360, damping: 38 }}
        className="fixed top-0 right-0 bottom-0 w-full max-w-md bg-white z-50 shadow-2xl overflow-y-auto"
      >
        <div className="sticky top-0 bg-white border-b border-surface-200 px-5 py-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-bold text-surface-900">{participant?.student_name || "Ученик"}</p>
              {participant?.is_guest && (
                <span className="text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-700 rounded px-1.5 py-0.5">
                  Гость
                </span>
              )}
            </div>
            <p className="text-xs text-surface-700">
              {participant?.class_name || "—"} · ⭐ {((participant?.stars_tenths ?? 0) / 10).toFixed(1)}
            </p>
          </div>
          <button onClick={onClose} className="text-surface-500 hover:text-surface-900 text-xl leading-none px-2">×</button>
        </div>

        <div className="p-5 space-y-5">
          {loading ? (
            <p className="text-sm text-surface-700">Загрузка…</p>
          ) : (
            <>
              {participant?.is_guest && (
                <TransferGuestPanel
                  runId={runId}
                  participant={participant}
                  onDone={() => { fetchData(); }}
                />
              )}

              <div>
                <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide mb-2">
                  Сцена: {data?.scene?.title || "—"}
                </p>
                {widgets.length === 0 ? (
                  <p className="text-sm text-surface-700">В сцене нет заданий.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {widgets.map((w) => {
                      const st = sceneProgress[String(w.id)] as { completed?: boolean } | undefined;
                      const done = !!st?.completed;
                      return (
                        <li key={w.id} className="flex items-center gap-2 text-sm">
                          <span className={done ? "text-emerald-500" : "text-surface-300"}>{done ? "✓" : "○"}</span>
                          <span className={done ? "text-surface-900" : "text-surface-600"}>{w.title}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide mb-2">
                  Последний код ({data?.code_runs.length ?? 0})
                </p>
                {(data?.code_runs.length ?? 0) === 0 ? (
                  <p className="text-sm text-surface-700">Пока не запускал код.</p>
                ) : (
                  <div className="space-y-2">
                    {data!.code_runs.slice(0, 5).map((cr) => (
                      <div key={cr.id} className="rounded-xl border border-surface-200 p-3 text-xs">
                        <div className="flex items-center justify-between mb-1">
                          <span className={`font-semibold ${cr.status === "ok" ? "text-emerald-600" : "text-rose-600"}`}>
                            {cr.status}{cr.exit_code != null ? ` · exit ${cr.exit_code}` : ""}
                          </span>
                          <span className="text-surface-500">{cr.scene_title || ""}</span>
                        </div>
                        <pre className="bg-surface-50 rounded p-2 overflow-x-auto text-[11px] text-surface-800 whitespace-pre-wrap">{cr.source_code.slice(0, 400)}</pre>
                        {cr.friendly_error && <p className="text-rose-600 mt-1">{cr.friendly_error}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </motion.div>
    </>
  );
}

function EndedScreen({ run, onBack }: { run: LessonRun; onBack: () => void }) {
  const duration = run.started_at && run.ended_at
    ? formatDuration(new Date(run.ended_at).getTime() - new Date(run.started_at).getTime())
    : null;

  const sorted = [...run.participants].sort((a, b) => b.stars_tenths - a.stars_tenths);

  return (
    <div className="max-w-2xl mx-auto space-y-6 py-8">
      <div className="text-center space-y-2">
        <p className="text-5xl">🎉</p>
        <h2 className="text-2xl font-bold text-surface-900">Урок завершён</h2>
        {duration && (
          <p className="text-sm text-surface-700">Длительность: {duration}</p>
        )}
      </div>

      {sorted.length > 0 && (
        <div className="rounded-2xl border border-surface-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-surface-200">
            <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide">
              Финальный рейтинг
            </p>
          </div>
          <div className="divide-y divide-surface-100">
            {sorted.map((p, i) => (
              <div key={p.session_id} className="flex items-center gap-3 px-4 py-3">
                <span className="w-6 text-sm font-bold text-surface-500 text-center">{i + 1}</span>
                <div className="w-8 h-8 rounded-lg bg-brand-500/25 flex items-center justify-center text-brand-600 font-bold text-xs shrink-0">
                  {p.student_name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase() || "?"}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-medium text-surface-900 truncate">{p.student_name}</p>
                    {p.is_guest && (
                      <span className="text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-700 rounded px-1.5 py-0.5">
                        Гость
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-surface-700">{p.class_name || "—"}</p>
                </div>
                <span className="text-sm font-bold text-amber-500">
                  ⭐ {(p.stars_tenths / 10).toFixed(1)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="text-center">
        <button
          onClick={onBack}
          className="px-6 py-3 rounded-xl bg-brand-500 text-white font-semibold text-sm hover:bg-brand-600 transition-colors"
        >
          В библиотеку
        </button>
      </div>
    </div>
  );
}

export default function TeacherLive() {
  const { runId } = useParams<{ runId: string }>();
  const nav = useNavigate();
  const [run, setRun] = useState<LessonRun | null>(null);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [advancing, setAdvancing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [inspectSession, setInspectSession] = useState<number | null>(null);
  const [bankOpen, setBankOpen] = useState(false);
  const [injecting, setInjecting] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentOpen, setCommentOpen] = useState(false);
  const [codeVisible, setCodeVisible] = useState(true);
  const [focusedBlockIndex, setFocusedBlockIndex] = useState(0);
  const [homeworkOpen, setHomeworkOpen] = useState(false);
  const [quizBankOpen, setQuizBankOpen] = useState(false);
  const [quizTaskIds, setQuizTaskIds] = useState<number[]>([]);
  const [quizStarting, setQuizStarting] = useState(false);
  const [showTextInput, setShowTextInput] = useState(false);
  const [newTextBlock, setNewTextBlock] = useState("");
  const [newTextReveal, setNewTextReveal] = useState(false);
  const [newTextDelay, setNewTextDelay] = useState(2000);
  const [view, setView] = useState<"class" | "board">("class");
  const blocksContainerRef = useRef<HTMLDivElement | null>(null);

  const elapsed = useTimer(run?.started_at, run?.status === "active");

  const currentScene = scenes[run?.current_scene_index ?? 0];
  const textBlocks = currentScene?.text_blocks ?? [];

  useEffect(() => {
    setFocusedBlockIndex(0);
  }, [run?.current_scene_index]);

  useEffect(() => {
    if (!runId) return;
    fetchRun();
    const id = setInterval(fetchRun, POLL_MS);
    return () => clearInterval(id);
  }, [runId]);

  async function fetchRun() {
    if (!runId) return;
    try {
      const env = await runApi.get(Number(runId));
      setRun(env.run);
      setScenes(env.lesson?.scenes ?? []);
      // Sync focusedBlockIndex with server's visible_block_index
      const visibleBlockIndex = env.run.teacher_state?.visible_block_index ?? 0;
      setFocusedBlockIndex(visibleBlockIndex);
    } catch { /* ignore poll errors */ }
  }

  async function advance() {
    if (!runId) return;
    setAdvancing(true);
    try {
      await runApi.advance(Number(runId));
      await fetchRun();
    } finally {
      setAdvancing(false);
    }
  }

  async function goBack() {
    if (!runId || !run) return;
    const idx = Math.max(0, run.current_scene_index - 1);
    setAdvancing(true);
    try {
      await runApi.advance(Number(runId), idx);
      await fetchRun();
    } finally {
      setAdvancing(false);
    }
  }

  async function jumpToScene(idx: number) {
    if (!runId) return;
    setAdvancing(true);
    try {
      await runApi.advance(Number(runId), idx);
      await fetchRun();
    } finally {
      setAdvancing(false);
    }
  }

  async function stepForward() {
    if (!runId || textBlocks.length === 0) return;
    if (focusedBlockIndex < textBlocks.length - 1) {
      const nextIndex = focusedBlockIndex + 1;
      try {
        await runApi.blockAdvance(Number(runId), nextIndex);
        setFocusedBlockIndex(nextIndex);
        await fetchRun();
        const container = blocksContainerRef.current;
        if (container) {
          const blockEl = container.children[nextIndex] as HTMLElement | undefined;
          blockEl?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      } catch { /* ignore */ }
    }
  }

  async function handleEndLesson() {
    if (!runId) return;
    if (!confirm("Завершить урок? Ученики увидят экран окончания.")) return;
    try {
      await runApi.endRun(Number(runId));
      await fetchRun();
    } catch { /* ignore */ }
  }

  async function handleSendComment() {
    if (!runId) return;
    try {
      await runApi.setComment(Number(runId), commentText.trim() || null);
      await fetchRun();
      if (!commentText.trim()) setCommentOpen(false);
    } catch { /* ignore */ }
  }

  async function handleClearComment() {
    if (!runId) return;
    try {
      await runApi.setComment(Number(runId), null);
      setCommentText("");
      setCommentOpen(false);
      await fetchRun();
    } catch { /* ignore */ }
  }

  function copyCode() {
    const text = run?.access_code || String(runId);
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  async function handleAddTask(task: BankTask) {
    if (!runId) return;
    const sceneIndex = run?.current_scene_index ?? 0;
    setInjecting(true);
    try {
      await runApi.injectWidget(Number(runId), sceneIndex, task.id);
      await fetchRun();
      setBankOpen(false);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Ошибка";
      if (msg.includes("409") || msg.includes("already")) {
        alert("Задача уже добавлена в эту сцену");
      }
    } finally {
      setInjecting(false);
    }
  }

  async function handleStartQuiz() {
    if (!runId || quizTaskIds.length === 0) return;
    setQuizStarting(true);
    try {
      await runApi.quizStart(Number(runId), quizTaskIds);
      await fetchRun();
      setQuizBankOpen(false);
      setQuizTaskIds([]);
    } catch { /* ignore */ }
    finally { setQuizStarting(false); }
  }

  async function handleQuizSkip() {
    if (!runId) return;
    try {
      await runApi.quizControl(Number(runId), "skip");
      await fetchRun();
    } catch { /* ignore */ }
  }

  async function handleQuizStop() {
    if (!runId) return;
    try {
      await runApi.quizControl(Number(runId), "stop");
      await fetchRun();
    } catch { /* ignore */ }
  }

  function handleQuizAddTask(task: BankTask) {
    if (!quizTaskIds.includes(task.id)) {
      setQuizTaskIds([...quizTaskIds, task.id]);
    }
  }

  const participants = run?.participants ?? [];
  const sorted = [...participants].sort((a, b) => b.stars_tenths - a.stars_tenths);
  const isEnded = run?.status === "ended";
  const homeworkScenes = scenes.filter((s) => s.scene_type === "homework");
  const quizState = run?.quiz ?? null;
  const quizActive = quizState?.status === "active";
  const spotlightSessionId = run?.teacher_state?.spotlight_session_id ?? null;
  const spotlightParticipant = spotlightSessionId
    ? participants.find((p) => p.session_id === spotlightSessionId)
    : null;

  async function handleSpotlight(sessionId: number, e: React.MouseEvent) {
    e.stopPropagation();
    if (!runId) return;
    try {
      if (spotlightSessionId === sessionId) {
        await runApi.spotlight(Number(runId), null);
      } else {
        await runApi.spotlight(Number(runId), sessionId);
      }
      await fetchRun();
    } catch {
      /* ignore */
    }
  }

  return (
    <TeacherLayout
      title={undefined}
      actions={
        isEnded ? undefined : (
          <button
            onClick={handleEndLesson}
            className="text-sm font-semibold px-4 py-2 rounded-xl bg-rose-500 text-white hover:bg-rose-600 transition-colors"
          >
            Завершить урок
          </button>
        )
      }
    >
      <div className="max-w-5xl mx-auto p-5 space-y-5">

        {isEnded ? (
          <EndedScreen run={run!} onBack={() => nav("/teacher/library")} />
        ) : (
          <>
            {/* Control bar */}
            <div className="rounded-2xl bg-white border border-surface-200 shadow-card p-4 space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={goBack}
                  disabled={advancing || (run?.current_scene_index ?? 0) === 0}
                  className="text-sm font-semibold px-3 py-2 rounded-xl border border-surface-200 text-surface-700 hover:border-brand-400 hover:bg-brand-500/15 disabled:opacity-30 transition-colors"
                >
                  ← Назад
                </button>

                <div className="flex items-center gap-1 flex-wrap">
                  {scenes.map((sc, idx) => (
                    <button
                      key={sc.id}
                      onClick={() => jumpToScene(idx)}
                      disabled={advancing}
                      className={`w-8 h-8 rounded-lg text-xs font-bold transition-colors ${
                        idx === (run?.current_scene_index ?? 0)
                          ? "bg-brand-500 text-white"
                          : idx <= (run?.highest_unlocked_scene_index ?? 0)
                            ? "bg-brand-500/25 text-brand-600 hover:bg-brand-200"
                            : "bg-surface-100 text-surface-400 hover:bg-surface-200"
                      }`}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>

                <button
                  onClick={stepForward}
                  disabled={textBlocks.length === 0 || focusedBlockIndex >= textBlocks.length - 1}
                  className="text-sm font-semibold px-3 py-2 rounded-xl border border-surface-200 text-surface-700 hover:border-brand-400 hover:bg-brand-500/15 disabled:opacity-30 transition-colors"
                >
                  Вперёд ▸
                </button>

                <button
                  onClick={advance}
                  disabled={advancing}
                  className="text-sm font-semibold px-4 py-2 rounded-xl bg-brand-500 text-white hover:bg-brand-600 disabled:opacity-40 transition-colors"
                >
                  {advancing ? "…" : "Следующая сцена →"}
                </button>

                <div className="ml-auto flex items-center gap-3">
                  <span className="text-sm font-mono font-semibold text-surface-700 tabular-nums">
                    ⏱ {formatDuration(elapsed)}
                  </span>

                  <div className="relative">
                    <button
                      onClick={() => {
                        setCommentOpen(!commentOpen);
                        if (!commentOpen) setCommentText(run?.live_comment ?? "");
                      }}
                      className={`text-sm px-3 py-2 rounded-xl border transition-colors ${
                        run?.live_comment
                          ? "border-brand-400 bg-brand-500/15 text-brand-600"
                          : "border-surface-200 text-surface-700 hover:border-brand-400 hover:bg-brand-500/15"
                      }`}
                    >
                      💬
                    </button>
                  </div>

                  <button
                    onClick={() => setCodeVisible(!codeVisible)}
                    className="text-sm px-3 py-2 rounded-xl border border-surface-200 text-surface-700 hover:border-brand-400 hover:bg-brand-500/15 transition-colors"
                  >
                    {codeVisible ? "Скрыть код" : "Показать код"}
                  </button>
                </div>
              </div>

              <AnimatePresence>
                {commentOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="flex items-center gap-2 pt-2 border-t border-surface-100">
                      <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleSendComment()}
                        placeholder="Комментарий для учеников…"
                        className="flex-1 border border-surface-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-brand-400"
                      />
                      <button
                        onClick={handleSendComment}
                        className="text-sm font-semibold px-3 py-2 rounded-xl bg-brand-500 text-white hover:bg-brand-600 transition-colors"
                      >
                        Отправить
                      </button>
                      {run?.live_comment && (
                        <button
                          onClick={handleClearComment}
                          className="text-sm px-3 py-2 rounded-xl border border-surface-200 text-surface-500 hover:text-rose-500 transition-colors"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Run info bar */}
            <div className="flex items-center gap-3 text-sm text-surface-700">
              <span className="font-medium text-surface-900">
                {currentScene ? currentScene.title : "Урок"}
              </span>
              <span>·</span>
              <span>Сцена {(run?.current_scene_index ?? 0) + 1} / {scenes.length || "?"}</span>
              <span>·</span>
              <span>{participants.length} онлайн</span>
              <div className="ml-auto flex items-center gap-1">
                <button
                  onClick={() => setView("class")}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${
                    view === "class" ? "bg-brand-500 text-white" : "bg-surface-100 text-surface-600 hover:bg-surface-200"
                  }`}
                >
                  Класс
                </button>
                <button
                  onClick={() => setView("board")}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors relative ${
                    view === "board" ? "bg-brand-500 text-white" : "bg-surface-100 text-surface-600 hover:bg-surface-200"
                  }`}
                >
                  Доска
                  {run?.teacher_state?.board_active && (
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400" />
                  )}
                </button>
              </div>
            </div>

            {view === "board" && (
              <LiveBoardTeacher
                runId={Number(runId)}
                boardActive={run?.teacher_state?.board_active ?? false}
                boardPage={run?.teacher_state?.board_page ?? 0}
                boardPages={run?.teacher_state?.board_pages ?? 1}
                onStateChange={fetchRun}
              />
            )}

            {view === "class" && (
            <>
            {/* Code card */}
            {codeVisible && (
              <div className="rounded-2xl bg-brand-500 p-5 flex items-center justify-between text-white shadow-card-hover">
                <div>
                  <p className="text-xs font-medium text-brand-100 mb-1 uppercase tracking-wide">
                    Код для учеников
                  </p>
                  <p className="text-6xl font-black tracking-[0.18em] leading-none font-mono">
                    {run?.access_code || runId}
                  </p>
                  <p className="text-xs text-brand-200 mt-2.5">
                    Открыть: <span className="font-mono bg-white/10 rounded px-1">{window.location.origin}/student</span>
                  </p>
                </div>
                <div className="flex flex-col gap-2 items-end">
                  <button
                    onClick={copyCode}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium text-sm transition-all ${
                      copied
                        ? "bg-emerald-400 text-white"
                        : "bg-white/15 hover:bg-white/25 text-white"
                    }`}
                  >
                    <span>{copied ? "✓" : "📋"}</span>
                    {copied ? "Скопировано!" : "Копировать"}
                  </button>
                  <div className="text-right text-xs text-brand-200">
                    <p>ID: #{runId} · {run?.class_name || "—"}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Widgets in current scene */}
            {currentScene && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide">
                    Задания в этой сцене
                  </p>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => setShowTextInput(!showTextInput)}
                      className="text-xs font-medium px-2.5 py-1 rounded-lg border border-emerald-200 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-50 transition-colors"
                    >
                      + Текст
                    </button>
                    <label className="text-xs font-medium px-2.5 py-1 rounded-lg border border-blue-200 text-blue-700 hover:border-blue-400 hover:bg-blue-50 transition-colors cursor-pointer">
                      + Картинка
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file || !runId) return;
                          try {
                            const result = await uploadApi.image(file);
                            if (result.url) {
                              const sceneIndex = run?.current_scene_index ?? 0;
                              await runApi.injectImage(Number(runId), sceneIndex, result.url);
                              await fetchRun();
                            }
                          } catch { /* ignore */ }
                          e.target.value = "";
                        }}
                      />
                    </label>
                    <button
                      onClick={() => { setQuizBankOpen(false); setBankOpen(true); }}
                      disabled={injecting}
                      className="text-xs font-medium px-2.5 py-1 rounded-lg border border-surface-200 text-surface-700 hover:border-brand-400 hover:bg-brand-500/15 transition-colors disabled:opacity-40"
                    >
                      {injecting ? "…" : "+ Задача"}
                    </button>
                  </div>
                </div>

                {showTextInput && (
                  <div className="mb-3 p-3 rounded-xl border border-emerald-200 bg-emerald-50/50">
                    <textarea
                      value={newTextBlock}
                      onChange={(e) => setNewTextBlock(e.target.value)}
                      placeholder="Текст блока... Используй ==текст== для подсветки и ++текст++ для записи. Разделяй фразы через .."
                      rows={3}
                      className="w-full border border-surface-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-400 resize-none"
                    />
                    <div className="flex items-center gap-2 mt-2">
                      <label className="flex items-center gap-1 text-xs text-surface-700">
                        <input
                          type="checkbox"
                          checked={newTextReveal}
                          onChange={(e) => setNewTextReveal(e.target.checked)}
                          className="rounded"
                        />
                        Для записи (по фразам)
                      </label>
                      {newTextReveal && (
                        <input
                          type="number"
                          value={newTextDelay}
                          onChange={(e) => setNewTextDelay(Number(e.target.value) || 2000)}
                          className="w-16 border border-surface-200 rounded px-2 py-1 text-xs"
                          min={500}
                          step={500}
                        />
                      )}
                      <button
                        onClick={async () => {
                          if (!runId || !newTextBlock.trim()) return;
                          const sceneIndex = run?.current_scene_index ?? 0;
                          try {
                            await runApi.injectTextBlock(
                              Number(runId),
                              sceneIndex,
                              newTextBlock.trim(),
                              "paragraph",
                              newTextReveal,
                              newTextReveal ? newTextDelay : undefined,
                            );
                            setNewTextBlock("");
                            setNewTextReveal(false);
                            setShowTextInput(false);
                            await fetchRun();
                          } catch { /* ignore */ }
                        }}
                        className="px-3 py-1 rounded-lg bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-600 transition-colors"
                      >
                        Добавить
                      </button>
                      <button
                        onClick={() => { setShowTextInput(false); setNewTextBlock(""); }}
                        className="px-3 py-1 rounded-lg border border-surface-200 text-surface-600 text-xs hover:bg-surface-50 transition-colors"
                      >
                        Отмена
                      </button>
                    </div>
                  </div>
                )}
                {currentScene.widgets.length > 0 ? (
                  textBlocks.length > 0 ? (
                    <div ref={blocksContainerRef} className="space-y-3">
                      {textBlocks.map((block, blockIdx) => {
                        const blockWidgets = block.widget_ids
                          .map((id) => currentScene.widgets.find((w) => w.id === id))
                          .filter((w): w is Widget => w != null);
                        const isFocused = blockIdx === focusedBlockIndex;
                        return (
                          <div
                            key={block.id || `block-${blockIdx}`}
                            className={`rounded-xl p-3 transition-all ${
                              isFocused ? "bg-brand-500/15 border-2 border-brand-400" : "bg-surface-50 border border-surface-200"
                            }`}
                          >
                            {block.variant === "heading" ? (
                              <div className="text-sm font-bold text-surface-900 mb-2">
                                <RichText text={block.text} />
                              </div>
                            ) : (
                              <div className="text-sm text-surface-700 mb-2">
                                <RichText text={block.text} />
                              </div>
                            )}
                            {block.reveal && (
                              <span className="inline-block text-[10px] font-semibold text-emerald-600 bg-emerald-100 rounded px-1.5 py-0.5 mb-2">
                                Для записи · {((block.reveal_delay_ms ?? 2000) / 1000).toFixed(1)}с
                              </span>
                            )}
                            {block.images && block.images.length > 0 && (
                              <div className="flex gap-2 flex-wrap mb-2">
                                {block.images.map((url, i) => (
                                  <img key={i} src={url} alt="" className="max-h-24 rounded-lg border border-surface-200 object-contain" />
                                ))}
                              </div>
                            )}
                            {blockWidgets.length > 0 && (
                              <div className="flex gap-2 flex-wrap">
                                {blockWidgets.map((w) => (
                                  <span
                                    key={w.id}
                                    className="text-xs bg-white border border-surface-200 rounded-lg px-2.5 py-1 text-surface-700"
                                  >
                                    {w.config.oge_task_number ? `№${w.config.oge_task_number} · ` : ""}
                                    {w.title}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex gap-2 flex-wrap">
                      {currentScene.widgets.map((w) => (
                        <span
                          key={w.id}
                          className="text-xs bg-white border border-surface-200 rounded-lg px-2.5 py-1 text-surface-700"
                        >
                          {w.config.oge_task_number ? `№${w.config.oge_task_number} · ` : ""}
                          {w.title}
                        </span>
                      ))}
                    </div>
                  )
                ) : (
                  <p className="text-xs text-surface-500">Пока нет заданий. Добавьте из банка.</p>
                )}
              </div>
            )}

            {/* Participants */}
            {participants.length === 0 ? (
              <div className="text-center py-16">
                <p className="text-5xl mb-3">👋</p>
                <p className="text-surface-700 font-semibold text-lg">Ждём учеников…</p>
                <p className="text-sm text-surface-700 mt-1">
                  Ученики заходят на <span className="font-mono bg-surface-200 rounded px-1">{window.location.origin}/student</span> и вводят код{" "}
                  <strong className="font-mono">{run?.access_code || runId}</strong>
                </p>
              </div>
            ) : (
              <>
                <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide">
                  Рейтинг · {participants.length} учеников
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {sorted.map((p) => (
                    <ParticipantCard
                      key={p.session_id}
                      p={p}
                      sceneCount={scenes.length}
                      onClick={() => setInspectSession(p.session_id)}
                      isSpotlight={spotlightSessionId === p.session_id}
                      onSpotlight={(e) => handleSpotlight(p.session_id, e)}
                    />
                  ))}
                </div>
              </>
            )}

            {/* Spotlight projection */}
            {spotlightParticipant && (
              <SpotlightView participant={spotlightParticipant} scenes={scenes} />
            )}

            {/* Homework section */}
            {homeworkScenes.length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
                <button
                  onClick={() => setHomeworkOpen(!homeworkOpen)}
                  className="flex items-center gap-2 w-full text-left"
                >
                  <span className="text-lg">🏠</span>
                  <span className="text-sm font-semibold text-surface-900">
                    Домашнее задание
                  </span>
                  <span className="text-xs text-surface-700">
                    {homeworkScenes.length} сцен
                  </span>
                  <span className="ml-auto text-surface-500 text-sm">
                    {homeworkOpen ? "▲" : "▼"}
                  </span>
                </button>
                {homeworkOpen && (
                  <div className="mt-3 space-y-2">
                    {homeworkScenes.map((hs) => (
                      <div key={hs.id} className="rounded-xl bg-white border border-surface-200 p-3">
                        <p className="text-sm font-semibold text-surface-900">{hs.title}</p>
                        <p className="text-xs text-surface-700 mt-1">
                          {hs.widgets.length} заданий
                        </p>
                        {hs.widgets.length > 0 && (
                          <div className="flex gap-2 flex-wrap mt-2">
                            {hs.widgets.map((w) => (
                              <span
                                key={w.id}
                                className="text-xs bg-amber-100 border border-amber-200 rounded-lg px-2 py-1 text-amber-700"
                              >
                                {w.config.oge_task_number ? `№${w.config.oge_task_number} · ` : ""}
                                {w.title}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Quiz section */}
            <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-4">
              <div className="flex items-center gap-2 mb-3">
                <span className="text-lg">🎯</span>
                <span className="text-sm font-semibold text-surface-900">Квиз-эстафета</span>
                {quizActive && (
                  <span className="text-xs font-semibold text-purple-600 bg-purple-100 rounded px-2 py-0.5 ml-2">
                    Идёт · Вопрос {((quizState?.current_index ?? 0) + 1)}/{quizState?.questions?.length ?? 0}
                  </span>
                )}
              </div>

              {quizActive ? (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <button
                      onClick={handleQuizSkip}
                      className="px-3 py-1.5 rounded-lg border border-surface-200 text-sm text-surface-700 hover:bg-surface-50 transition-colors"
                    >
                      Пропустить →
                    </button>
                    <button
                      onClick={handleQuizStop}
                      className="px-3 py-1.5 rounded-lg bg-rose-500 text-white text-sm font-semibold hover:bg-rose-600 transition-colors"
                    >
                      Завершить квиз
                    </button>
                  </div>
                  {quizState?.scores && participants.length > 0 && (
                    <div className="rounded-xl bg-white border border-surface-200 p-3">
                      <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide mb-2">Рейтинг</p>
                      <div className="space-y-1">
                        {[...participants]
                          .sort((a, b) => (quizState.scores?.[String(b.session_id)] ?? 0) - (quizState.scores?.[String(a.session_id)] ?? 0))
                          .map((p) => (
                            <div key={p.session_id} className="flex items-center gap-2 text-sm">
                              <span className={`w-5 h-5 rounded flex items-center justify-center text-xs font-bold ${
                                p.session_id === quizState?.current_session_id ? "bg-purple-500 text-white" : "bg-surface-100 text-surface-600"
                              }`}>
                                {p.session_id === quizState?.current_session_id ? "▶" : ""}
                              </span>
                              <span className="flex-1 truncate text-surface-900">{p.student_name}</span>
                              <span className="font-bold text-purple-600">{quizState.scores?.[String(p.session_id)] ?? 0}</span>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <button
                    onClick={() => { setBankOpen(false); setQuizBankOpen(true); }}
                    className="px-4 py-2 rounded-xl bg-purple-500 text-white text-sm font-semibold hover:bg-purple-600 transition-colors"
                  >
                    {quizTaskIds.length > 0 ? `Выбрано ${quizTaskIds.length} · Запустить квиз` : "Выбрать задачи для квиза"}
                  </button>
                  {quizTaskIds.length > 0 && (
                    <button
                      onClick={handleStartQuiz}
                      disabled={quizStarting}
                      className="w-full px-4 py-2 rounded-xl bg-purple-600 text-white text-sm font-semibold hover:bg-purple-700 disabled:opacity-40 transition-colors"
                    >
                      {quizStarting ? "Запуск…" : "▶ Начать эстафету"}
                    </button>
                  )}
                  {quizState?.status === "ended" && (
                    <div className="rounded-xl bg-white border border-surface-200 p-3">
                      <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide mb-2">Итоги</p>
                      <div className="space-y-1">
                        {[...participants]
                          .sort((a, b) => (quizState.scores?.[String(b.session_id)] ?? 0) - (quizState.scores?.[String(a.session_id)] ?? 0))
                          .slice(0, 5)
                          .map((p, i) => (
                            <div key={p.session_id} className="flex items-center gap-2 text-sm">
                              <span className="w-5 text-xs font-bold text-surface-500">{i + 1}</span>
                              <span className="flex-1 truncate text-surface-900">{p.student_name}</span>
                              <span className="font-bold text-purple-600">{quizState.scores?.[String(p.session_id)] ?? 0}</span>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            </>
            )}
          </>
        )}
      </div>

      <AnimatePresence>
        {inspectSession != null && runId && (
          <InspectDrawer
            runId={Number(runId)}
            sessionId={inspectSession}
            onClose={() => setInspectSession(null)}
          />
        )}
      </AnimatePresence>

      {/* Full-viewport anchor so BankSidebar's absolute positioning lines up with the screen edge
          instead of collapsing into the zero-height wrapper at the bottom of the live page. */}
      <div className="fixed inset-0 pointer-events-none z-40">
        <AnimatePresence>
          {bankOpen && (
            <div className="absolute inset-0 pointer-events-auto">
              <BankSidebar
                open={bankOpen}
                onClose={() => setBankOpen(false)}
                onAddTask={(task) => { handleAddTask(task); setBankOpen(false); }}
              />
            </div>
          )}
          {quizBankOpen && (
            <div className="absolute inset-0 pointer-events-auto">
              <BankSidebar
                open={quizBankOpen}
                onClose={() => setQuizBankOpen(false)}
                onAddTask={(task) => { handleQuizAddTask(task); }}
              />
            </div>
          )}
        </AnimatePresence>
      </div>
    </TeacherLayout>
  );
}
