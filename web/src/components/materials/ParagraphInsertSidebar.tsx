import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { materialsApi, type Material, type MaterialSection, type MaterialChunk } from "../../api";
import type { BankTask } from "../../types";
import { CANVAS_W, NODE_START_X } from "../lesson/sceneLayout";

// Канонические дефолтные ширины блоков, по которым считаем правый и центральный layout.
// Должны совпадать с тем, что StudentSession/PreviewArea ожидают по умолчанию.
const TEXT_BLOCK_W = 560;
const IMAGE_BLOCK_W = 480;
const TASK_BLOCK_W = 320;
const RIGHT_PADDING = NODE_START_X;

function widthForChunk(c: MaterialChunk): number {
  if (c.chunk_type === "image") return IMAGE_BLOCK_W;
  if (c.chunk_type === "task_ref") return TASK_BLOCK_W;
  if (c.chunk_type === "table" || c.chunk_type === "code") return TEXT_BLOCK_W;
  return TEXT_BLOCK_W;
}

function xForLayout(layout: MaterialChunk["layout_hint"], blockW: number): number {
  if (layout === "center") return Math.max(NODE_START_X, Math.round((CANVAS_W - blockW) / 2));
  if (layout === "right") return Math.max(NODE_START_X, CANVAS_W - blockW - RIGHT_PADDING);
  return NODE_START_X;
}

export type InsertedTextStyle = "plain" | "info" | "warning" | "success";

export type ParagraphChunkInsertion =
  | { kind: "text"; x: number; text: string; variant: "heading" | "paragraph"; style: InsertedTextStyle; width: number }
  | { kind: "image"; x: number; url: string; caption: string; width: number }
  | { kind: "task"; x: number; task: BankTask }
  | { kind: "table"; x: number; headers: string[]; rows: string[][]; caption: string; variant: "data" | "code-trace"; width: number }
  | { kind: "code"; x: number; code: string; lang: string; caption: string; width: number };

type Props = {
  open: boolean;
  onClose: () => void;
  /** Возвращает Y, на которую сесть следующему блоку (низ канваса + GAP). Берётся из TeacherBoard. */
  onInsert: (
    insertion: ParagraphChunkInsertion,
    /** Стабильный id чанка из материала — на случай если родитель хочет дедуплицировать вставки. */
    chunkId: number,
  ) => void;
};

const LAYOUT_ARROW: Record<MaterialChunk["layout_hint"], string> = {
  left: "←",
  center: "●",
  right: "→",
};

const CHUNK_TYPE_LABELS: Record<string, string> = {
  text: "Текст",
  definition: "Определение",
  example: "Пример",
  image: "Картинка",
  task_ref: "Задача",
  table: "Таблица",
  code: "Код",
};

function textBodyForChunk(c: MaterialChunk): string {
  if (c.chunk_type === "example") return `Пример. ${c.text_content ?? ""}`;
  return c.text_content ?? "";
}

function styleForChunk(c: MaterialChunk): InsertedTextStyle {
  if (c.chunk_type === "definition") return "info";
  return "plain";
}

function buildInsertion(c: MaterialChunk, isFirstTextOfSection: boolean): ParagraphChunkInsertion | null {
  const blockW = widthForChunk(c);
  const x = xForLayout(c.layout_hint, blockW);
  if (c.chunk_type === "image") {
    if (!c.image_id) return null;
    return { kind: "image", x, url: `/uploads/image/${c.image_id}`, caption: c.caption ?? "", width: blockW };
  }
  if (c.chunk_type === "task_ref") {
    if (!c.task) return null;
    // BankTask на канвасе хранит ровно те же поля сводки, что приходят с сервера в chunk.task —
    // богаче, чем «summary», нам не нужно (задание оживёт через task_id при запуске урока).
    const task = c.task as unknown as BankTask;
    return { kind: "task", x, task };
  }
  if (c.chunk_type === "table") {
    const t = c.table;
    if (!t || !t.rows.length) return null;
    return {
      kind: "table", x,
      headers: t.headers ?? [], rows: t.rows,
      caption: c.caption ?? "",
      variant: t.variant ?? "data",
      width: blockW,
    };
  }
  if (c.chunk_type === "code") {
    const cd = c.code;
    if (!cd || !cd.code) return null;
    return { kind: "code", x, code: cd.code, lang: cd.lang ?? "", caption: c.caption ?? "", width: blockW };
  }
  return {
    kind: "text",
    x,
    text: textBodyForChunk(c),
    variant: isFirstTextOfSection ? "heading" : "paragraph",
    style: styleForChunk(c),
    width: blockW,
  };
}

