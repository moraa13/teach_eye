import { useEffect, useState } from "react";
import { egeFilesApi } from "../../api";
import type { EgeFileCondition } from "../../api";

type Props = {
  slotValues: Record<string, string>;
  onAnswerComputed: (answer: string | number) => void;
};

export default function FileGeneratorPanel({ slotValues, onAnswerComputed }: Props) {
  const [conditions, setConditions] = useState<EgeFileCondition[]>([]);
  const [conditionId, setConditionId] = useState<string>("");
  const [params, setParams] = useState<Record<string, string>>({});
  const [seed, setSeed] = useState<number>(42);
  const [result, setResult] = useState<{ answer: string | number; fileUrl: string; fileName: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    egeFilesApi.conditions().then((list) => {
      setConditions(list);
      if (list.length) {
        setConditionId(list[0].id);
        const init: Record<string, string> = {};
        for (const p of list[0].params) init[p.id] = String(p.default);
        setParams(init);
      }
    }).catch(() => { /* silent */ });
  }, []);

  const activeCondition = conditions.find((c) => c.id === conditionId);

  function pickCondition(id: string) {
    setConditionId(id);
    const c = conditions.find((x) => x.id === id);
    const init: Record<string, string> = {};
    for (const p of c?.params ?? []) init[p.id] = String(p.default);
    setParams(init);
    setResult(null);
  }

  async function handleGenerate() {
    setBusy(true); setError(null); setResult(null);
    try {
      const n = parseInt(slotValues.n_numbers || "10000", 10);
      const value_min = parseInt(slotValues.range_min || "-100000", 10);
      const value_max = parseInt(slotValues.range_max || "100000", 10);
      const fileName = slotValues.file_name || "17.txt";
      const paramsTyped: Record<string, unknown> = {};
      for (const p of activeCondition?.params ?? []) {
        const raw = params[p.id];
        paramsTyped[p.id] = p.type === "int" ? parseInt(raw, 10) : raw;
      }
      const r = await egeFilesApi.generate({
        n, value_min, value_max, seed,
        condition_id: conditionId,
        params: paramsTyped,
      });
      const blob = new Blob([r.file_text], { type: "text/plain" });
      const fileUrl = URL.createObjectURL(blob);
      setResult({ answer: r.answer, fileUrl, fileName });
      onAnswerComputed(r.answer);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Ошибка генерации");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-surface-200 bg-surface-50 px-3 py-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-surface-800">Генератор файла</p>
        <span className="text-[10px] text-surface-500">детерминированно по seed</span>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-[11px] text-surface-600 w-28 shrink-0">Условие</span>
        <select
          value={conditionId}
          onChange={(e) => pickCondition(e.target.value)}
          className="flex-1 text-xs border border-surface-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900"
        >
          {conditions.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
      </div>

      {activeCondition?.params.map((p) => (
        <div key={p.id} className="flex items-center gap-2">
          <span className="text-[11px] text-surface-600 w-28 shrink-0">{p.label}</span>
          <input
            type={p.type === "int" ? "number" : "text"}
            value={params[p.id] ?? ""}
            onChange={(e) => setParams({ ...params, [p.id]: e.target.value })}
            className="w-24 text-xs border border-surface-200 rounded-lg px-2 py-1.5 focus:outline-none focus:border-brand-400 text-surface-900"
          />
        </div>
      ))}

      <div className="flex items-center gap-2">
        <span className="text-[11px] text-surface-600 w-28 shrink-0">Seed</span>
        <input
          type="number"
          value={seed}
          onChange={(e) => setSeed(parseInt(e.target.value, 10) || 0)}
          className="w-24 text-xs border border-surface-200 rounded-lg px-2 py-1.5 focus:outline-none focus:border-brand-400 text-surface-900"
        />
      </div>

      <button
        onClick={handleGenerate}
        disabled={busy || !conditionId}
        className="w-full py-2 rounded-xl bg-brand-500 text-white text-xs font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
      >
        {busy ? "Генерируем…" : "Сгенерировать файл"}
      </button>

      {error && (
        <p className="text-[11px] text-rose-600 bg-rose-50 rounded-lg px-2 py-1.5">{error}</p>
      )}

      {result && (
        <div className="rounded-lg bg-white border border-emerald-200 px-3 py-2 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-surface-600">Ответ</span>
            <span className="text-sm font-bold text-emerald-700">{String(result.answer)}</span>
          </div>
          <a
            href={result.fileUrl}
            download={result.fileName}
            className="block text-center text-[11px] text-brand-600 hover:text-brand-700 underline"
          >
            ⬇ Скачать {result.fileName}
          </a>
        </div>
      )}
    </div>
  );
}
