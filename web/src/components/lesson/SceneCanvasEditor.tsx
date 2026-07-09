import { useCallback, useEffect, useRef, useState } from "react";
import type { Scene, SceneColor, BankTask } from "../../types";
import type { BoardBlob } from "../canvas/boardPersist";
import type { TextBlockNodeData, TaskNodeData, ImageNodeData } from "../../stores/board";
import { getSceneColorDef, SCENE_COLORS } from "./sceneColors";
import { CANVAS_W, sortByPosition, readSceneNodes, computeSnapGuides, SCENE_PRESETS, type LayoutNode, type SnapGuide } from "./sceneLayout";
import RichText from "./RichText";

const DIFF_COLOR: Record<string, { bg: string; text: string }> = {
  easy: { bg: "bg-emerald-100", text: "text-emerald-700" },
  medium: { bg: "bg-amber-100", text: "text-amber-700" },
  hard: { bg: "bg-rose-100", text: "text-rose-700" },
};

const DIFF_LABEL: Record<string, string> = { easy: "лёгко", medium: "средне", hard: "сложно" };

export type TextbookTemplate = {
  id: string;
  label: string;
  icon: string;
  blocks: Array<{
    kind: "text";
    text: string;
    variant: "heading" | "paragraph";
    reveal?: boolean;
    reveal_delay_ms?: number;
    offsetX: number;
    offsetY: number;
  }>;
};

export const TEXTBOOK_TEMPLATES: TextbookTemplate[] = [
  {
    id: "paragraph",
    label: "Параграф",
    icon: "¶",
    blocks: [
      { kind: "text", text: "", variant: "heading", offsetX: 40, offsetY: 0 },
      { kind: "text", text: "", variant: "paragraph", offsetX: 40, offsetY: 160 },
    ],
  },
  {
    id: "paragraph-with-note",
    label: "Параграф + запись",
    icon: "¶+",
    blocks: [
      { kind: "text", text: "", variant: "heading", offsetX: 40, offsetY: 0 },
      { kind: "text", text: "", variant: "paragraph", offsetX: 40, offsetY: 160 },
      { kind: "text", text: "", variant: "paragraph", reveal: true, reveal_delay_ms: 2000, offsetX: 40, offsetY: 320 },
    ],
  },
  {
    id: "cutout",
    label: "Вырезка из учебника",
    icon: "✂",
    blocks: [
      { kind: "text", text: "", variant: "heading", offsetX: 40, offsetY: 0 },
      { kind: "text", text: "", variant: "paragraph", offsetX: 40, offsetY: 140 },
      { kind: "text", text: "", variant: "paragraph", offsetX: 40, offsetY: 300 },
    ],
  },
  {
    id: "definition",
    label: "Определение",
    icon: "",
    blocks: [
      { kind: "text", text: "", variant: "heading", offsetX: 40, offsetY: 0 },
      { kind: "text", text: "", variant: "paragraph", offsetX: 40, offsetY: 160 },
    ],
  },
  {
    id: "example",
    label: "Пример + задача",
    icon: "💡",
    blocks: [
      { kind: "text", text: "", variant: "heading", offsetX: 40, offsetY: 0 },
      { kind: "text", text: "", variant: "paragraph", offsetX: 40, offsetY: 160 },
      { kind: "text", text: "", variant: "paragraph", reveal: true, reveal_delay_ms: 1500, offsetX: 40, offsetY: 320 },
    ],
  },
  {
    id: "two-column",
    label: "Две колонки",
    icon: "",
    blocks: [
      { kind: "text", text: "", variant: "heading", offsetX: 40, offsetY: 0 },
      { kind: "text", text: "", variant: "paragraph", offsetX: 40, offsetY: 160 },
      { kind: "text", text: "", variant: "paragraph", offsetX: 500, offsetY: 160 },
    ],
  },
];