export default function ParagraphInsertSidebar({ open, onClose, onInsert }: Props) {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [selectedMaterial, setSelectedMaterial] = useState<Material | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<number | null>(null);
  const [chunks, setChunks] = useState<MaterialChunk[]>([]);
  const [usedChunkIds, setUsedChunkIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    materialsApi.list()
      .then((rows) => {
        setMaterials(rows);
        if (rows.length && !selectedMaterial) setSelectedMaterial(rows[0]);
      })
      .catch(() => { /* ignore */ });
    // selectedMaterial intentionally NOT in deps — мы хотим только начальный авто-выбор.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!selectedMaterial) return;
    let cancelled = false;
    materialsApi.get(selectedMaterial.id)
      .then((m) => {
        if (cancelled) return;
        setSelectedMaterial(m);
        const firstSection = m.sections?.[0]?.id ?? null;
        setSelectedSectionId(firstSection);
      })
      .catch(() => { /* ignore */ });
    return () => { cancelled = true; };
  }, [selectedMaterial?.id]);

  useEffect(() => {
    if (selectedSectionId == null) { setChunks([]); return; }
    setLoading(true);
    let cancelled = false;
    materialsApi.listChunks(selectedSectionId)
      .then((rows) => { if (!cancelled) setChunks(rows); })
      .catch(() => { if (!cancelled) setChunks([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [selectedSectionId]);

  // Список «первого text-чанка» — чтобы он стал heading, а остальные тексты в этом параграфе — paragraph.
  // (Совпадает с эвристикой `lessonAssembly.buildSceneBlob` — там тоже первый текст становится заголовком.)
  const firstTextChunkId = useMemo(() => {
    const first = chunks.find((c) => c.chunk_type === "text" || c.chunk_type === "definition" || c.chunk_type === "example");
    return first?.id ?? null;
  }, [chunks]);

  const handleInsert = useCallback((c: MaterialChunk) => {
    const insertion = buildInsertion(c, c.id === firstTextChunkId);
    if (!insertion) return;
    onInsert(insertion, c.id);
    setUsedChunkIds((prev) => {
      const next = new Set(prev);
      next.add(c.id);
      return next;
    });
  }, [firstTextChunkId, onInsert]);

  const handleInsertAll = useCallback(() => {
    for (const c of chunks) {
      const insertion = buildInsertion(c, c.id === firstTextChunkId);
      if (!insertion) continue;
      onInsert(insertion, c.id);
    }
    setUsedChunkIds(new Set(chunks.map((c) => c.id)));
  }, [chunks, firstTextChunkId, onInsert]);

  // Сбрасываем галочки при смене параграфа — это другой набор чанков.
  useEffect(() => { setUsedChunkIds(new Set()); }, [selectedSectionId]);

  if (!open) return null;

  return (
    <motion.aside
      initial={{ x: 320, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 320, opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="absolute top-0 right-0 bottom-0 w-[360px] bg-surface-50 border-l border-surface-200 shadow-xl z-40 flex flex-col"
    >
      <header className="p-3 border-b border-surface-200 flex items-center justify-between shrink-0">
        <div>
          <p className="text-sm font-semibold text-surface-900">Учебник</p>
          <p className="text-[11px] text-surface-500">
            Клик по чанку — вставит в текущую сцену в книжной позиции
          </p>
        </div>
        <button
          onClick={onClose}
          className="text-[11px] text-surface-400 hover:text-surface-700 px-2 py-1 rounded hover:bg-surface-100"
        >
          ✕
        </button>
      </header>

      <div className="p-3 space-y-2 border-b border-surface-200 shrink-0">
        <label className="block">
          <span className="text-[11px] text-surface-500">Книга</span>
          <select
            value={selectedMaterial?.id ?? ""}
            onChange={(e) => {
              const id = Number(e.target.value);
              const m = materials.find((m) => m.id === id) ?? null;
              setSelectedMaterial(m);
            }}
            className="w-full mt-0.5 text-sm px-2 py-1.5 rounded border border-surface-200 bg-surface-50"
          >
            {materials.length === 0 && <option value="">— нет материалов —</option>}
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.grade ? `[${m.grade}] ` : ""}{m.title}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] text-surface-500">Параграф</span>
          <select
            value={selectedSectionId ?? ""}
            onChange={(e) => setSelectedSectionId(Number(e.target.value) || null)}
            className="w-full mt-0.5 text-sm px-2 py-1.5 rounded border border-surface-200 bg-surface-50"
            disabled={!selectedMaterial}
          >
            {(selectedMaterial?.sections ?? []).length === 0 && <option value="">— нет параграфов —</option>}
            {(selectedMaterial?.sections ?? []).map((s: MaterialSection) => (
              <option key={s.id} value={s.id}>
                {s.number ? `${s.number} — ` : ""}{s.title}
              </option>
            ))}
          </select>
        </label>

        <button
          onClick={handleInsertAll}
          disabled={chunks.length === 0}
          className="w-full text-xs px-3 py-1.5 rounded-lg border border-brand-300 bg-brand-500/15 text-brand-700 hover:bg-brand-500/25 disabled:opacity-40 transition-colors"
        >
          ↓ Вставить весь параграф
        </button>
      </div>

      <div className="flex-1 overflow-auto p-3 space-y-2">
        {loading && <p className="text-xs text-surface-400">Загрузка…</p>}
        {!loading && chunks.length === 0 && (
          <p className="text-xs text-surface-400">В параграфе нет чанков</p>
        )}
        {chunks.map((c) => {
          const used = usedChunkIds.has(c.id);
          const preview =
            c.chunk_type === "task_ref" ? (c.task?.title ?? "Задача удалена") :
            c.chunk_type === "image" ? (c.caption || "Картинка") :
            c.chunk_type === "table" ? `Таблица: ${c.table?.rows.length ?? 0}×${c.table?.headers?.length || c.table?.rows[0]?.length || 0}${c.caption ? ` · ${c.caption}` : ""}` :
            c.chunk_type === "code" ? `${c.code?.lang || "code"}: ${(c.code?.code ?? "").slice(0, 80)}` :
            (c.text_content ?? "").slice(0, 120);
          return (
            <button
              key={c.id}
              onClick={() => handleInsert(c)}
              className={`w-full text-left rounded-lg border p-2 transition-colors ${
                used
                  ? "border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50"
                  : "border-surface-200 bg-surface-50 hover:border-brand-300 hover:bg-brand-500/15/40"
              }`}
              title={used ? "Уже вставлен — клик добавит ещё одну копию" : "Вставить чанк в текущую сцену"}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-100 text-surface-600">
                  {CHUNK_TYPE_LABELS[c.chunk_type] ?? c.chunk_type}
                </span>
                <span
                  className="text-[10px] text-surface-400 font-mono"
                  title={`Положение в книге: ${c.layout_hint}`}
                >
                  {LAYOUT_ARROW[c.layout_hint]}
                </span>
                {used && <span className="text-[10px] text-emerald-600">✓ вставлен</span>}
              </div>
              <p className="text-xs text-surface-800 line-clamp-2 whitespace-pre-wrap">{preview}</p>
            </button>
          );
        })}
      </div>
    </motion.aside>
  );
}
