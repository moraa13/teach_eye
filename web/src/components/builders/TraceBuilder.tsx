import type { TemplateSlot } from "../../api";
import LogicBuilder from "./LogicBuilder";

type Term = { var: string; op: string; value: number; neg?: boolean };
type Cfg = {
  mode: "count" | "find";
  terms?: Term[];
  joins?: string[];
  var?: string;
  op?: string;
  target_count?: number | string;
  want?: string;
  pairs: string;
};

const DEFAULT: Cfg = {
  mode: "count",
  terms: [{ var: "s", op: ">", value: 10 }, { var: "t", op: ">", value: 10 }],
  joins: ["ИЛИ"],
  pairs: "5,15; 12,3; 7,7; 11,11; 0,20; 10,10; 15,0; 8,9; 20,20",
};

function parse(v: string): Cfg {
  try {
    const o = JSON.parse(v);
    if (o && typeof o === "object") return { ...DEFAULT, ...o };
  } catch { /* ignore */ }
  return DEFAULT;
}

const OPS = ["<", "≤", "=", "≥", ">"];
const OP_STORE: Record<string, string> = { "<": "<", "≤": "<=", "=": "=", "≥": ">=", ">": ">" };
const OP_SHOW: Record<string, string> = { "<": "<", "<=": "≤", "=": "=", ">=": "≥", ">": ">" };

type Props = { slot: TemplateSlot; value: string; slotValues: Record<string, string>; onChange: (v: string) => void };

/** №6 builder: "count YES" (condition on s,t) or "find A" (threshold giving exactly N pairs). */
export default function TraceBuilder({ slot, value, onChange }: Props) {
  const c = parse(value);
  const set = (next: Cfg) => onChange(JSON.stringify(next));

  // Bridge to LogicBuilder, which speaks {want, terms, joins}.
  const condValue = JSON.stringify({ want: "min", terms: c.terms ?? [], joins: c.joins ?? [] });
  function onCond(v: string) {
    try { const o = JSON.parse(v); set({ ...c, terms: o.terms, joins: o.joins }); } catch { /* ignore */ }
  }

  const cell = "text-sm border border-surface-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900";

  return (
    <div className="space-y-2 rounded-xl border border-surface-200 p-3 bg-surface-50/50">
      {/* Mode toggle */}
      <div className="flex gap-1 text-xs">
        {(["count", "find"] as const).map((m) => (
          <button
            key={m}
            onClick={() => set({ ...c, mode: m })}
            className={`px-2.5 py-1 rounded-lg font-medium ${c.mode === m ? "bg-brand-500 text-white" : "bg-white border border-surface-200 text-surface-700"}`}
          >
            {m === "count" ? "Посчитать «ДА»" : "Найти A"}
          </button>
        ))}
      </div>

      {c.mode === "count" ? (
        <LogicBuilder slot={slot} value={condValue} slotValues={{}} onChange={onCond} vars={["s", "t"]} showWant={false} />
      ) : (
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-surface-600">Условие</span>
          <select value={c.var ?? "s"} onChange={(e) => set({ ...c, var: e.target.value })} className={cell}>
            <option value="s">s</option><option value="t">t</option>
          </select>
          <select value={OP_SHOW[c.op ?? ">"] ?? ">"} onChange={(e) => set({ ...c, op: OP_STORE[e.target.value] })} className={cell}>
            {OPS.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          <span className="font-mono text-sm">A</span>
          <span className="text-xs text-surface-600 ml-2">ровно</span>
          <input type="number" value={String(c.target_count ?? 0)} onChange={(e) => set({ ...c, target_count: e.target.value })} className={`${cell} w-16`} />
          <span className="text-xs text-surface-600">пар</span>
          <select value={c.want ?? "max"} onChange={(e) => set({ ...c, want: e.target.value })} className={cell}>
            <option value="max">наибольшее A</option><option value="min">наименьшее A</option>
          </select>
        </div>
      )}

      <div>
        <span className="text-xs text-surface-600">Пары (s, t) — через «;»</span>
        <textarea
          value={c.pairs}
          onChange={(e) => set({ ...c, pairs: e.target.value })}
          rows={2}
          className={`${cell} w-full font-mono text-xs mt-0.5`}
        />
      </div>
    </div>
  );
}
