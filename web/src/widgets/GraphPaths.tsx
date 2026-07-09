import { useMemo, useState } from "react";
import type { WidgetProps } from "./types";
import { useGrade } from "./useGrade";

type Cfg = {
  task_id: number;
  nodes: string[];
  edges: [string, string][];
  source: string;
  target: string;
  oge_task_number?: number | null;
};

const PADX = 30, ROWH = 78, NR = 18;

/**
 * Task 9 — count paths. Nodes flow left→right (source left, target right). The student fills the
 * path-count at each node (click = +1, or type), exactly like the manual ОГЭ method. The number
 * placed on the target node is the answer (graded server-side).
 */
export default function GraphPaths({ widget, lessonRunId, sceneId, onCorrect, onWrong }: WidgetProps) {
  const cfg = widget.config as unknown as Cfg;
  const nodes = cfg.nodes ?? [];
  const edges = cfg.edges ?? [];
  const [counts, setCounts] = useState<Record<string, string>>({});
  const { state, phrase, submit, reset } = useGrade(cfg.task_id, {
    lesson_run_id: lessonRunId,
    scene_id: sceneId,
  });

  // Left→right layout by longest distance from the source.
  const { pos, width, height } = useMemo(() => {
    const layer: Record<string, number> = {};
    nodes.forEach((n) => (layer[n] = 0));
    for (let i = 0; i < nodes.length; i++) for (const [u, v] of edges) layer[v] = Math.max(layer[v] ?? 0, (layer[u] ?? 0) + 1);
    layer[cfg.source] = 0;
    const byLayer: Record<number, string[]> = {};
    nodes.forEach((n) => ((byLayer[layer[n]] ??= []).push(n)));
    const maxLayer = Math.max(0, ...nodes.map((n) => layer[n]));
    const maxCol = Math.max(1, ...Object.values(byLayer).map((a) => a.length));
    const W = Math.max(280, 90 + maxLayer * 110);
    const H = Math.max(150, 2 * 30 + (maxCol - 1) * ROWH);
    const p: Record<string, { x: number; y: number }> = {};
    for (const [lay, ns] of Object.entries(byLayer)) {
      const L = Number(lay);
      const x = maxLayer === 0 ? W / 2 : PADX + (L / maxLayer) * (W - 2 * PADX);
      ns.forEach((n, idx) => { p[n] = { x, y: H / 2 + (idx - (ns.length - 1) / 2) * ROWH }; });
    }
    return { pos: p, width: W, height: H };
  }, [nodes, edges, cfg.source]);

  function bump(n: string) {
    if (state === "correct") return;
    if (state === "wrong") reset();
    setCounts((c) => ({ ...c, [n]: String((parseInt(c[n] || "0", 10) || 0) + 1) }));
  }
  function setCount(n: string, v: string) {
    if (state === "wrong") reset();
    setCounts((c) => ({ ...c, [n]: v.replace(/[^\d]/g, "") }));
  }

  async function check() {
    const ok = await submit(counts[cfg.target] || "");
    if (ok) setTimeout(() => onCorrect?.(), 800);
    else onWrong?.();
  }

  function line(u: string, v: string) {
    const a = pos[u], b = pos[v];
    if (!a || !b) return null;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    return { x1: a.x + (dx / len) * NR, y1: a.y + (dy / len) * NR, x2: b.x - (dx / len) * (NR + 6), y2: b.y - (dy / len) * (NR + 6) };
  }

  return (
    <div className="space-y-4">
      {cfg.oge_task_number && (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-500/15 rounded-full px-3 py-1">
          ОГЭ · Задание №{cfg.oge_task_number}
        </div>
      )}
      <p className="text-sm text-surface-800">
        Сколько путей из <b>{cfg.source}</b> в <b>{cfg.target}</b>? Нажимай на точки (или впиши число) — посчитай пути до каждой.
      </p>

      <div className="relative mx-auto overflow-x-auto" style={{ width: Math.min(width, 480) }}>
        <div className="relative" style={{ width, height }}>
          <svg width={width} height={height} className="absolute inset-0">
            <defs>
              <marker id="ga" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto" markerUnits="strokeWidth">
                <path d="M0,0 L6,3 L0,6 Z" fill="#94a3b8" />
              </marker>
            </defs>
            {edges.map(([u, v], i) => {
              const l = line(u, v);
              return l ? <line key={i} {...l} stroke="#94a3b8" strokeWidth="1.5" markerEnd="url(#ga)" /> : null;
            })}
          </svg>
          {nodes.map((n) => {
            const p = pos[n];
            if (!p) return null;
            const isSrc = n === cfg.source, isTgt = n === cfg.target;
            return (
              <div key={n} className="absolute flex flex-col items-center" style={{ left: p.x - NR, top: p.y - NR }}>
                <button
                  onClick={() => bump(n)}
                  className={`w-9 h-9 rounded-full border-2 font-bold text-sm flex items-center justify-center transition-colors ${
                    isSrc ? "bg-emerald-500 border-emerald-600 text-white" : isTgt ? "bg-brand-500 border-brand-600 text-white" : "bg-white border-surface-300 text-surface-900 hover:border-brand-400"
                  }`}
                >
                  {n}
                </button>
                <input
                  value={counts[n] ?? ""}
                  onChange={(e) => setCount(n, e.target.value)}
                  placeholder="?"
                  className={`mt-1 w-9 h-6 text-center text-xs rounded border focus:outline-none ${
                    isTgt ? "border-brand-400 bg-brand-500/15 font-bold" : "border-surface-200 bg-white"
                  }`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {state === "correct" ? (
        <div className="text-center text-sm font-medium text-emerald-700 bg-emerald-50 rounded-xl px-4 py-2.5"><span className="mr-1">✓</span>{phrase || `Верно — ${counts[cfg.target]} путей`}</div>
      ) : (
        <button onClick={check} disabled={state === "loading" || !counts[cfg.target]} className="w-full py-2.5 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600 disabled:opacity-40">
          {state === "loading" ? "Проверяем…" : `Проверить (у точки ${cfg.target})`}
        </button>
      )}
      {state === "wrong" && <p className="text-center text-sm text-rose-600">{phrase || "Пока неверно — попробуй ещё."}</p>}
    </div>
  );
}
