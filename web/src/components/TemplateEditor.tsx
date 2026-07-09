/**
 * TemplateEditor — parametric OGE task builder.
 *
 * Shows the rendered task text with clickable slot badges. Teacher clicks a slot →
 * picks a new value → text updates live. "+" button adds extra_text.
 * "Добавить в урок" generates the variant and adds it to the selected lesson.
 */

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { templateApi, bankApi } from "../api";
import type { TaskTemplate, TemplateSlot, TemplatePreview, GenerateResult } from "../api";
import FileGeneratorPanel from "./task-editor/FileGeneratorPanel";

const DIFF_COLOR: Record<string, string> = {
  easy:   "bg-emerald-50 text-emerald-700 border-emerald-200",
  medium: "bg-amber-50 text-amber-700 border-amber-200",
  hard:   "bg-rose-50 text-rose-700 border-rose-200",
};
const DIFF_LABEL: Record<string, string> = {
  easy: "Лёгкое", medium: "Среднее", hard: "Сложное",
};

// ── Slot picker popup ─────────────────────────────────────────────────────────

function SlotPickerPopup({
  slot,
  currentValue,
  resolvedSlots,
  onPick,
  onClose,
}: {
  slot: TemplateSlot;
  currentValue: string;
  resolvedSlots: Record<string, string>;
  onPick: (value: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  let options: string[] = [];
  if (slot.type === "enum" || slot.type === "preset") {
    options = slot.options ?? [];
  } else if (slot.type === "word_from_slot" && slot.word_bank) {
    const sourceVal = resolvedSlots[slot.source_slot ?? ""] ?? "";
    options = slot.word_bank[sourceVal] ?? [];
  } else if (slot.type === "int" && slot.range) {
    const [min, max] = slot.range;
    options = Array.from({ length: Math.min(max - min + 1, 20) }, (_, i) => String(min + i));
  }

  return (
    <div
      ref={ref}
      className="absolute z-50 top-full left-0 mt-1 bg-white border border-surface-200 rounded-xl shadow-xl min-w-[180px] max-h-64 overflow-y-auto py-1"
    >
      {options.length === 0 && (
        <p className="text-xs text-surface-500 px-3 py-2">Нет вариантов</p>
      )}
      {options.map((opt) => (
        <button
          key={opt}
          onClick={() => { onPick(opt); onClose(); }}
          className={`w-full text-left text-xs px-3 py-1.5 hover:bg-brand-500/15 hover:text-brand-700 transition-colors ${
            opt === currentValue ? "bg-brand-500/15 text-brand-700 font-medium" : "text-surface-800"
          }`}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}

// ── Rendered text with slot badges ────────────────────────────────────────────

function RenderedText({
  stem,
  question,
  slots,
  slotValues,
  resolvedSlots,
  onSlotChange,
}: {
  stem: string;
  question: string;
  slots: TemplateSlot[];
  slotValues: Record<string, string>;
  resolvedSlots: Record<string, string>;
  onSlotChange: (id: string, value: string) => void;
}) {
  const [openSlot, setOpenSlot] = useState<string | null>(null);
  const editableSlots = slots.filter((s) => s.type !== "computed");

  // Replace resolved slot values with clickable badges in the text.
  // Strategy: render stem as a sequence of text/badge segments.
  function renderWithBadges(text: string) {
    // Build sorted list of (startIdx, endIdx, slot) for each editable slot value in the text
    const segments: Array<{ start: number; end: number; slot: TemplateSlot; value: string }> = [];
    for (const slot of editableSlots) {
      const val = resolvedSlots[slot.id] ?? slotValues[slot.id] ?? "";
      if (!val) continue;
      let idx = 0;
      while (true) {
        const pos = text.indexOf(val, idx);
        if (pos === -1) break;
        segments.push({ start: pos, end: pos + val.length, slot, value: val });
        idx = pos + val.length;
      }
    }
    segments.sort((a, b) => a.start - b.start);

    // De-overlap: keep first occurrence of each slot id
    const seen = new Set<string>();
    const deduped = segments.filter((s) => {
      if (seen.has(s.slot.id)) return false;
      seen.add(s.slot.id);
      return true;
    });
    deduped.sort((a, b) => a.start - b.start);

    const parts: React.ReactNode[] = [];
    let cursor = 0;
    for (const seg of deduped) {
      if (seg.start > cursor) parts.push(text.slice(cursor, seg.start));
      const slotId = seg.slot.id;
      parts.push(
        <span key={slotId} className="relative inline-block">
          <button
            onClick={() => setOpenSlot(openSlot === slotId ? null : slotId)}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-brand-500/25 text-brand-700 text-[13px] font-medium border border-brand-300 hover:bg-brand-200 transition-colors leading-snug"
          >
            {seg.value}
            <span className="text-brand-400 text-[10px]">▾</span>
          </button>
          <AnimatePresence>
            {openSlot === slotId && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
              >
                <SlotPickerPopup
                  slot={seg.slot}
                  currentValue={slotValues[slotId] ?? seg.value}
                  resolvedSlots={resolvedSlots}
                  onPick={(v) => onSlotChange(slotId, v)}
                  onClose={() => setOpenSlot(null)}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </span>,
      );
      cursor = seg.end;
    }
    if (cursor < text.length) parts.push(text.slice(cursor));
    return parts;
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-surface-900 leading-relaxed">
        {renderWithBadges(stem)}
      </p>
      {question && (
        <p className="text-sm font-medium text-surface-800 italic">{question}</p>
      )}
    </div>
  );
}

// ── Main TemplateEditor component ─────────────────────────────────────────────

type Props = {
  template: TaskTemplate;
  lessonId?: number | null;
  lessonTitle?: string;
  onAdded?: (result: GenerateResult) => void;
  onClose?: () => void;
};

export default function TemplateEditor({ template, lessonId, lessonTitle, onAdded, onClose }: Props) {
  // Initialize slot values from defaults
  const initSlots = () => {
    const init: Record<string, string> = {};
    for (const s of template.slots) {
      if (s.type !== "computed" && s.default != null) {
        init[s.id] = String(s.default);
      }
    }
    return init;
  };

  const [slotValues, setSlotValues]     = useState<Record<string, string>>(initSlots);
  const [extraText, setExtraText]       = useState("");
  const [showExtra, setShowExtra]       = useState(false);
  const [preview, setPreview]           = useState<TemplatePreview | null>(null);
  const [previewLoad, setPreviewLoad]   = useState(false);
  const [generating, setGenerating]     = useState(false);
  const [result, setResult]             = useState<GenerateResult | null>(null);
  const [genError, setGenError]         = useState<string | null>(null);
  const [publishing, setPublishing]     = useState(false);
  const [published, setPublished]       = useState(false);

  // Debounced preview fetch
  useEffect(() => {
    const id = setTimeout(fetchPreview, 250);
    return () => clearTimeout(id);
  }, [slotValues, extraText, template.id]);

  async function fetchPreview() {
    setPreviewLoad(true);
    try {
      const p = await templateApi.preview(template.id, slotValues, extraText);
      setPreview(p);
    } catch { /* ignore preview errors */ }
    finally { setPreviewLoad(false); }
  }

  function handleSlotChange(id: string, value: string) {
    setSlotValues((prev) => {
      const next = { ...prev, [id]: value };
      // Reset dependent word_from_slot when source changes
      for (const s of template.slots) {
        if (s.type === "word_from_slot" && s.source_slot === id) {
          const bank = s.word_bank?.[value] ?? [];
          next[s.id] = bank[0] ?? "";
        }
      }
      return next;
    });
    setResult(null);
    setPublished(false);
  }

  async function handlePublishToLibrary() {
    if (!result) return;
    setPublishing(true);
    try {
      await bankApi.publishTask(result.task_id);
      setPublished(true);
    } catch {
      // silent
    } finally {
      setPublishing(false);
    }
  }

  async function handleGenerate() {
    setGenerating(true);
    setGenError(null);
    try {
      const r = await templateApi.generate(
        template.id, slotValues, extraText, lessonId ?? undefined,
      );
      setResult(r);
      onAdded?.(r);
    } catch (e: unknown) {
      setGenError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setGenerating(false);
    }
  }

  const resolvedSlots = preview?.resolved_slots ?? {};
  const renderedStem  = preview?.stem ?? "";
  const question      = preview?.question ?? template.question;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-surface-100 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-bold text-brand-500 bg-brand-500/15 rounded px-1.5 py-0.5 shrink-0">
            №{template.oge_task_number}
          </span>
          <span className={`text-[11px] border rounded px-1.5 py-0.5 shrink-0 ${DIFF_COLOR[template.difficulty] ?? ""}`}>
            {DIFF_LABEL[template.difficulty] ?? template.difficulty}
          </span>
          <p className="text-xs font-semibold text-surface-900 truncate">{template.title}</p>
        </div>
        {onClose && (
          <button onClick={onClose} className="text-surface-500 hover:text-surface-900 shrink-0 ml-2">✕</button>
        )}
      </div>

      {/* Preview area */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">

        {/* Live-rendered task text */}
        <div className={`transition-opacity ${previewLoad ? "opacity-60" : "opacity-100"}`}>
          {renderedStem ? (
            <RenderedText
              stem={renderedStem}
              question={question}
              slots={template.slots}
              slotValues={slotValues}
              resolvedSlots={resolvedSlots}
              onSlotChange={handleSlotChange}
            />
          ) : (
            <div className="flex justify-center py-6">
              <div className="w-5 h-5 border-2 border-brand-300 border-t-brand-500 rounded-full animate-spin" />
            </div>
          )}
        </div>

        {/* Slot pickers — fallback explicit controls */}
        <div className="space-y-2">
          {template.slots
            .filter((s) => s.type !== "computed")
            .map((slot) => (
              <SlotControl
                key={slot.id}
                slot={slot}
                value={slotValues[slot.id] ?? ""}
                resolvedSlots={resolvedSlots}
                onChange={(v) => handleSlotChange(slot.id, v)}
              />
            ))}
        </div>

        {/* File generator (only for ege-file-tuples family) */}
        {template.task_family === "ege-file-tuples" && (
          <FileGeneratorPanel
            slotValues={slotValues}
            onAnswerComputed={(ans) => handleSlotChange("expected_answer", String(ans))}
          />
        )}

        {/* Extra text (+) */}
        <div>
          {!showExtra ? (
            <button
              onClick={() => setShowExtra(true)}
              className="flex items-center gap-1.5 text-xs text-surface-600 hover:text-brand-600 transition-colors"
            >
              <span className="w-5 h-5 rounded-full border border-surface-300 flex items-center justify-center text-[11px] font-bold hover:border-brand-400">+</span>
              Добавить условие
            </button>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-surface-700">Дополнительное условие</p>
                <button
                  onClick={() => { setShowExtra(false); setExtraText(""); }}
                  className="text-[11px] text-surface-500 hover:text-rose-500"
                >
                  Убрать
                </button>
              </div>
              <textarea
                value={extraText}
                onChange={(e) => setExtraText(e.target.value)}
                placeholder="Дополнительный текст к задаче (не влияет на ответ)…"
                rows={3}
                className="w-full border border-surface-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-brand-400 text-surface-900 resize-none"
              />
            </div>
          )}
        </div>

        {/* Result banner */}
        <AnimatePresence>
          {result && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-2"
            >
              <div className={`rounded-xl px-3 py-2.5 text-xs font-medium ${
                result.already_in_lesson
                  ? "bg-amber-50 text-amber-700 border border-amber-200"
                  : "bg-emerald-50 text-emerald-700 border border-emerald-200"
              }`}>
                {result.already_in_lesson
                  ? "Это задание уже добавлено в урок"
                  : `Задание добавлено в урок${lessonTitle ? ` «${lessonTitle}»` : ""}!`}
              </div>
              {!published ? (
                <button
                  onClick={handlePublishToLibrary}
                  disabled={publishing}
                  className="w-full py-2 rounded-xl border border-brand-300 text-brand-600 text-xs font-medium hover:bg-brand-500/15 disabled:opacity-40 transition-colors"
                >
                  {publishing ? "Сохраняем…" : "📚 Сохранить в библиотеку"}
                </button>
              ) : (
                <div className="rounded-xl px-3 py-2 text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 text-center">
                  ✓ Добавлено в библиотеку
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {genError && (
          <p className="text-xs text-rose-600 bg-rose-50 rounded-lg px-3 py-2">{genError}</p>
        )}
      </div>

      {/* Footer */}
      <div className="shrink-0 px-4 py-3 border-t border-surface-100 space-y-2">
        <button
          onClick={handleGenerate}
          disabled={generating || !lessonId}
          className="w-full py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
        >
          {generating
            ? "Создаём…"
            : result?.already_in_lesson
            ? "Уже добавлено"
            : lessonId
            ? "Добавить в урок"
            : "Выбери урок в библиотеке"}
        </button>
        {!lessonId && (
          <p className="text-[11px] text-surface-500 text-center">
            Открой библиотеку → Уроки → выбери урок, затем вернись сюда
          </p>
        )}
      </div>
    </div>
  );
}

// ── Explicit slot control (visible below the rendered text) ───────────────────

function SlotControl({
  slot,
  value,
  resolvedSlots,
  onChange,
}: {
  slot: TemplateSlot;
  value: string;
  resolvedSlots: Record<string, string>;
  onChange: (v: string) => void;
}) {
  if (slot.type === "enum" || slot.type === "preset") {
    return (
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-surface-600 w-28 shrink-0">{slot.label}</span>
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 text-xs border border-surface-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900"
        >
          {(slot.options ?? []).map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
      </div>
    );
  }

  if (slot.type === "word_from_slot") {
    const sourceVal = resolvedSlots[slot.source_slot ?? ""] ?? value;
    const bank = slot.word_bank?.[sourceVal] ?? [];
    return (
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-surface-600 w-28 shrink-0">{slot.label}</span>
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 text-xs border border-surface-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900"
        >
          {bank.map((w) => <option key={w} value={w}>{w}</option>)}
        </select>
      </div>
    );
  }

  if (slot.type === "int" && slot.range) {
    const [min, max] = slot.range;
    return (
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-surface-600 w-28 shrink-0">{slot.label}</span>
        <input
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-20 text-xs border border-surface-200 rounded-lg px-2 py-1.5 focus:outline-none focus:border-brand-400 text-surface-900"
        />
      </div>
    );
  }

  if (slot.type === "pick_from_slot") {
    const opts = (resolvedSlots[slot.source_slot ?? ""] ?? "")
      .split(",").map((s) => s.trim()).filter(Boolean);
    return (
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-surface-600 w-28 shrink-0">{slot.label}</span>
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 text-xs border border-surface-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900"
        >
          {opts.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
    );
  }

  // FileGeneratorPanel is declared below; SlotControl falls through to text.
  if (slot.type === "text" || slot.type === "list" || slot.type === "codes") {
    return (
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-surface-600 w-28 shrink-0">{slot.label}</span>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={slot.type === "codes" ? "А:0, Б:10, …" : ""}
          className="flex-1 text-xs border border-surface-200 rounded-lg px-2 py-1.5 focus:outline-none focus:border-brand-400 text-surface-900"
        />
      </div>
    );
  }

  return null;
}
