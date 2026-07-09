import { useState } from "react";
import { motion } from "framer-motion";
import type { WidgetProps } from "./types";
import { useGrade } from "./useGrade";

type Cfg = {
  task_id: number;
  start: number;
  op1: string;
  op2: string;
  target: number;
  oge_task_number?: number | null;
};

export function applyOp(v: number, op: string): number {
  const s = String(op).trim();
  const low = s.toLowerCase();
  if (low === "sqr" || s === "²") return v * v;
  if (low === "del_last") return Math.trunc(v / 10);
  if (low.startsWith("del:")) {
    const d = low.slice(4).trim();
    const str = String(v).split("").filter((ch) => ch !== d).join("");
    return str && /^-?\d+$/.test(str) ? parseInt(str, 10) : 0;
  }
  const sign = s[0];
  const n = parseInt(s.slice(1), 10);
  if (Number.isNaN(n)) return v;
  if (sign === "+") return v + n;
  if (sign === "-") return v - n;
  if (sign === "*" || sign === "×" || sign === "x" || sign === "х") return v * n;
  if (sign === "/" || sign === "÷") return n ? Math.trunc(v / n) : v;
  return v;
}

/** Human-friendly label for an op token (for buttons). */
export function opLabel(op: string): string {
  const s = String(op).trim();
  const low = s.toLowerCase();
  if (low === "sqr") return "x²";
  if (low === "del_last") return "убрать посл. цифру";
  if (low.startsWith("del:")) return `убрать цифру ${s.slice(4)}`;
  return s.replace("*", "×");
}

/**
 * Task 5 — formal executor. The student presses the two command buttons to transform the start
 * number into the target. The assembled value is the answer (graded server-side).
 */
export default function ExecutorGame({ widget, lessonRunId, sceneId, onCorrect, onWrong }: WidgetProps) {
  const cfg = widget.config as unknown as Cfg;
  const start = Number(cfg.start ?? 0);
  const target = Number(cfg.target ?? 0);
  const [history, setHistory] = useState<number[]>([start]);
  const [program, setProgram] = useState<string>("");
  const value = history[history.length - 1];

  const { state, phrase, submit, reset } = useGrade(cfg.task_id, {
    lesson_run_id: lessonRunId,
    scene_id: sceneId,
  });

  function press(which: 1 | 2) {
    if (state === "correct") return;
    if (state === "wrong") reset();
    const op = which === 1 ? cfg.op1 : cfg.op2;
    setHistory((h) => [...h, applyOp(h[h.length - 1], op)]);
    setProgram((p) => p + which);
  }
  function undo() {
    if (history.length <= 1) return;
    setHistory((h) => h.slice(0, -1));
    setProgram((p) => p.slice(0, -1));
    if (state === "wrong") reset();
  }
  function resetAll() {
    setHistory([start]);
    setProgram("");
    reset();
  }

  async function check() {
    const ok = await submit(String(value));
    if (ok) setTimeout(() => onCorrect?.(), 800);
    else onWrong?.();
  }

  return (
    <div className="space-y-4">
      {cfg.oge_task_number && (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-500/15 rounded-full px-3 py-1">
          ОГЭ · Задание №{cfg.oge_task_number}
        </div>
      )}
      <p className="text-center text-sm text-surface-700">
        Получи <b className="text-brand-700 text-base">{target}</b> из числа {start}
      </p>

      <div className="text-center">
        <span className={`text-4xl font-black ${value === target ? "text-emerald-600" : "text-surface-900"}`}>{value}</span>
        {program && <p className="text-xs text-surface-500 mt-1 font-mono">программа: {program}</p>}
      </div>

      <div className="flex gap-2">
        <button onClick={() => press(1)} className="flex-1 py-2.5 px-1 rounded-2xl border-2 border-brand-200 bg-white hover:bg-brand-500/15 active:scale-95 transition-all">
          <span className="block text-[11px] text-surface-500">команда 1</span>
          <span className="block text-sm font-semibold text-surface-900 leading-tight">{opLabel(cfg.op1)}</span>
        </button>
        <button onClick={() => press(2)} className="flex-1 py-2.5 px-1 rounded-2xl border-2 border-brand-200 bg-white hover:bg-brand-500/15 active:scale-95 transition-all">
          <span className="block text-[11px] text-surface-500">команда 2</span>
          <span className="block text-sm font-semibold text-surface-900 leading-tight">{opLabel(cfg.op2)}</span>
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button onClick={undo} disabled={history.length <= 1} className="px-3 py-2 rounded-xl border border-surface-200 text-surface-700 text-sm hover:bg-surface-50 disabled:opacity-40">↶ Отменить</button>
        <button onClick={resetAll} className="px-3 py-2 rounded-xl border border-surface-200 text-surface-700 text-sm hover:bg-surface-50">Сброс</button>
        {state === "correct" ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex-1 text-center text-sm font-medium text-emerald-700 bg-emerald-50 rounded-xl px-3 py-2"><span className="mr-1">✓</span>{phrase || "Верно"}</motion.div>
        ) : (
          <button onClick={check} disabled={state === "loading"} className="flex-1 py-2 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600 disabled:opacity-40">
            {state === "loading" ? "Проверяем…" : "Проверить"}
          </button>
        )}
      </div>
      {state === "wrong" && <p className="text-center text-sm text-rose-600">{phrase || `Пока не ${target} — попробуй ещё.`}</p>}
    </div>
  );
}
