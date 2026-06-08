import type { StudentStats } from "../types";
import ScoreBar from "./ScoreBar";

/** Color band for an accuracy value — shared by the OGE heatmap and topic bars. */
function accClasses(accuracy: number, attempts: number): string {
  if (attempts === 0) return "bg-surface-100 text-surface-500";
  if (accuracy >= 0.75) return "bg-emerald-50 text-emerald-700";
  if (accuracy >= 0.5) return "bg-amber-50 text-amber-700";
  return "bg-rose-50 text-rose-700";
}

function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-surface-200 bg-white px-4 py-3 shadow-card">
      <p className="text-[11px] uppercase tracking-wide text-surface-700">{label}</p>
      <p className="text-2xl font-bold text-surface-900 mt-0.5">{value}</p>
      {hint && <p className="text-[11px] text-surface-700 mt-0.5">{hint}</p>}
    </div>
  );
}

/**
 * The reusable statistics window. Fed by /me/stats (student's own) or
 * /teacher/students/{id}/stats (teacher drill-down) — identical shape, one renderer.
 */
export default function StudentStatsView({ stats }: { stats: StudentStats }) {
  const t = stats.totals;
  const empty = t.attempts === 0;

  if (empty) {
    return (
      <div className="rounded-2xl border border-dashed border-surface-200 bg-white p-10 text-center text-surface-700">
        📊 Пока нет решённых заданий. Статистика появится после первого урока.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Totals */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard label="Решено" value={String(t.attempts)} hint={`${t.unique_tasks} уникальных`} />
        <StatCard label="Верно" value={pct(t.accuracy)} hint={`${t.correct} из ${t.attempts}`} />
        <StatCard label="Баллы" value={(t.total_score ?? 0).toFixed(2)} hint="сумма за попытки" />
        <StatCard label="Звёзды" value={(t.stars_tenths / 10).toFixed(1)} />
        <StatCard label="Уроков" value={String(t.lessons)} />
        <StatCard label="Тем освоено" value={String(t.mastered_topics)} />
      </div>

      {/* Score progress bar */}
      {t.unique_tasks > 0 && (
        <ScoreBar score={t.total_score ?? 0} maxScore={t.unique_tasks} />
      )}

      {/* By OGE task number — "что понял" по типам заданий */}
      {stats.by_oge.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-surface-900 mb-2">По заданиям ОГЭ</h3>
          <div className="flex flex-wrap gap-2">
            {stats.by_oge.map((o) => (
              <div
                key={o.oge_task_number}
                className={`rounded-xl px-3 py-2 text-center ${accClasses(o.accuracy, o.attempts)}`}
                title={`Верно ${o.correct} из ${o.attempts} · ${(o.score_earned ?? 0).toFixed(2)} б.`}
              >
                <p className="text-xs font-semibold">№{o.oge_task_number}</p>
                <p className="text-[11px]">{pct(o.accuracy)}</p>
                {(o.score_earned ?? 0) > 0 && (
                  <p className="text-[10px] opacity-75">{(o.score_earned ?? 0).toFixed(2)}б</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* By topic — "что выучил" */}
      {stats.by_topic.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-surface-900 mb-2">По темам</h3>
          <div className="space-y-2">
            {stats.by_topic.map((tp) => (
              <div
                key={tp.topic_slug}
                className="rounded-2xl border border-surface-200 bg-white px-4 py-3 shadow-card"
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <p className="text-sm font-medium text-surface-900 flex-1 min-w-0 truncate">
                    {tp.title}
                  </p>
                  {tp.mastered && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 shrink-0">
                      ✓ выучено
                    </span>
                  )}
                  <span className="text-xs text-surface-700 shrink-0">
                    {tp.correct}/{tp.attempts}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-surface-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      tp.accuracy >= 0.75 ? "bg-emerald-400" : tp.accuracy >= 0.5 ? "bg-amber-400" : "bg-rose-400"
                    }`}
                    style={{ width: pct(tp.accuracy) }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Timeline — "что сделал" во времени */}
      {stats.timeline.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-surface-900 mb-2">Активность</h3>
          <div className="flex items-end gap-1.5 h-20 rounded-2xl border border-surface-200 bg-white px-4 py-3 shadow-card">
            {stats.timeline.map((d) => {
              const max = Math.max(...stats.timeline.map((x) => x.attempts), 1);
              return (
                <div key={d.date} className="flex-1 flex flex-col items-center justify-end gap-1" title={`${d.date}: ${d.correct}/${d.attempts}`}>
                  <div
                    className="w-full bg-brand-400 rounded-t"
                    style={{ height: `${(d.attempts / max) * 100}%`, minHeight: 4 }}
                  />
                  <span className="text-[9px] text-surface-500">{d.date.slice(5)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
