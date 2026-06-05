import { useEffect, useState } from "react";
import type { TemplateSlot } from "../../api";

type Edge = [string, string];
type Cfg = { nodes: string[]; edges: Edge[]; source: string; target: string };

const DEFAULT: Cfg = {
  nodes: ["А", "Б", "В", "Г", "Д"],
  edges: [["А", "Б"], ["А", "В"], ["Б", "Г"], ["В", "Г"], ["В", "Д"], ["Г", "Д"]],
  source: "А",
  target: "Д",
};

function parse(v: string): Cfg {
  try {
    const o = JSON.parse(v);
    if (o && Array.isArray(o.nodes)) return { ...DEFAULT, ...o };
  } catch { /* ignore */ }
  return DEFAULT;
}

type Props = { slot: TemplateSlot; value: string; slotValues: Record<string, string>; onChange: (v: string) => void };

/** Directed-graph builder: ± vertices, add from→to arrows, pick source/target. */
export default function GraphBuilder({ value, onChange }: Props) {
  const c = parse(value);
  const set = (next: Cfg) => onChange(JSON.stringify(next));

  const [namesText, setNamesText] = useState(c.nodes.join(", "));
  useEffect(() => { setNamesText(c.nodes.join(", ")); }, [c.nodes.join(",")]);
  const [from, setFrom] = useState(c.nodes[0] ?? "");
  const [to, setTo] = useState(c.nodes[1] ?? c.nodes[0] ?? "");

  function commitNames() {
    const nodes = namesText.split(",").map((s) => s.trim()).filter(Boolean);
    if (nodes.length < 2) { setNamesText(c.nodes.join(", ")); return; }
    set({
      ...c, nodes,
      edges: c.edges.filter(([u, v]) => nodes.includes(u) && nodes.includes(v)),
      source: nodes.includes(c.source) ? c.source : nodes[0],
      target: nodes.includes(c.target) ? c.target : nodes[nodes.length - 1],
    });
  }
  function addNode() {
    const used = new Set(c.nodes);
    let name = "";
    for (const ch of "АБВГДЕЖЗИКЛМНОПРСТУФ") if (!used.has(ch)) { name = ch; break; }
    if (!name) name = "В" + (c.nodes.length + 1);
    set({ ...c, nodes: [...c.nodes, name] });
  }
  function removeNode() {
    if (c.nodes.length <= 2) return;
    const gone = c.nodes[c.nodes.length - 1];
    const nodes = c.nodes.slice(0, -1);
    set({
      ...c, nodes,
      edges: c.edges.filter(([u, v]) => u !== gone && v !== gone),
      source: c.source === gone ? nodes[0] : c.source,
      target: c.target === gone ? nodes[nodes.length - 1] : c.target,
    });
  }
  function addEdge() {
    const f = from || c.nodes[0];
    const t = to || c.nodes[1];
    if (!f || !t || f === t) return;
    if (c.edges.some(([u, v]) => u === f && v === t)) return;
    set({ ...c, edges: [...c.edges, [f, t]] });
  }
  function removeEdge(i: number) {
    set({ ...c, edges: c.edges.filter((_, k) => k !== i) });
  }

  const cell = "text-sm border border-surface-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900";

  return (
    <div className="space-y-2 rounded-xl border border-surface-200 p-3 bg-surface-50/50">
      <div className="flex items-center gap-2">
        <span className="text-xs text-surface-600 shrink-0">Вершины</span>
        <input
          value={namesText}
          onChange={(e) => setNamesText(e.target.value)}
          onBlur={commitNames}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className={`${cell} flex-1`}
        />
        <button onClick={removeNode} disabled={c.nodes.length <= 2} className="w-8 h-8 rounded-lg border border-surface-200 hover:bg-surface-100 disabled:opacity-40">−</button>
        <button onClick={addNode} className="w-8 h-8 rounded-lg border border-brand-300 bg-brand-50 text-brand-600 hover:bg-brand-100">+</button>
      </div>

      {/* Add edge */}
      <div className="flex items-center gap-1.5">
        <select value={from} onChange={(e) => setFrom(e.target.value)} className={cell}>
          {c.nodes.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <span className="text-surface-500">→</span>
        <select value={to} onChange={(e) => setTo(e.target.value)} className={cell}>
          {c.nodes.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <button onClick={addEdge} className="px-2.5 py-1.5 rounded-lg bg-brand-500 text-white text-xs font-medium hover:bg-brand-600">+ ребро</button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {c.edges.map(([u, v], i) => (
          <span key={i} className="inline-flex items-center gap-1 text-xs bg-white border border-surface-200 rounded-lg px-2 py-1">
            {u} → {v}
            <button onClick={() => removeEdge(i)} className="text-surface-400 hover:text-rose-500">✕</button>
          </span>
        ))}
        {c.edges.length === 0 && <span className="text-xs text-surface-400">Пока нет рёбер</span>}
      </div>

      <div className="flex items-center gap-2">
        <span className="text-xs text-surface-600">Из</span>
        <select value={c.source} onChange={(e) => set({ ...c, source: e.target.value })} className={cell}>
          {c.nodes.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <span className="text-xs text-surface-600">в</span>
        <select value={c.target} onChange={(e) => set({ ...c, target: e.target.value })} className={cell}>
          {c.nodes.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>
    </div>
  );
}