type Props = {
  scene: Scene | null;
  sceneIndex: number;
  totalScenes?: number;
  onPrevScene?: () => void;
  onNextScene?: () => void;
  onAddScene?: () => void;
  onChangeSceneColor?: (color: SceneColor) => void;
  onChangeSceneType?: (sceneType: string) => void;
  onDeleteScene?: () => void;
  blob: BoardBlob;
  sceneColor?: SceneColor;
  selectedNodeId?: string | null;
  canUndo?: boolean;
  canRedo?: boolean;
  onAddTextBlock: () => void;
  onAddNoteBlock?: () => void;
  onAddTemplate: (template: TextbookTemplate) => void;
  onEditTextBlock: (id: string, patch: Partial<TextBlockNodeData>) => void;
  onDeleteTextBlock: (id: string) => void;
  onAddTask: (task: BankTask, textBlockId?: string) => void;
  onDeleteTask: (id: string) => void;
  onDeleteImage?: (id: string) => void;
  onDeleteNode?: (id: string) => void;
  onUploadImage?: (file: Blob, attachToBlockId?: string) => void;
  onUpdateNodePosition: (nodeId: string, x: number, y: number) => void;
  onResizeNode?: (nodeId: string, w: number, h?: number) => void;
  onAddComment?: (x: number, y: number) => void;
  onSelectNode?: (nodeId: string | null) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  /** Открывает боковую панель «Учебник» — вставка чанков параграфа в текущую сцену. */
  onToggleParagraph?: () => void;
  paragraphOpen?: boolean;
  onPlayPreview?: () => void;
  onApplyPreset?: (preset: import("./sceneLayout").ScenePreset) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
};

