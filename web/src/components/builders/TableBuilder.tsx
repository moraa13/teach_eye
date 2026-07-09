import { useEffect, useState } from "react";
import type { TemplateSlot } from "../../api";

type Edge = [string, string, number];
type Cfg = { nodes: string[]; edges: Edge[]; source: string; target: string };

const DEFAULT: Cfg = {
  nodes: ["A", "B", "C", "D"],
  edges: [["A", "B", 2], ["A", "C", 6], ["B", "C", 1], ["B", "D", 5], ["C", "D", 3]],
  source: "A",
  target: "D",
};

function parse(v: string): Cfg {
  try {
    const o = JSON.parse(v);
    if (o && Array.isArray(o.nodes)) return { ...DEFAULT, ...o };
  } catch { /* ignore */ }
  return DEFAULT;
}

function weight(edges: Edge[], x: string, y: string): string {
  const e = edges.find(([u, v]) => (u === x && v === y) || (u === y && v === x));
  return e ? String(e[2]) : "";
}

type Props = { slot: TemplateSlot; value: string; slotValues: Record<string, string>; onChange: (v: string) => void };

/** Symmetric road-table builder: ± points, and editing one cell mirrors A→B = B→A automatically. */
export default function TableBuilder({ value, onChange }: Props) {
  const c = parse(value);
  const set = (next: Cfg) => onChange(JSON.stringify(next));

  // The names field is local (commit on blur), so renaming never fights the comma re-join.
  const [namesText, setNamesText] = useState(c.nodes.join(", "));
  useEffect(() => { setNamesText(c.nodes.join(", ")); }, [c.nodes.join(",")]);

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
    for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") if (!used.has(ch)) { name = ch; break; }
    if (!name) name = "N" + (c.nodes.length + 1);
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

  function setWeight(x: string, y: string, raw: string) {
    const edges = c.edges.filter(([u, v]) => !((u === x && v === y) || (u === y && v === x)));
    const n = parseInt(raw, 10);
    if (!Number.isNaN(n)) edges.push([x, y, n]);
    set({ ...c, edges });
  }

  const cell = "text-sm border border-surface-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900";

  return (
    <div className="space-y-2 rounded-xl border border-surface-200 p-3 bg-surface-50/50">
      <div className="flex items-center gap-2">
        <span className="text-xs text-surface-600 shrink-0">Пункты</span>
        <input
          value={namesText}
          onChange={(e) => setNamesText(e.target.value)}
          onBlur={commitNames}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className={`${cell} flex-1`}
        />
        <button onClick={removeNode} disabled={c.nodes.length <= 2} className="w-8 h-8 rounded-lg border border-surface-200 hover:bg-surface-100 disabled:opacity-40">−</button>
        <button onClick={addNode} className="w-8 h-8 rounded-lg border border-brand-300 bg-brand-500/15 text-brand-600 hover:bg-brand-500/25">+</button>
      </div>

      <p className="text-[11px] text-surface-500">Заполни расстояния — зеркальная ячейка заполнится сама.</p>
      <div className="overflow-x-auto">
        <table className="text-sm border-collapse">
          <thead>
            <tr>
              <th className="w-8 h-8 border border-surface-200 bg-surface-100" />
              {c.nodes.map((n) => <th key={n} className="w-12 h-8 border border-surface-200 bg-surface-100 font-bold">{n}</th>)}
            </tr>
          </thead>
          <tbody>
            {c.nodes.map((rn, i) => (
              <tr key={rn}>
                <th className="w-8 h-8 border border-surface-200 bg-surface-100 font-bold">{rn}</th>
                {c.nodes.map((cn, j) => (
                  <td key={cn} className="border border-surface-200 p-0">
                    {i === j ? (
                      <div className="w-12 h-8 bg-surface-200" />
                    ) : (
                      <input
                        value={weight(c.edges, rn, cn)}
                        onChange={(e) => setWeight(rn, cn, e.target.value.replace(/[^\d]/g, ""))}
                        className="w-12 h-8 text-center text-sm focus:outline-none focus:bg-brand-500/15"
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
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
