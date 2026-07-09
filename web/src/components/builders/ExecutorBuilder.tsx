import type { TemplateSlot } from "../../api";
import { applyOp, opLabel } from "../../widgets/ExecutorGame";

type Cfg = { start: number | string; op1: string; op2: string; program: string };
const DEFAULT: Cfg = { start: 1, op1: "+1", op2: "*2", program: "212" };

const CELL = "text-sm border border-surface-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900";

function parse(v: string): Cfg {
  try {
    const o = JSON.parse(v);
    if (o && typeof o === "object") return { ...DEFAULT, ...o };
  } catch { /* ignore */ }
  return DEFAULT;
}

function computeTarget(c: Cfg): number {
  let v = parseInt(String(c.start), 10) || 0;
  for (const ch of String(c.program)) v = applyOp(v, ch === "1" ? c.op1 : c.op2);
  return v;
}

// ── op token <-> {kind, val} ─────────────────────────────────────────────────
function parseOp(tok: string): { kind: string; val: string } {
  const s = String(tok).trim();
  const low = s.toLowerCase();
  if (low === "sqr") return { kind: "sqr", val: "" };
  if (low === "del_last") return { kind: "del_last", val: "" };
  if (low.startsWith("del:")) return { kind: "del", val: s.slice(4) };
  if ("+-*/".includes(s[0])) return { kind: s[0], val: s.slice(1) };
  return { kind: "+", val: "1" };
}
function buildOp(kind: string, val: string): string {
  if (kind === "sqr") return "sqr";
  if (kind === "del_last") return "del_last";
  if (kind === "del") return "del:" + (val || "0");
  return kind + (val || "0");
}

const KINDS = [
  { k: "+", l: "+ прибавить" }, { k: "-", l: "− вычесть" },
  { k: "*", l: "× умножить" }, { k: "/", l: "÷ разделить" },
  { k: "sqr", l: "x² в квадрат" }, { k: "del_last", l: "убрать посл. цифру" },
  { k: "del", l: "убрать цифру" },
];
const NEEDS_VAL = new Set(["+", "-", "*", "/", "del"]);

function OpPicker({ token, onChange }: { token: string; onChange: (t: string) => void }) {
  const { kind, val } = parseOp(token);
  return (
    <div className="flex items-center gap-1">
      <select value={kind} onChange={(e) => onChange(buildOp(e.target.value, val))} className={`${CELL} flex-1 min-w-0`}>
        {KINDS.map((o) => <option key={o.k} value={o.k}>{o.l}</option>)}
      </select>
      {NEEDS_VAL.has(kind) && (
        <input value={val} onChange={(e) => onChange(buildOp(kind, e.target.value.replace(/\D/g, "")))} className={`${CELL} w-12`} />
      )}
    </div>
  );
}

type Props = { slot: TemplateSlot; value: string; slotValues: Record<string, string>; onChange: (v: string) => void };

/** Executor builder: start + two ops (with specials), then press the actions to build the program. */
export default function ExecutorBuilder({ value, onChange }: Props) {
  const c = parse(value);
  const set = (next: Cfg) => onChange(JSON.stringify(next));
  const target = computeTarget(c);

  return (
    <div className="space-y-2 rounded-xl border border-surface-200 p-3 bg-surface-50/50">
      <div className="flex items-center gap-2">
        <span className="text-xs text-surface-600 w-20 shrink-0">Старт</span>
        <input type="number" value={String(c.start)} onChange={(e) => set({ ...c, start: e.target.value })} className={`${CELL} w-24`} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1"><span className="text-xs text-surface-600">Команда 1</span><OpPicker token={c.op1} onChange={(t) => set({ ...c, op1: t })} /></div>
        <div className="space-y-1"><span className="text-xs text-surface-600">Команда 2</span><OpPicker token={c.op2} onChange={(t) => set({ ...c, op2: t })} /></div>
      </div>

      <p className="text-[11px] text-surface-500">Нажимай команды, чтобы собрать программу-решение:</p>
      <div className="flex gap-2">
        <button onClick={() => set({ ...c, program: c.program + "1" })} className="flex-1 py-2 px-1 rounded-lg border border-brand-200 bg-white hover:bg-brand-500/15 text-xs font-medium">Действие 1 ({opLabel(c.op1)})</button>
        <button onClick={() => set({ ...c, program: c.program + "2" })} className="flex-1 py-2 px-1 rounded-lg border border-brand-200 bg-white hover:bg-brand-500/15 text-xs font-medium">Действие 2 ({opLabel(c.op2)})</button>
      </div>

      <div className="flex items-center gap-2 text-sm">
        <span className="font-mono text-surface-700">программа: {c.program || "—"}</span>
        <button onClick={() => set({ ...c, program: String(c.program).slice(0, -1) })} className="text-xs text-surface-500 hover:text-surface-900">↶</button>
        <button onClick={() => set({ ...c, program: "" })} className="text-xs text-surface-500 hover:text-rose-500">сброс</button>
      </div>
      <div className="text-sm rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-emerald-700">
        Цель (ответ): <b>{target}</b>
      </div>
    </div>
  );
}
