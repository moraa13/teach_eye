import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { authApi, meApi, runApi } from "../../api";
import type { HomeworkItem, MissedItem } from "../../api";
import { useSessionStore } from "../../stores/session";
import { useStatsStore } from "../../stores/stats";
import StudentStatsView from "../../components/StudentStatsView";
import { computeAchievements, computeLevel } from "../../lib/achievements";
import GamesHub from "../../games/GamesHub";

type Tab = "stats" | "games";

export default function StudentCabinet() {
  const nav = useNavigate();
  const location = useLocation();
  const { auth, clearAuth, setStudent } = useSessionStore();
  const { studentStats, fetchStudentStats } = useStatsStore();
  const name = auth?.profile.name ?? "Ученик";
  const className = auth?.profile.class_name ?? "";

  const [tab, setTab] = useState<Tab>("stats");
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [homework, setHomework] = useState<HomeworkItem[]>([]);
  const [missed, setMissed] = useState<MissedItem[]>([]);
  const [hwLoading, setHwLoading] = useState(true);

  const gamesUnlocked = (location.state as { fromFinishedSession?: boolean })?.fromFinishedSession ?? false;

  useEffect(() => {
    fetchStudentStats();
    fetchHomework();
  }, [fetchStudentStats]);

  function logout() {
    authApi.logout().catch(() => {});
    clearAuth();
    nav("/");
  }

  async function fetchHomework() {
    setHwLoading(true);
    try {
      const data = await meApi.homework();
      setHomework(data.homework);
      setMissed(data.missed);
    } catch { /* ignore */ }
    finally { setHwLoading(false); }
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

  async function enterHomework(runId: number) {
    try {
      const { session_id } = await runApi.join(runId);
      setStudent({ runId, sessionId: session_id, studentName: name });
      nav("/student/session");
    } catch {
      /* ignore */
    }
  }

  async function enterMissed(runId: number) {
    try {
      const { session_id } = await runApi.join(runId);
      setStudent({ runId, sessionId: session_id, studentName: name });
      nav("/student/session");
    } catch {
      /* ignore */
    }
  }

  const pendingHw = homework.filter((h) => !h.completed);
  const doneHw = homework.filter((h) => h.completed);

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
        <div className="flex gap-2">
          <button
            onClick={() => setTab("stats")}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              tab === "stats"
                ? "bg-brand-500 text-white"
                : "bg-white border border-surface-200 text-surface-700 hover:bg-surface-50"
            }`}
          >
            Статистика
          </button>
          <button
            onClick={() => setTab("games")}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              tab === "games"
                ? "bg-brand-500 text-white"
                : "bg-white border border-surface-200 text-surface-700 hover:bg-surface-50"
            }`}
          >
            Игры
          </button>
        </div>

        {tab === "stats" && (
          <>
        <form
          onSubmit={joinByCode}
          className="rounded-2xl border border-brand-200 bg-brand-500/15 p-4 flex flex-col sm:flex-row sm:items-center gap-3"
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

        {/* Homework section */}
        {!hwLoading && (pendingHw.length > 0 || doneHw.length > 0) && (
          <div>
            <h2 className="text-lg font-bold text-surface-900 mb-3">Домашние задания</h2>
            {pendingHw.length > 0 && (
              <div className="space-y-2 mb-4">
                {pendingHw.map((h) => (
                  <div
                    key={h.run_id}
                    className="flex items-center gap-3 p-3 rounded-xl border border-amber-200 bg-amber-50"
                  >
                    <span className="text-lg">🏠</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-surface-900 truncate">{h.lesson_title}</p>
                      <p className="text-xs text-surface-700">
                        {h.status === "active" ? "Активный урок" : "Завершён"} · не выполнено
                      </p>
                    </div>
                    <button
                      onClick={() => enterHomework(h.run_id)}
                      className="px-4 py-2 rounded-xl bg-amber-500 text-white text-sm font-semibold hover:bg-amber-600 transition-colors"
                    >
                      Сделать →
                    </button>
                  </div>
                ))}
              </div>
            )}
            {doneHw.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-surface-500 uppercase tracking-wide">Выполненные</p>
                {doneHw.map((h) => (
                  <div
                    key={h.run_id}
                    className="flex items-center gap-3 p-3 rounded-xl border border-emerald-200 bg-emerald-50"
                  >
                    <span className="text-lg">✓</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-surface-900 truncate">{h.lesson_title}</p>
                      <p className="text-xs text-surface-700">
                        ⭐ {(h.stars_tenths / 10).toFixed(1)} звёзд
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Missed lessons */}
        {!hwLoading && missed.length > 0 && (
          <div>
            <h2 className="text-lg font-bold text-surface-900 mb-3">Пропущенные уроки</h2>
            <div className="space-y-2">
              {missed.map((m) => (
                <div
                  key={m.run_id}
                  className="flex items-center gap-3 p-3 rounded-xl border border-surface-200 bg-white"
                >
                  <span className="text-lg">📚</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-surface-900 truncate">{m.lesson_title}</p>
                    <p className="text-xs text-surface-700">Пропущен</p>
                  </div>
                  <button
                    onClick={() => enterMissed(m.run_id)}
                    className="px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors"
                  >
                    Досдать →
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Statistics */}
        <div>
          <h1 className="text-2xl font-bold text-surface-900 mb-1">Моя статистика</h1>
          <p className="text-surface-700 text-sm mb-4">Что ты решил, что понял и что выучил.</p>

          {studentStats && (
            <div className="mb-6">
              {(() => {
                const levelInfo = computeLevel(studentStats.totals.stars_tenths);
                const achievements = computeAchievements(studentStats);
                const unlocked = achievements.filter((a) => a.unlocked);
                return (
                  <>
                    <div className="rounded-2xl border border-brand-200 bg-brand-500/15 p-4 mb-4">
                      <div className="flex items-center gap-3 mb-2">
                        <span className="text-2xl font-black text-brand-600">Ур. {levelInfo.level}</span>
                        <div className="flex-1">
                          <div className="h-2 bg-brand-500/25 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-brand-500 rounded-full transition-all"
                              style={{ width: `${levelInfo.progress * 100}%` }}
                            />
                          </div>
                          <p className="text-xs text-brand-700 mt-1">
                            {levelInfo.xp} XP · до уровня {levelInfo.level + 1}: {levelInfo.xpToNext - (levelInfo.xp - (levelInfo.level > 0 ? [0, 10, 30, 60, 100, 150, 220, 300, 400, 520, 660][levelInfo.level] : 0))} XP
                          </p>
                        </div>
                      </div>
                    </div>

                    {unlocked.length > 0 && (
                      <div className="mb-4">
                        <p className="text-xs font-semibold text-surface-500 uppercase tracking-wide mb-2">
                          Достижения ({unlocked.length}/{achievements.length})
                        </p>
                        <div className="flex gap-2 flex-wrap">
                          {achievements.map((a) => (
                            <div
                              key={a.id}
                              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm ${
                                a.unlocked
                                  ? "border-amber-300 bg-amber-50 text-amber-800"
                                  : "border-surface-200 bg-surface-50 text-surface-400"
                              }`}
                              title={a.description}
                            >
                              <span className={a.unlocked ? "" : "grayscale opacity-40"}>{a.icon}</span>
                              <span className="font-medium">{a.title}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {studentStats ? (
            <StudentStatsView stats={studentStats} />
          ) : (
            <p className="text-surface-700 text-sm py-8 text-center">Загрузка…</p>
          )}
        </div>
          </>
        )}

        {tab === "games" && <GamesHub unlocked={gamesUnlocked} />}
      </main>
    </div>
  );
}
