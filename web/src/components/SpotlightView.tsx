import { useMemo } from "react";
import type { Participant, Scene } from "../types";

type SpotlightViewProps = {
  participant: Participant;
  scenes: Scene[];
};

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

export default function SpotlightView({ participant, scenes }: SpotlightViewProps) {
  const currentScene = scenes[participant.current_scene_index] ?? null;
  const widgets = currentScene?.widgets ?? [];
  const solvedIds = useMemo(() => collectSolvedIds(participant.progress), [participant.progress]);

  const preview = (participant as unknown as { preview?: Record<string, unknown> }).preview;

  return (
    <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/50 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-amber-100 border-b border-amber-200 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-amber-400 flex items-center justify-center text-white font-bold text-sm">
          {participant.student_name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-amber-900">{participant.student_name}</p>
          <p className="text-xs text-amber-700">
            Сцена {participant.current_scene_index + 1} · ⭐ {(participant.stars_tenths / 10).toFixed(1)}
          </p>
        </div>
        <span className="text-xs font-bold text-amber-600 bg-amber-200 rounded px-2 py-0.5">У ДОСКИ</span>
      </div>

      {/* Content */}
      <div className="p-4 space-y-3">
        {currentScene && (
          <>
            <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide">
              {currentScene.title}
            </p>

            {/* Text blocks */}
            {currentScene.text_blocks?.map((block, i) => (
              <div key={block.id || `tb-${i}`} className="rounded-lg bg-white border border-surface-200 p-3">
                {block.variant === "heading" ? (
                  <p className="text-sm font-bold text-surface-900">{block.text}</p>
                ) : (
                  <p className="text-sm text-surface-700">{block.text}</p>
                )}
                {block.images && block.images.length > 0 && (
                  <div className="flex gap-2 flex-wrap mt-2">
                    {block.images.map((url, j) => (
                      <img key={j} src={url} alt="" className="max-h-24 rounded border border-surface-200" />
                    ))}
                  </div>
                )}
              </div>
            ))}

            {/* Widgets */}
            {widgets.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide">
                  Задания ({solvedIds.size}/{widgets.length})
                </p>
                {widgets.map((w) => {
                  const solved = solvedIds.has(w.id);
                  return (
                    <div
                      key={w.id}
                      className={`rounded-lg border p-3 flex items-center gap-3 ${
                        solved
                          ? "border-emerald-300 bg-emerald-50"
                          : "border-surface-200 bg-white"
                      }`}
                    >
                      <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        solved ? "bg-emerald-400 text-white" : "bg-surface-200 text-surface-500"
                      }`}>
                        {solved ? "✓" : "○"}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          {(w.config.oge_task_number as number | null) && (
                            <span className="text-[11px] font-bold text-brand-600 bg-brand-500/15 rounded px-1.5 py-0.5">
                              №{w.config.oge_task_number as number}
                            </span>
                          )}
                          <span className="text-xs font-medium text-surface-900 truncate">{w.title}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Preview (live input state if available) */}
        {preview && Object.keys(preview).length > 0 && (
          <div className="rounded-lg bg-surface-50 border border-surface-200 p-3">
            <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide mb-2">Текущий ввод</p>
            <pre className="text-xs text-surface-800 whitespace-pre-wrap font-mono">
              {JSON.stringify(preview, null, 2).slice(0, 500)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
