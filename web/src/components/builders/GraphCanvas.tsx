/**
 * Visual SVG editor for graph-shaped tasks (ЕГЭ №1, ОГЭ №4-style).
 *
 * One canvas + right-side mode buttons. JSON contract (compatible with
 * `_resolve_ege_graph_shortest`):
 *   { nodes, edges, source, target, question_letters?, positions? }
 *
 * Sibling slot `question_kind` (read via `slotValues`) tells the canvas which
 * helper button to surface: route-picker (shortest/count) or letter-marker
 * (letter_match). Canvas never writes to `question_kind` — that slot is edited
 * by its own enum dropdown rendered above by OgeTab.
 */
import { useEffect, useRef, useState } from "react";
import type { TemplateSlot } from "../../api";

type Edge = [string, string];
type Pos = { x: number; y: number };
type Cfg = {
  nodes: string[];
  edges: Edge[];
  source: string;
  target: string;
  question_letters?: string[];
  positions?: Record<string, Pos>;
};

const DEFAULT: Cfg = {
  nodes: ["А", "Б", "В", "Г", "Д"],
  edges: [["А", "Б"], ["А", "В"], ["Б", "Г"], ["В", "Г"], ["В", "Д"], ["Г", "Д"]],
  source: "А",
  target: "Д",
};

const ALPHABET = "АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЩЭЮЯ";
const RADIUS = 22;
const CANVAS_W = 520;
const CANVAS_H = 320;

type Props = {
  slot: TemplateSlot;
  value: string;
  slotValues: Record<string, string>;
  onChange: (v: string) => void;
};

type Mode = "default" | "add" | "remove" | "mark";

function parse(v: string): Cfg {
  try {
    const o = JSON.parse(v);
    if (o && Array.isArray(o.nodes)) return { ...DEFAULT, ...o };
  } catch { /* ignore */ }
  return DEFAULT;
}

/** Layout: respects user `positions`; missing ones get placed on a circle. */
function layout(nodes: string[], positions?: Record<string, Pos>): Record<string, Pos> {
  const out: Record<string, Pos> = {};
  const cx = CANVAS_W / 2;
  const cy = CANVAS_H / 2;
  const r = Math.min(CANVAS_W, CANVAS_H) / 2 - RADIUS * 1.5;
  nodes.forEach((n, i) => {
    const saved = positions?.[n];
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      out[n] = saved;
      return;
    }
    const angle = (-Math.PI / 2) + (i * 2 * Math.PI) / Math.max(nodes.length, 1);
    out[n] = { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
  });
  return out;
}

function nextName(used: Set<string>): string {
  for (const ch of ALPHABET) if (!used.has(ch)) return ch;
  let i = used.size + 1;
  while (used.has(`В${i}`)) i++;
  return `В${i}`;
}

