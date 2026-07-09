import { useState } from "react";
import { motion } from "framer-motion";
import type { WidgetProps } from "./types";
import { useGrade } from "./useGrade";

type Cfg = {
  task_id: number;
  mode?: "2" | "3";
  // 2-set
  word_a?: string;
  word_b?: string;
  // 3-set
  words?: string[];
  find: string;
  known: Record<string, string | null>;
  oge_task_number?: number | null;
};

function q3label(words: string[], k: string): string {
  const [A, B, C] = words;
  const m: Record<string, string> = {
    a: A, b: B, c: C, ab: `${A} & ${B}`, ac: `${A} & ${C}`, bc: `${B} & ${C}`,
    abc: `${A} & ${B} & ${C}`, u: `${A} | ${B} | ${C}`,
  };
  return m[k] ?? k;
}

export default function EulerCount({ widget, lessonRunId, sceneId, onCorrect, onWrong }: WidgetProps) {
  const cfg = widget.config as unknown as Cfg;
  const k = cfg.known ?? {};
  const [val, setVal] = useState("");
  const { state, phrase, submit, reset } = useGrade(cfg.task_id, { lesson_run_id: lessonRunId, scene_id: sceneId });

  async function check() {
    if (!val.trim()) return;
    const ok = await submit(val.trim());
    if (ok) setTimeout(() => onCorrect?.(), 800);
    else onWrong?.();
  }

  const is3 = cfg.mode === "3";
  const words = cfg.words ?? ["A", "B", "C"];
  const findLabel = is3
    ? q3label(words, cfg.find)
    : ({ a: cfg.word_a, b: cfg.word_b, union: `${cfg.word_a} ИЛИ ${cfg.word_b}`, inter: `${cfg.word_a} И ${cfg.word_b}` } as Record<string, string | undefined>)[cfg.find] ?? cfg.find;

  const Answer = (
    <>
      {state === "correct" ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          className="text-center text-sm font-medium text-emerald-700 bg-emerald-50 rounded-xl px-4 py-2.5">
          <span className="mr-1">✓</span>{phrase || `Верно — ${val}`}
        </motion.div>
      ) : (
        <div className="flex gap-2">
          <input inputMode="numeric" value={val}
            onChange={(e) => { setVal(e.target.value.replace(/[^\d-]/g, "")); if (state === "wrong") reset(); }}
            onKeyDown={(e) => e.key === "Enter" && check()}
            placeholder="ответ"
            className={`flex-1 px-4 py-2.5 rounded-xl border-2 text-center text-lg focus:outline-none ${state === "wrong" ? "border-rose-300 bg-rose-50" : "border-surface-200 focus:border-brand-400"}`} />
          <button onClick={check} disabled={state === "loading" || !val.trim()}
            className="px-5 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600 disabled:opacity-40">{state === "loading" ? "…" : "→"}</button>
        </div>
      )}
      {state === "wrong" && (
        <p className="text-center text-sm text-rose-600">
          {phrase || "Попробуй ещё раз — посмотри на условие."}
        </p>
      )}
    </>
  );

  if (is3) {
    const rows = (["a", "b", "c", "ab", "ac", "bc", "abc", "u"] as const).filter((q) => k[q] != null || q === cfg.find);
    const A = words[0] ?? "A";
    const B = words[1] ?? "B";
    const C = words[2] ?? "C";
    const show3 = (key: string) => (k[key] == null ? "?" : String(k[key]));
    return (
      <div className="space-y-4">
        {cfg.oge_task_number && (
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-500/15 rounded-full px-3 py-1">ОГЭ · Задание №{cfg.oge_task_number}</div>
        )}
        <p className="text-xs text-surface-600">| — ИЛИ, &nbsp; & — И. По таблице запросов найди нужное число.</p>

        {/* 3-set Venn diagram */}
        <svg viewBox="0 0 320 220" className="w-full max-w-sm mx-auto">
          <circle cx="110" cy="85" r="70" fill="#4f72f5" fillOpacity="0.10" stroke="#4f72f5" strokeWidth="2" />
          <circle cx="210" cy="85" r="70" fill="#f59e0b" fillOpacity="0.10" stroke="#f59e0b" strokeWidth="2" />
          <circle cx="160" cy="165" r="70" fill="#10b981" fillOpacity="0.10" stroke="#10b981" strokeWidth="2" />

          <text x="70" y="30" textAnchor="middle" className="fill-brand-700 text-[13px] font-semibold">{A}</text>
          <text x="250" y="30" textAnchor="middle" className="fill-amber-700 text-[13px] font-semibold">{B}</text>
          <text x="160" y="210" textAnchor="middle" className="fill-emerald-700 text-[13px] font-semibold">{C}</text>

          <text x="75" y="85" textAnchor="middle" className="fill-surface-900 text-[14px] font-bold">{show3("a")}</text>
          <text x="245" y="85" textAnchor="middle" className="fill-surface-900 text-[14px] font-bold">{show3("b")}</text>
          <text x="160" y="185" textAnchor="middle" className="fill-surface-900 text-[14px] font-bold">{show3("c")}</text>

          <text x="135" y="75" textAnchor="middle" className="fill-surface-900 text-[13px] font-bold">{show3("ab")}</text>
          <text x="110" y="130" textAnchor="middle" className="fill-surface-900 text-[13px] font-bold">{show3("ac")}</text>
          <text x="210" y="130" textAnchor="middle" className="fill-surface-900 text-[13px] font-bold">{show3("bc")}</text>

          <text x="160" y="115" textAnchor="middle" className="fill-surface-900 text-[13px] font-bold">{show3("abc")}</text>
        </svg>

        <table className="w-full text-sm border-collapse">
          <thead><tr className="bg-surface-50"><th className="border border-surface-200 px-2 py-1 text-left">Запрос</th><th className="border border-surface-200 px-2 py-1">Найдено</th></tr></thead>
          <tbody>
            {rows.map((q) => (
              <tr key={q} className={q === cfg.find ? "bg-brand-500/10" : ""}>
                <td className="border border-surface-200 px-2 py-1">{q3label(words, q)}</td>
                <td className="border border-surface-200 px-2 py-1 text-center font-semibold">{q === cfg.find ? "?" : k[q]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-center text-sm font-medium text-surface-900">Сколько по запросу «{findLabel}»?</p>
        {Answer}
      </div>
    );
  }

  // 2-set Venn
  const show = (key: string) => (k[key] == null ? "?" : String(k[key]));
  return (
    <div className="space-y-4">
      {cfg.oge_task_number && (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-500/15 rounded-full px-3 py-1">ОГЭ · Задание №{cfg.oge_task_number}</div>
      )}
      <svg viewBox="0 0 320 180" className="w-full max-w-sm mx-auto">
        <circle cx="120" cy="95" r="72" fill="#4f72f5" fillOpacity="0.12" stroke="#4f72f5" strokeWidth="2" />
        <circle cx="200" cy="95" r="72" fill="#f59e0b" fillOpacity="0.12" stroke="#f59e0b" strokeWidth="2" />
        <text x="78" y="30" textAnchor="middle" className="fill-brand-700 text-[13px] font-semibold">{cfg.word_a}</text>
        <text x="242" y="30" textAnchor="middle" className="fill-amber-700 text-[13px] font-semibold">{cfg.word_b}</text>
        <text x="80" y="100" textAnchor="middle" className="fill-surface-900 text-[15px] font-bold">{show("a")}</text>
        <text x="240" y="100" textAnchor="middle" className="fill-surface-900 text-[15px] font-bold">{show("b")}</text>
        <text x="160" y="100" textAnchor="middle" className="fill-surface-900 text-[15px] font-bold">{show("inter")}</text>
      </svg>
      <p className="text-center text-sm text-surface-700">Всего ({cfg.word_a} ИЛИ {cfg.word_b}): <b className="text-surface-900">{show("union")}</b></p>
      <p className="text-center text-sm font-medium text-surface-900">Сколько страниц по запросу «{findLabel}»?</p>
      {Answer}
    </div>
  );
}
