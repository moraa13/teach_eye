import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import WidgetHost from "../../widgets/WidgetHost";
import { templateApi } from "../../api";
import type { TaskTemplate, TemplateSlot, TemplatePreview, GenerateResult } from "../../api";
import type { Widget } from "../../types";
import SpecialBuilder, { BUILDER_TYPES } from "../builders";
import TracePairsTable from "./TracePairsTable";
import FileGeneratorPanel from "./FileGeneratorPanel";
import TaskNumberRail from "./TaskNumberRail";

// ── anti-repeat random pick (no repeat until ~80% of the pool is used) ──────────
function useAntiRepeat() {
  const used = useRef<Record<string, string[]>>({});
  return (key: string, pool: string[]): string => {
    if (pool.length === 0) return "";
    let seen = used.current[key] ?? [];
    let avail = pool.filter((v) => !seen.includes(v));
    if (avail.length === 0 || seen.length >= Math.floor(pool.length * 0.8)) {
      seen = [];
      avail = pool.slice();
    }
    const v = avail[Math.floor(Math.random() * avail.length)];
    used.current[key] = [...seen, v];
    return v;
  };
}

function listOf(value: string | undefined): string[] {
  return (value ?? "").replace(/;/g, ",").split(",").map((s) => s.trim()).filter(Boolean);
}

/** Picks up to `count` words from a bank, each of a distinct length (task 1 needs unique lengths). */
function distinctLengthWords(bank: string[], count = 4): string[] {
  const byLen = new Map<number, string>();
  for (const w of [...bank].sort(() => Math.random() - 0.5)) {
    if (!byLen.has(w.length)) byLen.set(w.length, w);
    if (byLen.size >= count) break;
  }
  return [...byLen.values()];
}

type Props = {
  registerSave: (handler: (() => Promise<void>) | null) => void;
  /** Если задан — грузим только шаблоны этого трека (slug ExamTrack: "oge" | "ege" | …). */
  track?: string;
};

