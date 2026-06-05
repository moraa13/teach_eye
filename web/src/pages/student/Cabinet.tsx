import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authApi, meApi, runApi } from "../../api";
import { useSessionStore } from "../../stores/session";
import StudentStatsView from "../../components/StudentStatsView";
import type { StudentStats } from "../../types";

/**
 * Student cabinet: the statistics window ("что сделал / понял / выучил") plus the
 * join-by-code entry into a live lesson.
 */
export default function StudentCabinet() {
  const nav = useNavigate();
  const { auth, clearAuth, setStudent } = useSessionStore();
  const name = auth?.profile.name ?? "Ученик";
  const className = auth?.profile.class_name ?? "";

  const [stats, setStats] = useState<StudentStats | null>(null);
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");

  useEffect(() => {
    meApi.stats().then(setStats).catch(() => {});
  }, []);

  function logout() {
    authApi.logout().catch(() => {});
    clearAuth();
    nav("/");
  }

  async function joinByCode(e: React.FormEvent) {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (!c) return;
    setJoining(true);
    setJoinError("");
    try {
      const env = await runApi.byCode(c);
      const runId = env.run.id;
      const { session_id } = await runApi.join(runId);
      setStudent({ runId, sessionId: session_id, studentName: name });
      nav("/student/session");
    } catch {
      setJoinError("Урок с таким кодом не найден или завершён");
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface-50">
      <header className="h-14 flex items-center justify-between px-5 bg-white border-b border-surface-200">
        <div className="flex items-center gap-3">
          <span className="text-xl">👁</span>
          <div>
            <p className="text-sm font-semibold text-surface-900 leading-tight">{name}</p>
            <p className="text-[11px] text-surface-700 leading-tight">{className}</p>
          </div>
        </div>
        <button onClick={logout} className="text-sm text-surface-700 hover:text-rose-600 transition-colors">
          Выйти
        </button>
      </header>

      <main className="max-w-3xl mx-auto p-6 space-y-6">
        {/* Join a live lesson */}
        <form
          onSubmit={joinByCode}
          className="rounded-2xl border border-brand-200 bg-brand-50 p-4 flex flex-col sm:flex-row sm:items-center gap-3"
        >
          <div className="flex-1">
            <p className="text-sm font-semibold text-surface-900">Войти в урок</p>
            <p className="text-xs text-surface-700">Введите код урока от учителя</p>
          </div>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="КОД"
            className="px-4 py-2.5 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none font-mono tracking-widest uppercase bg-white w-full sm:w-40"
          />
          <button
            type="submit"
            disabled={joining || !code.trim()}
            className="px-5 py-2.5 rounded-xl bg-brand-500 text-white font-medium hover:bg-brand-600 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            {joining ? "Входим…" : "Войти →"}
          </button>
        </form>
        {joinError && <p className="text-sm text-rose-600 -mt-3">{joinError}</p>}

        {/* Statistics */}
        <div>
          <h1 className="text-2xl font-bold text-surface-900 mb-1">Моя статистика</h1>
          <p className="text-surface-700 text-sm mb-4">Что ты решил, что понял и что выучил.</p>
          {stats ? (
            <StudentStatsView stats={stats} />
          ) : (
            <p className="text-surface-700 text-sm py-8 text-center">Загрузка…</p>
          )}
        </div>
      </main>
    </div>
  );
}