export default function SceneCanvasEditor({
  scene,
  sceneIndex,
  totalScenes,
  onPrevScene,
  onNextScene,
  onAddScene,
  onChangeSceneColor,
  onChangeSceneType,
  onDeleteScene,
  blob,
  sceneColor,
  selectedNodeId,
  canUndo,
  canRedo,
  onEditTextBlock,
  onDeleteTextBlock,
  onDeleteTask,
  onDeleteImage,
  onDeleteNode,
  onAddTextBlock,
  onAddNoteBlock,
  onAddTemplate,
  onUploadImage,
  onUpdateNodePosition,
  onResizeNode,
  onAddComment,
  onSelectNode,
  onUndo,
  onRedo,
  onToggleParagraph,
  paragraphOpen,
  onPlayPreview,
  onApplyPreset,
  onDragOver,
  onDrop,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [resizingId, setResizingId] = useState<string | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [sceneMenuOpen, setSceneMenuOpen] = useState(false);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const dragOffset = useRef({ x: 0, y: 0 });
  const resizeStart = useRef({ x: 0, y: 0, width: 0 });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const colorDef = getSceneColorDef(sceneColor);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const newScale = Math.min(1.2, Math.max(0.4, el.clientWidth / CANVAS_W));
      setScale(newScale);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setScale((prev) => {
        const delta = e.deltaY > 0 ? -0.1 : 0.1;
        return Math.min(2, Math.max(0.3, prev + delta));
      });
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!selectedNodeId) return;
      const target = e.target as HTMLElement;
      if (target.tagName === "TEXTAREA" || target.tagName === "INPUT") return;

      if (e.key === "Escape") {
        e.preventDefault();
        onSelectNode?.(null);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (onDeleteNode) {
          onDeleteNode(selectedNodeId);
        } else if (e.key === "Delete") {
          onDeleteTextBlock(selectedNodeId);
        }
        onSelectNode?.(null);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [selectedNodeId, onSelectNode]);

  const nodes = sortByPosition(readSceneNodes(blob));

  const canvasHeight = nodes.length > 0
    ? Math.max(...nodes.map((n) => n.y)) + 400
    : 800;

  const handlePointerDown = useCallback((e: React.PointerEvent, nodeId: string, nodeX: number, nodeY: number) => {
    e.preventDefault();
    e.stopPropagation();
    setDraggingId(nodeId);
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mouseX = (e.clientX - rect.left) / scale;
    const mouseY = (e.clientY - rect.top) / scale;
    dragOffset.current = { x: mouseX - nodeX, y: mouseY - nodeY };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, [scale]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (draggingId) {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mouseX = (e.clientX - rect.left) / scale;
      const mouseY = (e.clientY - rect.top) / scale;
      const rawX = Math.max(0, mouseX - dragOffset.current.x);
      const rawY = Math.max(0, mouseY - dragOffset.current.y);

      const { x, y, guides } = computeSnapGuides(nodes, draggingId, rawX, rawY);
      setSnapGuides(guides);
      onUpdateNodePosition(draggingId, Math.round(x), Math.round(y));
    } else if (resizingId) {
      const delta = (e.clientX - resizeStart.current.x) / scale;
      const newWidth = Math.max(200, resizeStart.current.width + delta);
      onResizeNode?.(resizingId, Math.round(newWidth));
    }
  }, [draggingId, resizingId, scale, onUpdateNodePosition, onResizeNode, nodes]);

  const handlePointerUp = useCallback(() => {
    setDraggingId(null);
    setResizingId(null);
    setSnapGuides([]);
  }, []);

  const handleResizeStart = useCallback((e: React.PointerEvent, nodeId: string, currentWidth: number) => {
    e.preventDefault();
    e.stopPropagation();
    setResizingId(nodeId);
    resizeStart.current = { x: e.clientX, y: e.clientY, width: currentWidth };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, []);

  if (!scene) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface-50">
        <p className="text-surface-500">Выберите сцену слева</p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-board
      className="flex-shrink-0 flex flex-col bg-surface-50 border-r border-surface-200 overflow-hidden"
      style={{ width: "33.333%" }}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div className="px-4 py-2 border-b border-surface-100 flex items-center gap-2 min-w-0 relative">
        <button
          onClick={() => setSceneMenuOpen((v) => !v)}
          className="flex items-center gap-2 min-w-0 flex-1 rounded-lg px-1.5 py-1 -mx-1 hover:bg-surface-100 transition-colors text-left"
          title="Настройки сцены"
        >
          <div className="w-3.5 h-3.5 rounded-full flex-shrink-0" style={{ backgroundColor: colorDef.accent }} />
          <span className="text-[10px] font-bold uppercase tracking-wide flex-shrink-0" style={{ color: colorDef.accent }}>
            Сцена {sceneIndex + 1}
          </span>
          <span className="text-sm font-semibold text-surface-900 truncate min-w-0">{scene.title}</span>
          {scene.scene_type === "homework" && (
            <span className="text-[10px] font-bold text-amber-600 bg-amber-100 rounded px-1.5 py-0.5 flex-shrink-0">🏠 ДЗ</span>
          )}
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-surface-400 flex-shrink-0">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {(onPrevScene || onNextScene || onAddScene) && (
          <div className="flex items-center gap-1 flex-shrink-0">
            <span className="text-[10px] font-mono text-surface-500 mr-1 tabular-nums">
              {sceneIndex + 1}/{totalScenes ?? "?"}
            </span>
            <button
              onClick={onPrevScene}
              disabled={sceneIndex <= 0}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-surface-700 hover:bg-surface-100 hover:text-surface-900 transition-colors disabled:opacity-30 disabled:cursor-not-allowed border border-surface-200"
              title="Предыдущая сцена"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="18 15 12 9 6 15" />
              </svg>
            </button>
            <button
              onClick={onNextScene}
              disabled={totalScenes != null && sceneIndex >= totalScenes - 1}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-surface-700 hover:bg-surface-100 hover:text-surface-900 transition-colors disabled:opacity-30 disabled:cursor-not-allowed border border-surface-200"
              title="Следующая сцена"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
            {onAddScene && (
              <button
                onClick={onAddScene}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white hover:opacity-90 transition-opacity"
                style={{ backgroundColor: colorDef.accent }}
                title="Добавить сцену"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>
            )}
          </div>
        )}

        {sceneMenuOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setSceneMenuOpen(false)} />
            <div className="absolute left-4 top-full mt-1 z-40 bg-white rounded-xl border border-surface-200 shadow-xl p-3 min-w-[220px] space-y-3">
              {onChangeSceneColor && (
                <div>
                  <p className="text-[10px] font-semibold text-surface-500 uppercase tracking-wide mb-1.5">Цвет сцены</p>
                  <div className="flex flex-wrap gap-1.5">
                    {SCENE_COLORS.map((c) => (
                      <button
                        key={c.value}
                        onClick={() => { onChangeSceneColor(c.value); }}
                        className={`w-6 h-6 rounded-full border-2 transition-transform hover:scale-110 ${
                          scene.color === c.value ? "border-surface-900 scale-110" : "border-white"
                        }`}
                        style={{ backgroundColor: c.accent }}
                        title={c.name}
                      />
                    ))}
                  </div>
                </div>
              )}
              {onChangeSceneType && (
                <button
                  onClick={() => { onChangeSceneType(scene.scene_type === "homework" ? "board" : "homework"); setSceneMenuOpen(false); }}
                  className={`w-full text-left text-xs px-3 py-2 rounded-lg font-medium transition-colors ${
                    scene.scene_type === "homework"
                      ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
                      : "bg-surface-50 text-surface-700 hover:bg-surface-100"
                  }`}
                >
                  {scene.scene_type === "homework" ? "🏠 Домашнее задание (вкл)" : "📋 Обычная сцена"}
                </button>
              )}
              {onDeleteScene && (
                <button
                  onClick={() => { onDeleteScene(); setSceneMenuOpen(false); }}
                  className="w-full text-left text-xs px-3 py-2 rounded-lg font-medium text-rose-600 bg-rose-50 hover:bg-rose-100 transition-colors"
                >
                  Удалить сцену
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="px-3 py-1.5 border-b border-surface-100 bg-surface-50/60 overflow-x-auto [&::-webkit-scrollbar]:h-1 [&::-webkit-scrollbar-thumb]:bg-surface-200 [&::-webkit-scrollbar-thumb]:rounded-full">
        <div className="flex items-center gap-1 [&>*]:flex-shrink-0">
          <div className="flex items-center bg-surface-100 rounded-xl p-1 gap-1">
            <button
              onClick={onAddTextBlock}
              className="w-10 h-10 rounded-lg flex items-center justify-center text-surface-700 hover:text-surface-900 hover:bg-white transition-colors"
              title="Текстовый блок"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="4 7 4 4 20 4 20 7" />
                <line x1="9" y1="20" x2="15" y2="20" />
                <line x1="12" y1="4" x2="12" y2="20" />
              </svg>
            </button>
            {onAddNoteBlock && (
              <button
                onClick={onAddNoteBlock}
                className="w-10 h-10 rounded-lg flex items-center justify-center text-emerald-600 hover:bg-emerald-50 transition-colors"
                title="Запись (для ученика)"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
              </button>
            )}
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-10 h-10 rounded-lg flex items-center justify-center text-surface-700 hover:text-surface-900 hover:bg-white transition-colors"
              title="Картинка"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
              </svg>
            </button>
          </div>

          <div className="w-px h-6 bg-surface-200 mx-0.5" />

          <div className="relative">
            <button
              onClick={() => setTemplatesOpen(!templatesOpen)}
              className="w-10 h-10 rounded-lg border border-purple-200 bg-purple-50 text-purple-700 flex items-center justify-center hover:bg-purple-100 transition-colors"
              title="Шаблоны"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
              </svg>
            </button>
            {templatesOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setTemplatesOpen(false)} />
                <div className="absolute right-0 top-full mt-1 bg-surface-50 rounded-xl border border-surface-200 shadow-xl p-2 z-40 min-w-[200px]">
                  <p className="text-[10px] font-semibold text-surface-400 uppercase tracking-wide px-2 py-1">Структуры из учебника</p>
                  {TEXTBOOK_TEMPLATES.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => { onAddTemplate(t); setTemplatesOpen(false); }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-surface-700 hover:bg-purple-50 hover:text-purple-700 transition-colors text-left"
                    >
                      <span className="text-base w-6 text-center">{t.icon}</span>
                      <span className="font-medium">{t.label}</span>
                      <span className="text-[10px] text-surface-400 ml-auto">{t.blocks.length} бл.</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {onUploadImage && (
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadImage(file);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
            />
          )}

          {onApplyPreset && (
            <div className="relative">
              <button
                onClick={() => setPresetsOpen((v) => !v)}
                className="w-10 h-10 rounded-lg border border-surface-200 text-surface-700 hover:border-brand-400 hover:bg-brand-500/10 hover:text-brand-600 flex items-center justify-center transition-colors"
                title="Раскладка"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <line x1="3" y1="9" x2="21" y2="9" />
                  <line x1="9" y1="21" x2="9" y2="9" />
                </svg>
              </button>
              {presetsOpen && (
                <div className="absolute right-0 top-full mt-1 z-30 bg-surface-50 rounded-xl border border-surface-200 shadow-lg py-1 min-w-[200px]">
                  {SCENE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      onClick={() => { onApplyPreset(preset); setPresetsOpen(false); }}
                      className="w-full text-left px-3 py-2 text-xs text-surface-700 hover:bg-brand-500/15 hover:text-brand-700 transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {onToggleParagraph && (
            <button
              onClick={onToggleParagraph}
              className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-colors ${
                paragraphOpen
                  ? "bg-emerald-50 border-emerald-400 text-emerald-700"
                  : "border-surface-200 text-surface-700 hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-700"
              }`}
              title="Учебник — вставка чанков параграфа"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              </svg>
            </button>
          )}

          {onAddComment && (
            <>
              <div className="w-px h-6 bg-surface-200 mx-0.5" />
              <button
                onClick={() => onAddComment(200, 200)}
                className="w-10 h-10 rounded-lg border border-surface-200 text-amber-600 hover:border-amber-400 hover:bg-amber-50 flex items-center justify-center transition-colors"
                title="Комментарий"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </button>
            </>
          )}

          {onPlayPreview && (
            <>
              <div className="w-px h-6 bg-surface-200 mx-0.5" />
              <button
                onClick={onPlayPreview}
                className="h-10 px-3 rounded-lg border border-emerald-300 bg-emerald-500 text-white font-medium hover:bg-emerald-600 flex items-center gap-1.5 transition-colors text-xs"
                title="Как увидят ученики"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
                Как ученик
              </button>
            </>
          )}
        </div>
      </div>

      <div className="px-3 py-1.5 border-b border-surface-50 flex items-center justify-between bg-surface-50/50">
        <div className="flex items-center gap-1">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-surface-500 hover:bg-surface-50 hover:text-surface-700 transition-colors text-sm font-bold disabled:opacity-30 disabled:cursor-not-allowed"
            title="Отменить (Ctrl+Z)"
          >
            ↩
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-surface-500 hover:bg-surface-50 hover:text-surface-700 transition-colors text-sm font-bold disabled:opacity-30 disabled:cursor-not-allowed"
            title="Повторить (Ctrl+Y)"
          >
            ↪
          </button>
          <div className="w-px h-4 bg-surface-200 mx-1" />
          <button
            onClick={() => setScale((s) => Math.max(0.3, s - 0.15))}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-surface-500 hover:bg-surface-50 hover:text-surface-700 transition-colors text-sm font-bold"
            title="Уменьшить"
          >
            −
          </button>
          <span className="text-[10px] font-mono text-surface-500 w-10 text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            onClick={() => setScale((s) => Math.min(2, s + 0.15))}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-surface-500 hover:bg-surface-50 hover:text-surface-700 transition-colors text-sm font-bold"
            title="Увеличить"
          >
            +
          </button>
          <button
            onClick={() => setScale(1)}
            className="text-[10px] px-2 py-1 rounded-md text-surface-400 hover:text-surface-700 hover:bg-surface-50 transition-colors"
            title="Сбросить масштаб"
          >
            1:1
          </button>
        </div>
        <span className="text-[10px] text-surface-400">Ctrl+Scroll для зума · Перетаскивайте блоки мышью</span>
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden relative bg-surface-0 bg-grid">
        <div
          style={{
            width: CANVAS_W,
            minHeight: canvasHeight,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            position: "relative",
          }}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onSelectNode?.(null);
            }
          }}
        >
          {nodes.length === 0 && (
            <div className="flex flex-col items-center justify-center h-80 text-center absolute inset-0">
              <div className="w-20 h-20 rounded-2xl bg-surface-100 flex items-center justify-center mb-4">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-surface-400">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                  <polyline points="10 9 9 9 8 9" />
                </svg>
              </div>
              <p className="text-base font-semibold text-surface-700 mb-1">Сцена пустая</p>
              <p className="text-sm text-surface-500 mb-6 max-w-[280px]">
                Добавьте блоки кнопками выше или выберите готовый шаблон из учебника
              </p>
              <div className="flex gap-2 flex-wrap justify-center max-w-[400px]">
                <button
                  onClick={onAddTextBlock}
                  className="text-sm px-4 py-2 rounded-xl text-white font-medium transition-colors hover:opacity-90"
                  style={{ backgroundColor: colorDef.accent }}
                >
                  + Текст
                </button>
                {onAddNoteBlock && (
                  <button
                    onClick={onAddNoteBlock}
                    className="text-sm px-4 py-2 rounded-xl bg-emerald-500 text-white font-medium hover:bg-emerald-600 transition-colors"
                  >
                    + Запись
                  </button>
                )}
                <button
                  onClick={() => setTemplatesOpen(true)}
                  className="text-sm px-4 py-2 rounded-xl bg-purple-500 text-white font-medium hover:bg-purple-600 transition-colors"
                >
                  Шаблоны
                </button>
              </div>
            </div>
          )}

          {nodes.map((node) => (
            <CanvasNode
              key={node.id}
              node={node}
              isEditing={editingTextId === node.id}
              isDragging={draggingId === node.id}
              isSelected={selectedNodeId === node.id}
              colorDef={colorDef}
              onPointerDown={(e) => handlePointerDown(e, node.id, node.x, node.y)}
              onSelect={() => onSelectNode?.(node.id)}
              onStartEdit={() => setEditingTextId(node.id)}
              onStopEdit={() => setEditingTextId(null)}
              onEditTextBlock={onEditTextBlock}
              onDeleteTextBlock={onDeleteTextBlock}
              onDeleteTask={onDeleteTask}
              onDeleteImage={onDeleteImage}
              onResizeNode={onResizeNode}
              onResizeStart={handleResizeStart}
            />
          ))}

          {snapGuides.map((guide, i) => (
            <div
              key={i}
              className={`absolute ${guide.type === "vertical" ? "w-px" : "h-px"} bg-brand-400/60 z-50 pointer-events-none`}
              style={
                guide.type === "vertical"
                  ? { left: guide.position, top: 0, bottom: 0 }
                  : { top: guide.position, left: 0, right: 0 }
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function CanvasNode({
  node,
  isEditing,
  isDragging,
  isSelected,
  colorDef,
  onPointerDown,
  onSelect,
  onStartEdit,
  onStopEdit,
  onEditTextBlock,
  onDeleteTextBlock,
  onDeleteTask,
  onDeleteImage,
  onResizeNode,
  onResizeStart,
}: {
  node: LayoutNode;
  isEditing: boolean;
  isDragging: boolean;
  isSelected: boolean;
  colorDef: { accent: string };
  onPointerDown: (e: React.PointerEvent) => void;
  onSelect: () => void;
  onStartEdit: () => void;
  onStopEdit: () => void;
  onEditTextBlock: (id: string, patch: Partial<TextBlockNodeData>) => void;
  onDeleteTextBlock: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onDeleteImage?: (id: string) => void;
  onResizeNode?: (nodeId: string, w: number, h?: number) => void;
  onResizeStart?: (e: React.PointerEvent, nodeId: string, currentWidth: number) => void;
}) {
  const data = node.data as Record<string, unknown>;
  const blockStyle = (data.style as string) ?? "plain";
  const nodeWidth = (data.size as { w?: number })?.w;

  const styleClasses: Record<string, string> = {
    plain: "border-surface-200 bg-surface-50",
    info: "border-blue-200 bg-blue-50/50",
    warning: "border-amber-200 bg-amber-50/50",
    success: "border-emerald-200 bg-emerald-50/50",
  };

  const defaultWidth = node.kind === "text" ? 460 : node.kind === "task" ? 280 : 360;
  const handleResize = (e: React.PointerEvent) => {
    onResizeStart?.(e, node.id, nodeWidth ?? defaultWidth);
  };

  if (node.kind === "text") {
    const textData = data as unknown as TextBlockNodeData;
    const isNote = !!textData.reveal;
    const bgClass = isNote ? "border-emerald-300 bg-emerald-50/50" : (styleClasses[blockStyle] ?? styleClasses.plain);

    return (
      <div
        style={{ position: "absolute", left: node.x, top: node.y, width: nodeWidth ?? 460 }}
        className={`group rounded-xl border-2 p-5 transition-all ${
          isDragging ? "opacity-60 shadow-2xl ring-2 ring-brand-300" : "hover:shadow-md"
        } ${isSelected ? "ring-2 ring-brand-500 shadow-lg" : ""} ${bgClass}`}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <div
          onPointerDown={onPointerDown}
          className="cursor-grab active:cursor-grabbing flex items-center gap-2 mb-3"
        >
          <span
            className="text-xs font-bold rounded-full w-7 h-7 flex items-center justify-center"
            style={{
              color: isNote ? "#059669" : colorDef.accent,
              backgroundColor: isNote ? "#d1fae5" : "#f1f5f9",
            }}
          >
            {isNote ? "✎" : textData.variant === "heading" ? "H" : "T"}
          </span>
          <span className="text-xs font-semibold text-surface-500 uppercase tracking-wide">
            {isNote ? "Запись" : textData.variant === "heading" ? "Заголовок" : "Текст"}
          </span>
          <button
            onClick={() => onDeleteTextBlock(node.id)}
            className="ml-auto w-7 h-7 rounded-lg flex items-center justify-center text-surface-300 hover:text-rose-500 hover:bg-rose-50 transition-colors opacity-0 group-hover:opacity-100"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {isEditing ? (
          <div className="space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={() => onEditTextBlock(node.id, { variant: "heading" })}
                className={`text-xs px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  textData.variant === "heading" ? "text-white shadow-sm" : "bg-surface-100 text-surface-600 hover:bg-surface-200"
                }`}
                style={textData.variant === "heading" ? { backgroundColor: colorDef.accent } : {}}
              >
                Заголовок
              </button>
              <button
                onClick={() => onEditTextBlock(node.id, { variant: "paragraph", reveal: false })}
                className={`text-xs px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  textData.variant === "paragraph" && !textData.reveal ? "text-white shadow-sm" : "bg-surface-100 text-surface-600 hover:bg-surface-200"
                }`}
                style={textData.variant === "paragraph" && !textData.reveal ? { backgroundColor: colorDef.accent } : {}}
              >
                Текст
              </button>
              <button
                onClick={() => onEditTextBlock(node.id, { variant: "paragraph", reveal: true, reveal_delay_ms: textData.reveal_delay_ms ?? 2000 })}
                className={`text-xs px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  textData.reveal ? "text-white shadow-sm" : "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                }`}
                style={textData.reveal ? { backgroundColor: "#059669" } : {}}
              >
                Для записи
              </button>
            </div>
            {textData.reveal && (
              <div className="flex items-center gap-2">
                <label className="text-xs text-surface-500">Задержка:</label>
                <input
                  type="number"
                  value={textData.reveal_delay_ms ?? 2000}
                  onChange={(e) => onEditTextBlock(node.id, { reveal_delay_ms: Number(e.target.value) || 2000 })}
                  className="w-20 border border-surface-200 rounded-lg px-2 py-1 text-xs"
                  min={500}
                  step={500}
                />
                <span className="text-[10px] text-surface-400">мс</span>
              </div>
            )}
            <TextFormatToolbar textareaId={`text-${node.id}`} onUpdate={(patch) => onEditTextBlock(node.id, patch)} />
            <textarea
              id={`text-${node.id}`}
              value={textData.text}
              onChange={(e) => onEditTextBlock(node.id, { text: e.target.value })}
              onBlur={onStopEdit}
              autoFocus
              placeholder={textData.variant === "heading" ? "Заголовок..." : "==прочитать== или ++записать++ .. фразы"}
              rows={textData.variant === "heading" ? 2 : 8}
              className="w-full resize-none bg-surface-50 focus:outline-none focus:ring-2 focus:ring-brand-200 placeholder:text-surface-400 border border-surface-200 rounded-xl px-4 py-3 font-mono text-sm text-surface-700"
            />
            <div className="border border-surface-200 rounded-xl px-4 py-3 bg-surface-50 min-h-[50px]">
              <p className="text-[10px] font-semibold text-surface-400 uppercase mb-1">Превью</p>
              <RichText text={textData.text} />
            </div>
            <p className="text-[10px] text-surface-400">
              <code className="bg-amber-100 text-amber-800 rounded px-1">==текст==</code> прочитать ·{" "}
              <code className="bg-emerald-100 text-emerald-800 rounded px-1">++текст++</code> записать
            </p>
          </div>
        ) : (
          <div onClick={onStartEdit} className="cursor-text min-h-[40px]">
            {textData.text ? (
              <RichText
                text={textData.text}
                className={textData.variant === "heading" ? "text-lg font-bold text-surface-900 leading-tight" : "text-sm text-surface-700 leading-relaxed"}
              />
            ) : (
              <span className="text-surface-400 italic text-sm">
                {textData.variant === "heading" ? "Заголовок..." : "Текст блока..."}
              </span>
            )}
            {textData.reveal && (
              <span className="inline-block mt-2 text-[10px] font-semibold text-emerald-600 bg-emerald-100 rounded-lg px-2 py-1">
                Для записи · {(textData.reveal_delay_ms ?? 2000) / 1000}с
              </span>
            )}
          </div>
        )}

        {isSelected && onResizeNode && (
          <div
            onPointerDown={handleResize}
            className="absolute -bottom-1 -right-1 w-4 h-4 bg-brand-500 rounded-sm cursor-se-resize hover:bg-brand-600 transition-colors"
          />
        )}
      </div>
    );
  }

  if (node.kind === "task") {
    const taskData = data as unknown as TaskNodeData;
    const task = taskData.task;
    const width = nodeWidth ?? 280;

    return (
      <div
        style={{ position: "absolute", left: node.x, top: node.y, width }}
        className={`group rounded-xl border-2 border-surface-200 bg-surface-50 p-4 transition-all ${
          isDragging ? "opacity-60 shadow-2xl ring-2 ring-brand-300" : "hover:shadow-md hover:border-brand-200"
        } ${isSelected ? "ring-2 ring-brand-500 shadow-lg" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <div
          onPointerDown={onPointerDown}
          className="cursor-grab active:cursor-grabbing flex items-center gap-2 mb-2"
        >
          {task.oge_task_number && (
            <span className="text-xs font-bold rounded-lg px-2 py-0.5" style={{ color: colorDef.accent, backgroundColor: `${colorDef.accent}15` }}>
              №{task.oge_task_number}
            </span>
          )}
          {task.difficulty && (
            <span className={`text-xs font-medium rounded-lg px-2 py-0.5 ${DIFF_COLOR[task.difficulty]?.bg ?? ""} ${DIFF_COLOR[task.difficulty]?.text ?? ""}`}>
              {DIFF_LABEL[task.difficulty] ?? ""}
            </span>
          )}
          <button
            onClick={() => onDeleteTask(node.id)}
            className="ml-auto w-7 h-7 rounded-lg flex items-center justify-center text-surface-300 hover:text-rose-500 hover:bg-rose-50 transition-colors opacity-0 group-hover:opacity-100"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <p className="text-sm text-surface-700 leading-snug line-clamp-4">{task.title}</p>

        {isSelected && onResizeNode && (
          <div
            onPointerDown={handleResize}
            className="absolute -bottom-1 -right-1 w-4 h-4 bg-brand-500 rounded-sm cursor-se-resize hover:bg-brand-600 transition-colors"
          />
        )}
      </div>
    );
  }

  if (node.kind === "image") {
    const imgData = data as unknown as ImageNodeData;
    const imgWidth = nodeWidth ?? 360;

    return (
      <div
        style={{ position: "absolute", left: node.x, top: node.y }}
        className={`group rounded-xl transition-all ${isDragging ? "opacity-60 shadow-2xl ring-2 ring-brand-300" : "hover:shadow-md"} ${isSelected ? "ring-2 ring-brand-500 shadow-lg" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <div
          onPointerDown={onPointerDown}
          className="cursor-grab active:cursor-grabbing relative"
        >
          <img
            src={imgData.url}
            alt={imgData.alt ?? ""}
            className="rounded-xl border-2 border-surface-200 object-contain"
            style={{ maxWidth: imgWidth, maxHeight: 240 }}
          />
          {onDeleteImage && (
            <button
              onClick={() => onDeleteImage(node.id)}
              className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-rose-500 text-white flex items-center justify-center text-sm shadow-lg opacity-0 group-hover:opacity-100 transition-opacity"
            >
              ×
            </button>
          )}
        </div>
        {isSelected && onResizeNode && (
          <div
            onPointerDown={handleResize}
            className="absolute -bottom-1 -right-1 w-4 h-4 bg-brand-500 rounded-sm cursor-se-resize hover:bg-brand-600 transition-colors"
          />
        )}
      </div>
    );
  }

  return null;
}

function TextFormatToolbar({ textareaId, onUpdate }: {
  textareaId: string;
  onUpdate: (patch: Partial<TextBlockNodeData>) => void;
}) {
  const wrapSelection = (before: string, after: string) => {
    const el = document.getElementById(textareaId) as HTMLTextAreaElement | null;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const text = el.value;
    const selected = text.slice(start, end);
    const newText = text.slice(0, start) + before + selected + after + text.slice(end);
    onUpdate({ text: newText });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, end + before.length);
    });
  };

  return (
    <div className="flex gap-1 flex-wrap">
      <button
        type="button"
        onClick={() => wrapSelection("==", "==")}
        className="text-[10px] px-2 py-1 rounded-md bg-amber-100 text-amber-800 hover:bg-amber-200 transition-colors font-medium"
        title="Прочитать (выделить жёлтым)"
      >
        ==прочитать==
      </button>
      <button
        type="button"
        onClick={() => wrapSelection("++", "++")}
        className="text-[10px] px-2 py-1 rounded-md bg-emerald-100 text-emerald-800 hover:bg-emerald-200 transition-colors font-medium"
        title="Записать (выделить зелёным)"
      >
        ++записать++
      </button>
      <button
        type="button"
        onClick={() => wrapSelection("", " .. ")}
        className="text-[10px] px-2 py-1 rounded-md bg-surface-100 text-surface-600 hover:bg-surface-200 transition-colors font-medium"
        title="Разделитель фраз"
      >
        .. фраза
      </button>
      <button
        type="button"
        onClick={() => {
          const el = document.getElementById(textareaId) as HTMLTextAreaElement | null;
          if (!el) return;
          const text = el.value;
          const prefix = text ? "\n" : "";
          onUpdate({ text: text + prefix + "• " });
          requestAnimationFrame(() => el.focus());
        }}
        className="text-[10px] px-2 py-1 rounded-md bg-surface-100 text-surface-600 hover:bg-surface-200 transition-colors font-medium"
        title="Маркированный список"
      >
        • Список
      </button>
    </div>
  );
}