export default function OgeTab({ registerSave, track }: Props) {
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [active, setActive] = useState<TaskTemplate | null>(null);
  const [slotValues, setSlotValues] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<TemplatePreview | null>(null);
  const [saved, setSaved] = useState<GenerateResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pickRandom = useAntiRepeat();

  useEffect(() => {
    setActive(null);
    setSlotValues({});
    setSaved(null);
    templateApi
      .list(track ? { track } : undefined)
      .then(setTemplates)
      .catch(() => setTemplates([]));
  }, [track]);

  function selectTemplate(t: TaskTemplate) {
    setActive(t);
    setSaved(null);
    setError("");
    const init: Record<string, string> = {};
    for (const s of t.slots) {
      if (s.type !== "computed" && s.default != null) init[s.id] = String(s.default);
    }
    setSlotValues(init);
  }

  // Debounced text preview.
  useEffect(() => {
    if (!active) return;
    const id = setTimeout(() => {
      templateApi.preview(active.id, slotValues).then(setPreview).catch(() => {});
    }, 250);
    return () => clearTimeout(id);
  }, [active, slotValues]);

  function setSlot(id: string, value: string) {
    setSlotValues((p) => {
      const next: Record<string, string> = { ...p, [id]: value };
      // Task 1: changing the category rebuilds the whole word list (distinct lengths) to match it.
      if (id === "category" && active?.slots.some((s) => s.id === "word_list")) {
        const words = distinctLengthWords(categoryBank()[value] ?? []);
        if (words.length) {
          next.word_list = words.join(", ");
          next.erased_word = words[Math.floor(Math.random() * words.length)];
        }
      }
      return next;
    });
    setSaved(null);
  }

  function categoryBank(): Record<string, string[]> {
    const cat = active?.slots.find((s) => s.id === "category");
    return cat?.word_bank ?? {};
  }

  function randomize(slot: TemplateSlot) {
    if (slot.type === "enum" || slot.type === "preset") {
      setSlot(slot.id, pickRandom(slot.id, slot.options ?? []));
    } else if (slot.type === "int" && slot.range) {
      const [min, max] = slot.range;
      setSlot(slot.id, String(min + Math.floor(Math.random() * (max - min + 1))));
    } else if (slot.type === "list") {
      const words = distinctLengthWords(categoryBank()[slotValues["category"] ?? ""] ?? []);
      if (words.length) {
        const erased = words[Math.floor(Math.random() * words.length)];
        setSlotValues((p) => ({ ...p, [slot.id]: words.join(", "), erased_word: erased }));
        setSaved(null);
      }
    } else if (slot.type === "pick_from_slot") {
      const pool = listOf(slotValues[slot.source_slot ?? ""]);
      setSlot(slot.id, pickRandom(slot.id, pool));
    }
  }

  async function save() {
    if (!active) return;
    setSaving(true);
    setError("");
    try {
      const r = await templateApi.generate(active.id, slotValues, "", undefined);
      setSaved(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      setSaving(false);
    }
  }

  const doSave = useCallback(async () => {
    await save();
  }, [active, slotValues]);

  useEffect(() => {
    registerSave(active ? doSave : null);
    return () => registerSave(null);
  }, [registerSave, doSave, active]);

  const editableSlots = active?.slots.filter((s) => s.type !== "computed") ?? [];

  // Task 1 needs all words to be different lengths, else the erased word is ambiguous.
  const lengthWarning = useMemo(() => {
    if (!active?.slots.some((s) => s.id === "word_list")) return null;
    const groups = new Map<number, string[]>();
    for (const w of listOf(slotValues["word_list"])) {
      groups.set(w.length, [...(groups.get(w.length) ?? []), w]);
    }
    const clashes = [...groups.values()].filter((ws) => ws.length > 1);
    if (!clashes.length) return null;
    return clashes.map((ws) => `${ws.join(", ")} — ${ws[0].length} букв`).join("; ");
  }, [active, slotValues]);

  const previewWidget: Widget | null = useMemo(() => {
    if (!saved) return null;
    return {
      id: saved.task_id,
      widget_type: saved.widget.widget_type,
      title: saved.widget.title,
      config: saved.widget.config as unknown as Record<string, unknown>,
    };
  }, [saved]);

  const numberOf = (t: TaskTemplate, fallbackIdx: number) =>
    t.exam_task_number ?? t.oge_task_number ?? fallbackIdx + 1;

  return (
    <div className="flex h-full overflow-hidden">
      {/* Left: compact vertical task rail (1..N) */}
      <TaskNumberRail
        templates={templates}
        active={active}
        onSelect={selectTemplate}
        numberOf={numberOf}
      />

      {/* Middle: editor (title + slots + warnings + save) */}
      <div className="flex-[1.5] min-w-[480px] border-r border-surface-200 overflow-y-auto p-5 space-y-4">
        {!active ? (
          <p className="text-sm text-surface-600">Выбери номер задания слева, чтобы настроить условия.</p>
        ) : (
          <>
            <div>
              <p className="font-semibold text-surface-900 text-base leading-snug">{active.title}</p>
            </div>

            {/* Slot controls */}
            <div className="space-y-2.5">
              {editableSlots.map((slot) =>
                BUILDER_TYPES.has(slot.type) ? (
                  <div key={slot.id}>
                    <span className="text-xs text-surface-600">{slot.label}</span>
                    <SpecialBuilder
                      slot={slot}
                      value={slotValues[slot.id] ?? ""}
                      slotValues={slotValues}
                      onChange={(v) => setSlot(slot.id, v)}
                    />
                  </div>
                ) : (
                  <div key={slot.id} className="flex items-center gap-2">
                    <span className="text-xs text-surface-600 w-28 shrink-0">{slot.label}</span>
                    <div className="flex-1 min-w-0">
                      <SlotField slot={slot} value={slotValues[slot.id] ?? ""} slotValues={slotValues} onChange={(v) => setSlot(slot.id, v)} />
                    </div>
                    {slot.type !== "text" && slot.type !== "codes" && (
                      <button
                        onClick={() => randomize(slot)}
                        title="Случайно"
                        className="shrink-0 w-8 h-8 rounded-lg border border-surface-200 hover:border-brand-400 hover:bg-brand-500/15 transition-colors"
                      >
                        🎲
                      </button>
                    )}
                  </div>
                ),
              )}
            </div>

            {/* Ambiguity guard (task 1) */}
            {lengthWarning && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                ⚠️ Слова должны быть разной длины — иначе ответ неоднозначен. Совпадают: {lengthWarning}.
              </div>
            )}

            {/* File generator (EGE №17/25/26/27) */}
            {active.task_family === "ege-file-tuples" && (
              <FileGeneratorPanel
                slotValues={slotValues}
                onAnswerComputed={(ans) => setSlot("expected_answer", String(ans))}
              />
            )}

            {/* Trace pairs table (task 6) */}
            {active.oge_task_number === 6 && (
              <div className="rounded-xl border border-surface-200 p-3 bg-white">
                <TracePairsTable
                  onSelect={(traceJson) => {
                    setSlot("trace_json", traceJson);
                  }}
                />
              </div>
            )}

            {error && <p className="text-sm text-rose-600">{error}</p>}

            <button
              onClick={save}
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
            >
              {saving ? "Сохраняем…" : saved ? "Сохранено ✓ — обновить" : "Сохранить в банк"}
            </button>
          </>
        )}
      </div>

      {/* Right: preview (text before save, playable widget after) */}
      <div className="flex-1 min-w-[360px] overflow-y-auto p-6 bg-surface-50">
        {previewWidget ? (
          <motion.div
            key={previewWidget.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-lg mx-auto bg-white rounded-2xl border border-surface-200 shadow-card p-6"
          >
            <p className="text-xs text-surface-500 mb-4">Так задание увидит ученик — можно поиграть для проверки:</p>
            <WidgetHost widget={previewWidget} mode="preview" />
          </motion.div>
        ) : preview && active ? (
          <TaskPreviewCard preview={preview} active={active} />
        ) : (
          <div className="h-full flex items-center justify-center text-center text-surface-500">
            <div>
              <p className="text-4xl mb-2">🧩</p>
              <p className="text-sm">Настрой условия слева и нажми «Сохранить в банк» —<br />здесь появится играбельный виджет.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Inline preview card (shown before save) ─────────────────────────────────────

function TaskPreviewCard({
  preview,
  active,
}: {
  preview: TemplatePreview;
  active: TaskTemplate;
}) {
  const isTextVolume = active.task_family === "text-volume";
  const words = isTextVolume
    ? (preview.resolved_slots?.word_list ?? "")
        .split(",")
        .map((w) => w.trim())
        .filter(Boolean)
    : [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-lg mx-auto bg-white rounded-2xl border border-surface-200 shadow-card p-6 space-y-5"
    >
      <p className="text-xs text-surface-500">Предпросмотр — так ученик увидит задание:</p>

      {active.oge_task_number && (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-500/15 rounded-full px-3 py-1">
          ОГЭ · Задание №{active.oge_task_number}
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm text-surface-800 leading-relaxed whitespace-pre-line">{preview.stem}</p>
        {preview.question && (
          <p className="text-sm font-medium text-surface-900 italic">{preview.question}</p>
        )}
      </div>

      {isTextVolume && words.length > 0 && (
        <div className="space-y-2">
          <div className="h-px bg-surface-100" />
          <p className="text-xs text-surface-500 uppercase tracking-wide">Список слов</p>
          <div className="flex flex-wrap gap-2">
            {words.map((w) => (
              <span
                key={w}
                className="px-4 py-2 rounded-xl border-2 border-surface-200 bg-white text-base font-semibold text-surface-900"
              >
                {w}
              </span>
            ))}
          </div>
        </div>
      )}

      {preview.answer_format && (
        <p className="text-xs text-surface-500">
          Формат ответа: <span className="font-medium text-surface-700">{preview.answer_format}</span>
        </p>
      )}
    </motion.div>
  );
}

// ── Slot field control ──────────────────────────────────────────────────────────
function SlotField({
  slot,
  value,
  slotValues,
  onChange,
}: {
  slot: TemplateSlot;
  value: string;
  slotValues: Record<string, string>;
  onChange: (v: string) => void;
}) {
  const cls = "w-full text-sm border border-surface-200 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900";

  if (slot.type === "enum" || slot.type === "preset") {
    return (
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cls}>
        {(slot.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }
  if (slot.type === "pick_from_slot") {
    const opts = listOf(slotValues[slot.source_slot ?? ""]);
    return (
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cls}>
        {opts.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }
  if (slot.type === "int") {
    const [min, max] = slot.range ?? [0, 999];
    return (
      <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(e.target.value)} className={cls} />
    );
  }
  // list / text / codes → free text
  return <input type="text" value={value} onChange={(e) => onChange(e.target.value)} className={cls} placeholder={slot.type === "codes" ? "А:0, Б:10, …" : ""} />;
}
