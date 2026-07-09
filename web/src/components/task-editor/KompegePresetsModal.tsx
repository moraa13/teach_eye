import { useEffect, useMemo, useState } from "react";
import { kompegeApi, type KompegePreset } from "../../api";

/**
 * Модалка «Готовые задания c kompege.ru».
 *
 * Учитель в правой панели конструктора нажимает кнопку → модалка грузит корпус для текущего
 * `task_family` (через exam_task_number шаблона), даёт поиск + клик-выбор. На клик мы вызываем
 * `extractor` — он специфичен для каждого семейства и пытается вытащить значения слотов из
 * текста варианта. Если экстрактора нет, модалка просто показывает превью текста и ответ:
 * учитель списывает значения руками. Со временем экстракторы появятся для каждого №.
 */

export type SlotExtractor = (preset: KompegePreset) => Record<string, string>;

const _LITERAL_EXAMPLE_IPS = new Set([
  "111.22.3.44", "100.20.3.4", "100.10.3.4", "131.32.255.131", "231.32.255.131",
  "1.1.1.1", "69.22.3.44",
]);

/** Экстрактор слотов для №13 (`ege-network-mask`). Парсит IP узла, маску, тип вопроса и формат
 * ответа из стандартного шаблона kompege. Имитирует ту же логику, что мы используем при ручной
 * настройке: `255.x.x.x` → маска, первый не-литеральный IP → node_ip, ключевые слова → enum. */
export function extractNetworkMask(preset: KompegePreset): Record<string, string> {
  const text = preset.stem_text ?? "";
  const ips = Array.from(text.matchAll(/\b(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/g)).map((m) => m[1]);
  const mask = ips.find((ip) => ip.startsWith("255."));
  const nodeIp = ips.find((ip) => !ip.startsWith("255.") && !_LITERAL_EXAMPLE_IPS.has(ip));

  let questionKind = "наибольший_ip";
  const lower = text.toLowerCase();
  if (lower.includes("количество узлов") || lower.includes("количество адресов") || lower.includes("сколько в этой сети ip"))
    questionKind = "число_узлов";
  else if (lower.includes("широковещ"))
    questionKind = "broadcast";
  else if (lower.includes("адрес сети") && !lower.includes("задан"))
    questionKind = "адрес_сети";
  else if (lower.includes("наименьший"))
    questionKind = "наименьший_ip";

  let answerFormat = "без_разделителей";
  if (lower.includes("сумму числовых значений октетов") || lower.includes("сумму октетов"))
    answerFormat = "сумма_октетов";
  else if (lower.includes("только число"))
    answerFormat = "число";
  else if (lower.includes("количество единиц в маске"))
    answerFormat = "битов_в_маске";

  const out: Record<string, string> = { question_kind: questionKind, answer_format: answerFormat };
  if (mask) out.mask = mask;
  if (nodeIp) out.node_ip = nodeIp;
  return out;
}

/** Реестр экстракторов: ключ = `task_family` шаблона. Пусто = модалка работает только как
 * read-only-справочник, без авто-заполнения. */
export const PRESET_EXTRACTORS: Partial<Record<string, SlotExtractor>> = {
  "ege-network-mask": extractNetworkMask,
};

type Props = {
  taskNumber: number;
  taskFamily: string;
  open: boolean;
  onClose: () => void;
  /** Callback c вытащенными значениями слотов — родитель сам решает, какие применить. */
  onPick: (values: Record<string, string>, preset: KompegePreset) => void;
};

export default function KompegePresetsModal({ taskNumber, taskFamily, open, onClose, onPick }: Props) {
  const [presets, setPresets] = useState<KompegePreset[] | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const extractor = PRESET_EXTRACTORS[taskFamily];

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError("");
    kompegeApi
      .list(taskNumber)
      .then((rows) => setPresets(rows))
      .catch((e) => setError(e instanceof Error ? e.message : "Не удалось загрузить корпус"))
      .finally(() => setLoading(false));
  }, [open, taskNumber]);

  const filtered = useMemo(() => {
    if (!presets) return [];
    const q = query.trim().toLowerCase();
    if (!q) return presets;
    return presets.filter(
      (p) =>
        (p.label ?? "").toLowerCase().includes(q) ||
        (p.answer ?? "").toLowerCase().includes(q) ||
        (p.stem_text ?? "").toLowerCase().includes(q),
    );
  }, [presets, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="bg-surface-900 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-surface-700"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-700">
          <div>
            <p className="text-xs uppercase tracking-wide text-surface-400">Готовые задания c kompege.ru</p>
            <p className="font-semibold text-white">
              Задание №{taskNumber}
              {presets && (
                <span className="text-xs font-normal text-surface-400 ml-2">
                  {filtered.length} из {presets.length}
                </span>
              )}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-surface-400 hover:text-white text-2xl leading-none px-2"
            aria-label="Закрыть"
          >
            ×
          </button>
        </div>

        {/* Search */}
        <div className="px-5 py-3 border-b border-surface-700 bg-surface-800">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по тексту, ответу или метке…"
            className="w-full px-3 py-2 rounded-lg bg-surface-900 border border-surface-700 text-sm text-white placeholder:text-surface-500 focus:outline-none focus:border-brand-500"
          />
          {extractor ? (
            <p className="text-[11px] text-surface-400 mt-2">
              ✨ Клик по варианту — автозаполнит слоты учителя (IP, маска, что найти, формат ответа).
            </p>
          ) : (
            <p className="text-[11px] text-surface-400 mt-2">
              Для этого номера автозаполнения пока нет — открываем как справочник: списывай значения вручную.
            </p>
          )}
        </div>

        {/* List */}
        <div className="flex-1 overflow-auto px-5 py-3 space-y-2">
          {loading && <p className="text-sm text-surface-400">Загружаем корпус…</p>}
          {error && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}
          {!loading && !error && filtered.length === 0 && (
            <p className="text-sm text-surface-400">
              {presets && presets.length === 0
                ? "Корпус для этого номера ещё не спарсен. Запусти `python -m scripts.scrape_kompege --task " +
                  taskNumber +
                  "`."
                : "По запросу ничего не найдено."}
            </p>
          )}
          {filtered.map((preset) => (
            <button
              key={preset.external_id ?? preset.label ?? Math.random()}
              onClick={() => {
                const values = extractor ? extractor(preset) : {};
                onPick(values, preset);
                onClose();
              }}
              className="w-full text-left rounded-xl border border-surface-700 bg-surface-800/40 hover:border-brand-500 hover:bg-brand-500/10 transition-colors px-4 py-3 space-y-1"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-white truncate">
                  {preset.label || `№ ${preset.external_id}`}
                </p>
                <span className="text-[10px] uppercase tracking-wide text-surface-400 shrink-0">
                  {preset.difficulty || "—"}
                </span>
              </div>
              <p className="text-xs text-surface-300 line-clamp-3 whitespace-pre-line">
                {preset.stem_text}
              </p>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-surface-400">Ответ:</span>
                <code className="text-brand-400">{preset.answer || "—"}</code>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
