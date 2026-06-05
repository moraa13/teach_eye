import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import TeacherLayout from "../../components/TeacherLayout";
import WidgetHost from "../../widgets/WidgetHost";
import { templateApi } from "../../api";
import type { TaskTemplate, TemplateSlot, TemplatePreview, GenerateResult } from "../../api";
import type { Widget } from "../../types";
import SpecialBuilder, { BUILDER_TYPES } from "../../components/builders";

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

export default function TaskEditor() {
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [active, setActive] = useState<TaskTemplate | null>(null);
  const [slotValues, setSlotValues] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<TemplatePreview | null>(null);
  const [saved, setSaved] = useState<GenerateResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pickRandom = useAntiRepeat();

  useEffect(() => {
    templateApi.list().then(setTemplates).catch(() => {});
  }, []);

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

  return (
    <TeacherLayout title="Конструктор заданий">
      <div className="flex h-full overflow-hidden">
        {/* Left: task picker + config */}
        <div className="w-[420px] shrink-0 border-r border-surface-200 overflow-auto p-5 space-y-4">
          {/* Task number picker */}
          <div className="flex flex-wrap gap-1.5">
            {templates.map((t) => (
              <button
                key={t.id}
                onClick={() => selectTemplate(t)}
                className={`w-9 h-9 rounded-lg text-sm font-bold transition-colors ${
                  active?.id === t.id
                    ? "bg-brand-500 text-white"
                    : "bg-surface-100 text-surface-700 hover:bg-brand-50 hover:text-brand-600"
                }`}
                title={t.title}
              >
                {t.oge_task_number}
              </button>
            ))}
          </div>

          {!active ? (
            <p className="text-sm text-surface-600 pt-4">Выбери номер задания, чтобы настроить условия.</p>
          ) : (
            <>
              <div>
                <p className="text-xs uppercase tracking-wide text-surface-500">Задание №{active.oge_task_number}</p>
                <p className="font-semibold text-surface-900">{active.title}</p>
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
                          className="shrink-0 w-8 h-8 rounded-lg border border-surface-200 hover:border-brand-400 hover:bg-brand-50 transition-colors"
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

              {/* Text preview */}
              {preview && (
                <div className="rounded-xl bg-surface-50 border border-surface-200 p-3">
                  <p className="text-[11px] uppercase tracking-wide text-surface-500 mb-1">Условие</p>
                  <p className="text-sm text-surface-800 whitespace-pre-line leading-relaxed">{preview.stem}</p>
                  {preview.question && <p className="text-sm font-medium text-surface-700 italic mt-1">{preview.question}</p>}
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

        {/* Right: live widget preview (playable) */}
        <div className="flex-1 overflow-auto p-6 bg-surface-50">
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
    </TeacherLayout>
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
