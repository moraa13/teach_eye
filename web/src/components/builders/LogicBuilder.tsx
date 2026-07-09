import type { TemplateSlot } from "../../api";

type Term = { var: string; op: string; value: number; neg?: boolean };
type Expr = { want: "min" | "max"; terms: Term[]; joins: string[] };

const OPS = [">", "≥", "<", "≤", "=", "≠"];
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

/** Builds a logic expression with a vertical, card-style layout. */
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
    set({
      ...expr,
      terms: [...expr.terms, { var: vars[0], op: "<", value: 0 }],
      joins: [...expr.joins, "И"],
    });
  }
  function removeTerm(i: number) {
    if (expr.terms.length <= 1) return;
    const terms = expr.terms.filter((_, k) => k !== i);
    const joins = expr.joins.filter((_, k) => k !== Math.max(0, i - 1));
    set({ ...expr, terms, joins });
  }

  const cell = "text-sm border border-surface-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900";

  return (
    <div className="space-y-2">
      {showWant && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-surface-600">Найти</span>
          <select value={expr.want} onChange={(e) => set({ ...expr, want: e.target.value as "min" | "max" })} className={cell}>
            <option value="min">наименьшее x</option>
            <option value="max">наибольшее x</option>
          </select>
        </div>
      )}

      <div className="space-y-2">
        {expr.terms.map((t, i) => (
          <div key={i} className="space-y-1.5">
            {i > 0 && (
              <div className="flex justify-center">
                <select
                  value={expr.joins[i - 1] ?? "И"}
                  onChange={(e) => setJoin(i - 1, e.target.value)}
                  className={`${cell} font-semibold text-xs text-center`}
                >
                  <option value="И">И</option>
                  <option value="ИЛИ">ИЛИ</option>
                </select>
              </div>
            )}
            <div className="flex items-center gap-2 rounded-xl border border-surface-200 bg-white px-3 py-2 shadow-sm">
              <button
                onClick={() => patchTerm(i, { neg: !t.neg })}
                className={`shrink-0 px-2 py-1 rounded-md text-xs font-bold border transition-colors ${
                  t.neg
                    ? "bg-brand-500 text-white border-brand-500"
                    : "bg-surface-50 text-surface-500 border-surface-200 hover:border-brand-300"
                }`}
                title="НЕ (отрицание)"
              >
                НЕ
              </button>

              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                {t.neg && <span className="text-brand-600 font-bold text-sm select-none">¬(</span>}

                {vars.length > 1 ? (
                  <select value={t.var} onChange={(e) => patchTerm(i, { var: e.target.value })} className={cell}>
                    {vars.map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </select>
                ) : (
                  <span className="font-mono text-sm font-semibold text-surface-900 px-1">{t.var}</span>
                )}

                <select
                  value={OP_SHOW[t.op] ?? t.op}
                  onChange={(e) => patchTerm(i, { op: OP_STORE[e.target.value] ?? e.target.value })}
                  className={cell}
                >
                  {OPS.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>

                <input
                  type="number"
                  value={t.value}
                  onChange={(e) => patchTerm(i, { value: Number(e.target.value) })}
                  className={`${cell} w-20`}
                />

                {t.neg && <span className="text-brand-600 font-bold text-sm select-none">)</span>}
              </div>

              {expr.terms.length > 1 && (
                <button
                  onClick={() => removeTerm(i)}
                  className="shrink-0 text-surface-400 hover:text-rose-500 px-1 text-sm"
                  title="Убрать"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <button onClick={addTerm} className="text-xs text-brand-600 hover:text-brand-700 font-medium">
        + добавить условие
      </button>
    </div>
  );
}