export default function GraphCanvas({ value, slotValues, onChange }: Props) {
  const c = parse(value);
  const pos = layout(c.nodes, c.positions);
  const qkind = (slotValues?.question_kind || "shortest_length").trim();

  const [mode, setMode] = useState<Mode>("default");
  const [hover, setHover] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<string | null>(null); // for edge creation
  const [dragMove, setDragMove] = useState<string | null>(null); // for vertex repositioning
  const [pointer, setPointer] = useState<Pos | null>(null);
  const [routePickerOpen, setRoutePickerOpen] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Persist positions whenever they were never saved before — first render snapshots
  // the auto-layout so future re-opens are stable. Skip if positions already complete.
  useEffect(() => {
    const missing = c.nodes.filter((n) => !c.positions?.[n]);
    if (missing.length > 0) {
      const merged = { ...(c.positions || {}) };
      missing.forEach((n) => { merged[n] = pos[n]; });
      commit({ ...c, positions: merged });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function commit(next: Cfg) {
    onChange(JSON.stringify(next));
  }

  function toMode(next: Mode) {
    setMode((cur) => (cur === next ? "default" : next));
    setRoutePickerOpen(false);
  }

  function svgPoint(e: React.MouseEvent): Pos | null {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
    return { x, y };
  }

  function onCanvasClick(e: React.MouseEvent) {
    if (mode !== "add") return;
    const p = svgPoint(e);
    if (!p) return;
    // Don't drop a new vertex on top of an existing one.
    const onExisting = c.nodes.some((n) => {
      const np = pos[n];
      return Math.hypot(np.x - p.x, np.y - p.y) < RADIUS * 1.5;
    });
    if (onExisting) return;
    const name = nextName(new Set(c.nodes));
    const positions = { ...(c.positions || {}), [name]: p };
    commit({ ...c, nodes: [...c.nodes, name], positions });
  }

  function onVertexMouseDown(n: string, e: React.MouseEvent) {
    e.stopPropagation();
    if (mode === "remove") {
      if (c.nodes.length <= 2) return;
      const positions = { ...(c.positions || {}) };
      delete positions[n];
      const ql = (c.question_letters || []).filter((q) => q !== n);
      commit({
        ...c,
        nodes: c.nodes.filter((x) => x !== n),
        edges: c.edges.filter(([u, v]) => u !== n && v !== n),
        source: c.source === n ? c.nodes.find((x) => x !== n) || "" : c.source,
        target: c.target === n ? c.nodes.find((x) => x !== n) || "" : c.target,
        question_letters: ql,
        positions,
      });
      return;
    }
    if (mode === "mark") {
      const ql = new Set(c.question_letters || []);
      ql.has(n) ? ql.delete(n) : ql.add(n);
      commit({ ...c, question_letters: [...ql] });
      return;
    }
    // Default mode: hold-shift to start edge, plain drag to move.
    if (e.shiftKey) {
      setDragFrom(n);
      const p = svgPoint(e);
      if (p) setPointer(p);
    } else {
      setDragMove(n);
    }
  }

  function onMouseMove(e: React.MouseEvent) {
    const p = svgPoint(e);
    if (!p) return;
    if (dragFrom) setPointer(p);
    if (dragMove) {
      const positions = { ...(c.positions || {}), [dragMove]: p };
      commit({ ...c, positions });
    }
  }

  function onVertexMouseUp(n: string) {
    if (dragFrom && dragFrom !== n) {
      const exists = c.edges.some(([u, v]) =>
        (u === dragFrom && v === n) || (u === n && v === dragFrom));
      if (!exists) commit({ ...c, edges: [...c.edges, [dragFrom, n]] });
    }
    setDragFrom(null);
    setDragMove(null);
    setPointer(null);
  }

  function onCanvasMouseUp() {
    setDragFrom(null);
    setDragMove(null);
    setPointer(null);
  }

  function onEdgeClick(i: number, e: React.MouseEvent) {
    e.stopPropagation();
    if (mode !== "remove") return;
    commit({ ...c, edges: c.edges.filter((_, k) => k !== i) });
  }

  const markedSet = new Set(c.question_letters || []);
  const cursor =
    mode === "add" ? "crosshair" :
    mode === "remove" ? "not-allowed" :
    mode === "mark" ? "pointer" : "default";

  const modeBtn = (active: boolean, danger = false, accent = false) =>
    `w-full text-left px-3 py-2.5 rounded-lg border text-sm transition ` +
    (active
      ? danger
        ? "border-rose-400 bg-rose-50 text-rose-700"
        : accent
          ? "border-amber-400 bg-amber-50 text-amber-700"
          : "border-brand-400 bg-brand-50 text-brand-700"
      : "border-surface-200 bg-white hover:bg-surface-50 text-surface-700");

  return (
    <div className="flex gap-3 rounded-xl border border-surface-200 p-3 bg-surface-50/50">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
        className="flex-1 max-w-full h-auto bg-white rounded-lg border border-surface-200"
        style={{ cursor }}
        onClick={onCanvasClick}
        onMouseMove={onMouseMove}
        onMouseUp={onCanvasMouseUp}
        onMouseLeave={onCanvasMouseUp}
      >
        {/* Edges */}
        {c.edges.map(([u, v], i) => {
          const a = pos[u]; const b = pos[v];
          if (!a || !b) return null;
          const isHover = mode === "remove" && (hover === u || hover === v);
          return (
            <line
              key={`e-${i}-${u}-${v}`}
              x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              stroke={isHover ? "#f43f5e" : "#94a3b8"}
              strokeWidth={2}
              onClick={(e) => onEdgeClick(i, e)}
              style={{ cursor: mode === "remove" ? "not-allowed" : "default" }}
            />
          );
        })}

        {/* Ghost edge being dragged */}
        {dragFrom && pointer && pos[dragFrom] && (
          <line
            x1={pos[dragFrom].x} y1={pos[dragFrom].y}
            x2={pointer.x} y2={pointer.y}
            stroke="#0ea5e9" strokeWidth={2} strokeDasharray="4 4"
          />
        )}

        {/* Vertices */}
        {c.nodes.map((n) => {
          const p = pos[n];
          if (!p) return null;
          const isMarked = markedSet.has(n);
          const isSource = c.source === n && (qkind === "shortest_length" || qkind === "count_shortest");
          const isTarget = c.target === n && (qkind === "shortest_length" || qkind === "count_shortest");
          const stroke = isMarked ? "#f59e0b" : isSource ? "#10b981" : isTarget ? "#0ea5e9" : "#cbd5e1";
          const fill = isMarked ? "#fef3c7" : "#fff";
          return (
            <g
              key={`v-${n}`}
              onMouseDown={(e) => onVertexMouseDown(n, e)}
              onMouseUp={() => onVertexMouseUp(n)}
              onMouseEnter={() => setHover(n)}
              onMouseLeave={() => setHover(null)}
              style={{ cursor: mode === "default" ? "grab" : cursor }}
            >
              <circle cx={p.x} cy={p.y} r={RADIUS} fill={fill} stroke={stroke} strokeWidth={2.5} />
              <text
                x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central"
                fontSize={16} fontWeight={600} fill="#0f172a"
                style={{ userSelect: "none", pointerEvents: "none" }}
              >{n}</text>
            </g>
          );
        })}
      </svg>

      {/* Right-side panel: 3 mode buttons + contextual extras */}
      <div className="w-44 shrink-0 space-y-2">
        <button onClick={() => toMode("add")} className={modeBtn(mode === "add")}>
          Добавить точку
        </button>
        <button onClick={() => toMode("remove")} className={modeBtn(mode === "remove", true)}>
          Убрать точку
        </button>
        {qkind === "letter_match" ? (
          <button onClick={() => toMode("mark")} className={modeBtn(mode === "mark", false, true)}>
            Целевые буквы
            <span className="block text-[10px] font-normal text-surface-500 mt-0.5">
              кликни вершины, которые ищет ученик
            </span>
          </button>
        ) : (
          <div className="relative">
            <button
              onClick={() => setRoutePickerOpen((v) => !v)}
              className={modeBtn(routePickerOpen)}
            >
              Маршрут A → Б
              <span className="block text-[10px] font-normal text-surface-500 mt-0.5">
                источник: {c.source} · цель: {c.target}
              </span>
            </button>
            {routePickerOpen && (
              <div className="absolute right-0 top-full mt-1 z-10 w-44 bg-white border border-surface-200 rounded-lg p-2 shadow-lg space-y-2">
                <label className="block text-xs text-surface-600">
                  Источник
                  <select
                    value={c.source}
                    onChange={(e) => commit({ ...c, source: e.target.value })}
                    className="mt-1 w-full text-sm border border-surface-200 rounded-md px-2 py-1"
                  >
                    {c.nodes.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                <label className="block text-xs text-surface-600">
                  Цель
                  <select
                    value={c.target}
                    onChange={(e) => commit({ ...c, target: e.target.value })}
                    className="mt-1 w-full text-sm border border-surface-200 rounded-md px-2 py-1"
                  >
                    {c.nodes.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
              </div>
            )}
          </div>
        )}

        <div className="pt-2 text-[11px] text-surface-500 leading-tight">
          <div>Перетаскивай вершину — двигается.</div>
          <div>Shift+drag = новое ребро.</div>
        </div>
      </div>
    </div>
  );
}
