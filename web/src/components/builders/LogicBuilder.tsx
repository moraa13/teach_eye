import type { TemplateSlot } from "../../api";

type Term = { var: string; op: string; value: number; neg?: boolean };
type Expr = { want: "min" | "max"; terms: Term[]; joins: string[] };

const OPS = [">", "≥", "<", "≤", "=", "≠"];
// Stored op uses ASCII-friendly forms the server understands.
const OP_STORE: Record<string, string> = { ">": ">", "≥": ">=", "<": "<", "≤": "<=", "=": "=", "≠": "≠" };
const OP_SHOW: Record<string, string> = { ">": ">", ">=": "≥", "<": "<", "<=": "≤", "=": "=", "≠": "≠" };

const DEFAULT: Expr = { want: "min", terms: [{ var: "x", op: ">", value: 0 }], joins: [] };

function parse(value: string): Expr {
  try {
    const e = JSON.parse(value);
    if (e && Array.isArray(e.terms) && e.terms.length) return e;
  } catch { /* ignore */ }
  return DEFAULT;
}

type Props = {
  slot: TemplateSlot;
  value: string;
  slotValues: Record<string, string>;
  onChange: (v: string) => void;
  vars?: string[];
  showWant?: boolean;
};

/** Builds a logic expression: conditions joined by И/ИЛИ, each optionally negated (НЕ). */
export default function LogicBuilder({ value, onChange, vars = ["x"], showWant = true }: Props) {
  const expr = parse(value);

  function set(next: Expr) { onChange(JSON.stringify(next)); }
  function patchTerm(i: number, patch: Partial<Term>) {
    const terms = expr.terms.map((t, k) => (k === i ? { ...t, ...patch } : t));
    set({ ...expr, terms });
  }
  function setJoin(i: number, v: string) {
    const joins = expr.joins.map((j, k) => (k === i ? v : j));
    set({ ...expr, joins });
  }
  function addTerm() {
    set({ ...expr, terms: [...expr.terms, { var: vars[0], op: "<", value: 0 }], joins: [...expr.joins, "И"] });
  }
  function removeTerm(i: number) {
    if (expr.terms.length <= 1) return;
    const terms = expr.terms.filter((_, k) => k !== i);
    const joins = expr.joins.filter((_, k) => k !== Math.max(0, i - 1));
    set({ ...expr, terms, joins });
  }

  const cell = "text-sm border border-surface-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900";

  return (
    <div className="space-y-2 rounded-xl border border-surface-200 p-3 bg-surface-50/50">
      {showWant && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-surface-600">Найти</span>
          <select value={expr.want} onChange={(e) => set({ ...expr, want: e.target.value as "min" | "max" })} className={cell}>
            <option value="min">наименьшее x</option>
            <option value="max">наибольшее x</option>
          </select>
        </div>
      )}

      {expr.terms.map((t, i) => (
        <div key={i}>
          {i > 0 && (
            <select value={expr.joins[i - 1] ?? "И"} onChange={(e) => setJoin(i - 1, e.target.value)} className={`${cell} my-1 font-semibold`}>
              <option value="И">И</option>
              <option value="ИЛИ">ИЛИ</option>
            </select>
          )}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => patchTerm(i, { neg: !t.neg })}
              className={`px-2 py-1.5 rounded-lg text-xs font-semibold border ${t.neg ? "bg-brand-500 text-white border-brand-500" : "bg-white text-surface-600 border-surface-200"}`}
              title="НЕ (отрицание)"
            >
              НЕ
            </button>
            {vars.length > 1 ? (
              <select value={t.var} onChange={(e) => patchTerm(i, { var: e.target.value })} className={cell}>
                {vars.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            ) : (
              <span className="font-mono text-sm px-1">{t.var}</span>
            )}
            <select value={OP_SHOW[t.op] ?? t.op} onChange={(e) => patchTerm(i, { op: OP_STORE[e.target.value] ?? e.target.value })} className={cell}>
              {OPS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            <input
              type="number"
              value={t.value}
              onChange={(e) => patchTerm(i, { value: Number(e.target.value) })}
              className={`${cell} w-20`}
            />
            {expr.terms.length > 1 && (
              <button onClick={() => removeTerm(i)} className="text-surface-400 hover:text-rose-500 px-1" title="Убрать">✕</button>
            )}
          </div>
        </div>
      ))}

      <button onClick={addTerm} className="text-xs text-brand-600 hover:text-brand-700 font-medium">
        + добавить условие
      </button>
    </div>
  );
}
