import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import type { WidgetProps } from "./types";
import { useGrade } from "./useGrade";
import { CELL_CLASSES, type CellState } from "./state";

type Cfg = {
  task_id: number;
  codes: Record<string, string>;
  direction: "decode" | "encode";
  message?: string;
  word?: string;
  oge_task_number?: number | null;
};

/**
 * Task 2 — code table. The student drags (or taps) tokens into the answer zone:
 *  - decode: drag letters → assemble the decoded word (message shown as prompt);
 *  - encode: drag bits → assemble the bit string (word shown as prompt).
 * The zone is yellow while filling and turns green when the server verifies the answer.
 */
export default function CodeTable({ widget, lessonRunId, sceneId, onCorrect, onWrong }: WidgetProps) {
  const cfg = widget.config as unknown as Cfg;
  const codes = cfg.codes ?? {};
  const direction = cfg.direction ?? "decode";
  const letters = useMemo(() => Object.keys(codes), [codes]);
  const palette = direction === "encode" ? ["0", "1"] : letters;

  const [placed, setPlaced] = useState<string[]>([]);
  const { state, phrase, submit, reset } = useGrade(cfg.task_id, {
    lesson_run_id: lessonRunId,
    scene_id: sceneId,
  });

  function append(tok: string) {
    if (state === "correct") return;
    if (state === "wrong") reset();
    setPlaced((p) => [...p, tok]);
  }
  function removeAt(i: number) {
    if (state === "correct") return;
    if (state === "wrong") reset();
    setPlaced((p) => p.filter((_, idx) => idx !== i));
  }

  async function check() {
    const ok = await submit(placed.join(""));
    if (ok) setTimeout(() => onCorrect?.(), 800);
    else onWrong?.();
  }

  const zoneState: CellState =
    state === "correct" ? "correct" : state === "wrong" ? "wrong" : placed.length ? "filled" : "empty";

  return (
    <div className="space-y-4">
      {cfg.oge_task_number && (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-50 rounded-full px-3 py-1">
          ОГЭ · Задание №{cfg.oge_task_number}
        </div>
      )}

      {/* Codes table */}
      <div className="rounded-xl border border-surface-200 overflow-x-auto">
        <table className="w-full text-sm text-center">
          <tbody>
            <tr className="bg-surface-50">
              {letters.map((l) => (
                <td key={l} className="px-3 py-1.5 font-bold border border-surface-200">{l}</td>
              ))}
            </tr>
            <tr>
              {letters.map((l) => (
                <td key={l} className="px-3 py-1.5 font-mono text-surface-700 border border-surface-200">{codes[l]}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {/* Prompt */}
      {direction === "decode" ? (
        <p className="text-sm text-surface-800">
          Расшифруй последовательность:{" "}
          <span className="font-mono text-base bg-surface-100 rounded px-1.5 py-0.5">{cfg.message}</span>
        </p>
      ) : (
        <p className="text-sm text-surface-800">
          Закодируй слово: <b className="text-base">{cfg.word}</b>
        </p>
      )}

      {/* Answer drop zone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const t = e.dataTransfer.getData("text/plain");
          if (t) append(t);
        }}
        className={`min-h-[54px] rounded-xl border-2 flex flex-wrap gap-1.5 items-center p-2 transition-colors ${CELL_CLASSES[zoneState]}`}
      >
        {placed.length === 0 && (
          <span className="text-xs px-1">Перетащи или нажми символы сюда…</span>
        )}
        {placed.map((t, i) => (
          <motion.button
            layout
            key={i}
            onClick={() => removeAt(i)}
            className="px-2.5 py-1 rounded-lg bg-white border border-surface-300 font-mono text-sm text-surface-900 hover:border-rose-300"
            title="Убрать"
          >
            {t}
          </motion.button>
        ))}
      </div>

      {/* Palette */}
      <div className="flex flex-wrap gap-2">
        {palette.map((tok) => (
          <button
            key={tok}
            draggable
            onDragStart={(e) => e.dataTransfer.setData("text/plain", tok)}
            onClick={() => append(tok)}
            className="px-3 py-2 rounded-xl border-2 border-surface-200 bg-white hover:border-brand-300 font-mono text-sm text-surface-900 cursor-grab active:cursor-grabbing"
          >
            {tok}
            {direction === "decode" && <span className="text-[11px] text-surface-500"> ({codes[tok]})</span>}
          </button>
        ))}
      </div>

      {/* Controls */}
      {state === "correct" ? (
        <div className="text-center text-sm font-medium text-emerald-700 bg-emerald-50 rounded-xl px-4 py-2.5">
          <span className="mr-1">✓</span>{phrase || "Верно"}
        </div>
      ) : (
        <div className="flex gap-2">
          <button
            onClick={check}
            disabled={state === "loading" || placed.length === 0}
            className="flex-1 py-2.5 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
          >
            {state === "loading" ? "Проверяем…" : "Проверить"}
          </button>
          <button
            onClick={() => { setPlaced([]); reset(); }}
            className="px-4 py-2.5 rounded-xl border border-surface-200 text-surface-700 hover:bg-surface-50 transition-colors"
          >
            Очистить
          </button>
        </div>
      )}
      {state === "wrong" && (
        <p className="text-center text-sm text-rose-600">{phrase || "Пока неверно — попробуй ещё."}</p>
      )}
    </div>
  );
}
