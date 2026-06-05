import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { runApi } from "../api";
import TeacherLayout from "../components/TeacherLayout";
import type { LessonRun, Participant, Scene } from "../types";

const POLL_MS = 2500;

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

function ParticipantCard({ p, sceneCount }: { p: Participant; sceneCount: number }) {
  const solved = Object.values(p.progress).reduce(
    (sum, scene) => sum + Object.keys(scene).length, 0,
  );
  const initials = p.student_name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white rounded-2xl border border-surface-200 p-4 shadow-card"
    >
      <div className="flex items-start gap-3 mb-3">
        <div className="w-9 h-9 rounded-xl bg-brand-100 flex items-center justify-center text-brand-600 font-bold text-sm shrink-0">
          {initials || "?"}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-surface-900 truncate">{p.student_name}</p>
          <p className="text-xs text-surface-700">
            {p.class_name || "—"} · Сцена {p.current_scene_index + 1}/{sceneCount}
          </p>
        </div>
        <span className="text-sm font-bold text-amber-500 shrink-0">
          ⭐ {(p.stars_tenths / 10).toFixed(1)}
        </span>
      </div>
      <StarBar value={p.stars_tenths} />
      <p className="text-[11px] text-surface-700 mt-1.5">
        Задания выполнены: {solved}
      </p>
    </motion.div>
  );
}

export default function TeacherLive() {
  const { runId } = useParams<{ runId: string }>();
  const [run, setRun] = useState<LessonRun | null>(null);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [advancing, setAdvancing] = useState(false);
  const [copied, setCopied] = useState(false);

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

  function copyCode() {
    const text = run?.access_code || String(runId);
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  const participants = run?.participants ?? [];
  const sorted = [...participants].sort((a, b) => b.stars_tenths - a.stars_tenths);
  const currentScene = scenes[run?.current_scene_index ?? 0];

  return (
    <TeacherLayout
      title={undefined}
      actions={
        <button
          onClick={advance}
          disabled={advancing}
          className="text-sm font-semibold px-4 py-2 rounded-xl bg-brand-500 text-white hover:bg-brand-600 disabled:opacity-40 transition-colors"
        >
          {advancing ? "…" : "Следующая сцена →"}
        </button>
      }
    >
      <div className="max-w-5xl mx-auto p-5 space-y-5">

        {/* Run info bar */}
        <div className="flex items-center gap-3 text-sm text-surface-700">
          <span className="font-medium text-surface-900">
            {currentScene ? currentScene.title : "Урок"}
          </span>
          <span>·</span>
          <span>Сцена {(run?.current_scene_index ?? 0) + 1} / {scenes.length || "?"}</span>
          <span>·</span>
          <span>{participants.length} онлайн</span>
        </div>

        {/* Code card */}
        <div className="rounded-2xl bg-brand-500 p-5 flex items-center justify-between text-white shadow-card-hover">
          <div>
            <p className="text-xs font-medium text-brand-100 mb-1 uppercase tracking-wide">
              Код для учеников
            </p>
            <p className="text-6xl font-black tracking-[0.18em] leading-none font-mono">
              {run?.access_code || runId}
            </p>
            <p className="text-xs text-brand-200 mt-2.5">
              Открыть: <span className="font-mono bg-white/10 rounded px-1">localhost:5173/student</span>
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

        {/* Widgets in current scene */}
        {currentScene && currentScene.widgets.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide mb-2">
              Задания в этой сцене
            </p>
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
          </div>
        )}

        {/* Participants */}
        {participants.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-5xl mb-3">👋</p>
            <p className="text-surface-700 font-semibold text-lg">Ждём учеников…</p>
            <p className="text-sm text-surface-700 mt-1">
              Ученики заходят на <span className="font-mono bg-surface-200 rounded px-1">localhost:5173/student</span> и вводят код{" "}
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
                <ParticipantCard key={p.session_id} p={p} sceneCount={scenes.length} />
              ))}
            </div>
          </>
        )}
      </div>
    </TeacherLayout>
  );
}
