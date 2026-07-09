import { useCallback, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { Scene, SceneColor, BankTask } from "../../types";
import type { BoardBlob } from "../canvas/boardPersist";
import type { TextBlockNodeData, TaskNodeData, ImageNodeData, TaskLayout } from "../../stores/board";
import { getSceneColorDef } from "./sceneColors";
import RichText from "./RichText";

const DIFF_COLOR: Record<string, { bg: string; text: string }> = {
  easy: { bg: "bg-emerald-100", text: "text-emerald-700" },
  medium: { bg: "bg-amber-100", text: "text-amber-700" },
  hard: { bg: "bg-rose-100", text: "text-rose-700" },
};

const DIFF_LABEL: Record<string, string> = { easy: "лёгко", medium: "средне", hard: "сложно" };

type TextBlockEntry = {
  id: string;
  data: TextBlockNodeData;
  tasks: TaskEntry[];
};

type TaskEntry = {
  id: string;
  data: TaskNodeData;
};

type ImageEntry = {
  id: string;
  data: ImageNodeData;
};

type TasksByLayout = {
  left: TaskEntry[];
  right: TaskEntry[];
  above: TaskEntry[];
  below: TaskEntry[];
  replace: TaskEntry[];
};

type Props = {
  scene: Scene | null;
  sceneIndex: number;
  blob: BoardBlob;
  sceneColor?: SceneColor;
  boardWidth?: number;
  bankOpen?: boolean;
  onAddTextBlock: () => void;
  onAddNoteBlock?: () => void;
  onEditTextBlock: (id: string, patch: Partial<TextBlockNodeData>) => void;
  onDeleteTextBlock: (id: string) => void;
  onAddTask: (task: BankTask, textBlockId?: string) => void;
  onDeleteTask: (id: string) => void;
  onEditTask: (id: string, patch: Record<string, unknown>) => void;
  onDeleteImage?: (id: string) => void;
  onUploadImage?: (file: Blob, attachToBlockId?: string) => void;
  onReorderBlocks?: (fromIndex: number, toIndex: number) => void;
  onMoveTask?: (taskId: string, toTextBlockId: string | null) => void;
  onMoveImage?: (imageId: string, toTextBlockId: string | null) => void;
  onToggleBank?: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
};

export default function SceneBoardView({
  scene,
  sceneIndex,
  blob,
  sceneColor,
  boardWidth,
  bankOpen,
  onEditTextBlock,
  onDeleteTextBlock,
  onDeleteTask,
  onEditTask,
  onDeleteImage,
  onAddTextBlock,
  onAddNoteBlock,
  onUploadImage,
  onToggleBank,
  onDragOver,
  onDrop,
  onReorderBlocks,
  onMoveTask,
  onMoveImage,
}: Props) {
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [dragOverBlockId, setDragOverBlockId] = useState<string | null>(null);
  const [dragReorderIdx, setDragReorderIdx] = useState<number | null>(null);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [draggingImageId, setDraggingImageId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"text" | "note" | "image">("text");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const colorDef = getSceneColorDef(sceneColor);

  const parsed = useCallback(() => {
    const textNodes = blob.nodes.filter((n) => n.type === "text");
    const taskNodes = blob.nodes.filter((n) => n.type === "task");
    const imageNodes = blob.nodes.filter((n) => n.type === "image");

    const edgeMap = new Map<string, string[]>();
    const imageEdgeMap = new Map<string, string[]>();
    for (const edge of blob.edges) {
      const sourceIsText = textNodes.some((n) => n.id === edge.source);
      const targetIsTask = taskNodes.some((n) => n.id === edge.target);
      const targetIsImage = imageNodes.some((n) => n.id === edge.target);
      if (sourceIsText && targetIsTask) {
        const existing = edgeMap.get(edge.source) ?? [];
        existing.push(edge.target);
        edgeMap.set(edge.source, existing);
      }
      if (sourceIsText && targetIsImage) {
        const existing = imageEdgeMap.get(edge.source) ?? [];
        existing.push(edge.target);
        imageEdgeMap.set(edge.source, existing);
      }
    }

    const connectedTaskIds = new Set<string>();
    for (const taskIds of edgeMap.values()) {
      for (const tid of taskIds) connectedTaskIds.add(tid);
    }
    const floatingTasks = taskNodes
      .filter((n) => !connectedTaskIds.has(n.id))
      .map((n) => ({
        id: n.id,
        data: n.data as unknown as TaskNodeData,
      }));

    const connectedImageIds = new Set<string>();
    for (const ids of imageEdgeMap.values()) {
      for (const id of ids) connectedImageIds.add(id);
    }
    const floatingImages = imageNodes
      .filter((n) => !connectedImageIds.has(n.id))
      .map((n) => ({
        id: n.id,
        data: n.data as unknown as ImageNodeData,
      }));

    const entries: TextBlockEntry[] = textNodes.map((tn) => {
      const taskIds = edgeMap.get(tn.id) ?? [];
      const tasks = taskIds
        .map((tid) => taskNodes.find((n) => n.id === tid))
        .filter((n): n is NonNullable<typeof n> => n !== undefined)
        .map((n) => ({
          id: n.id,
          data: n.data as unknown as TaskNodeData,
        }))
        .sort((a, b) => (a.data.order_in_scene ?? 0) - (b.data.order_in_scene ?? 0));

      const imageIds = imageEdgeMap.get(tn.id) ?? [];
      const images = imageIds
        .map((iid) => imageNodes.find((n) => n.id === iid))
        .filter((n): n is NonNullable<typeof n> => n !== undefined)
        .map((n) => ({
          id: n.id,
          data: n.data as unknown as ImageNodeData,
        }));

      const tasksByLayout: TasksByLayout = {
        left: tasks.filter((t) => t.data.layout === "left"),
        right: tasks.filter((t) => t.data.layout === "right" || !t.data.layout),
        above: tasks.filter((t) => t.data.layout === "above"),
        below: tasks.filter((t) => t.data.layout === "below"),
        replace: tasks.filter((t) => t.data.layout === "replace"),
      };

      return {
        id: tn.id,
        data: tn.data as unknown as TextBlockNodeData,
        tasks,
        tasksByLayout,
        images,
      };
    });

    return { entries, floatingTasks, floatingImages };
  }, [blob])();

  const { entries, floatingTasks, floatingImages } = parsed as {
    entries: (TextBlockEntry & { images: ImageEntry[]; tasksByLayout: TasksByLayout })[];
    floatingTasks: TaskEntry[];
    floatingImages: ImageEntry[];
  };

  if (!scene) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface-50">
        <p className="text-surface-500">Выберите сцену слева</p>
      </div>
    );
  }

  const handleTextBlockDragOver = (e: React.DragEvent, blockId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverBlockId(blockId);
  };

  const handleTextBlockDragLeave = () => {
    setDragOverBlockId(null);
  };

  const handleBlockDragStart = (e: React.DragEvent, idx: number) => {
    e.dataTransfer.setData("application/teacheye-reorder", String(idx));
    e.dataTransfer.effectAllowed = "move";
    setDragReorderIdx(idx);
  };

  const handleBlockDragOver = (e: React.DragEvent, idx: number) => {
    if (dragReorderIdx == null) return;
    e.preventDefault();
    e.stopPropagation();
    if (dragReorderIdx !== idx) {
      onReorderBlocks?.(dragReorderIdx, idx);
      setDragReorderIdx(idx);
    }
  };

  const handleBlockDragEnd = () => {
    setDragReorderIdx(null);
  };

  const handleTaskDragStart = (e: React.DragEvent, taskId: string) => {
    e.dataTransfer.setData("application/teacheye-move-task", taskId);
    e.dataTransfer.effectAllowed = "move";
    setDraggingTaskId(taskId);
  };

  const handleImageDragStart = (e: React.DragEvent, imageId: string) => {
    e.dataTransfer.setData("application/teacheye-move-image", imageId);
    e.dataTransfer.effectAllowed = "move";
    setDraggingImageId(imageId);
  };

  const handleBlockDrop = (e: React.DragEvent, blockId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverBlockId(null);

    const moveTaskId = e.dataTransfer.getData("application/teacheye-move-task");
    const moveImageId = e.dataTransfer.getData("application/teacheye-move-image");

    if (moveTaskId && onMoveTask) {
      onMoveTask(moveTaskId, blockId);
    } else if (moveImageId && onMoveImage) {
      onMoveImage(moveImageId, blockId);
    } else {
      onDrop(e);
    }

    setDraggingTaskId(null);
    setDraggingImageId(null);
  };

  const handleFloatingDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const moveTaskId = e.dataTransfer.getData("application/teacheye-move-task");
    const moveImageId = e.dataTransfer.getData("application/teacheye-move-image");

    if (moveTaskId && onMoveTask) {
      onMoveTask(moveTaskId, null);
    } else if (moveImageId && onMoveImage) {
      onMoveImage(moveImageId, null);
    } else {
      onDrop(e);
    }

    setDraggingTaskId(null);
    setDraggingImageId(null);
  };

  const LAYOUT_OPTIONS: { value: TaskLayout; icon: string; label: string }[] = [
    { value: "right", icon: "T→", label: "Справа" },
    { value: "left", icon: "←T", label: "Слева" },
    { value: "below", icon: "T↓", label: "Снизу" },
    { value: "above", icon: "↑T", label: "Сверху" },
    { value: "replace", icon: "T⇄", label: "Вместо" },
  ];

  function TaskCard({ task, taskIndex, showLayoutPicker, compact }: { task: TaskEntry; taskIndex: number; showLayoutPicker: boolean; compact?: boolean }) {
    const [pickerOpen, setPickerOpen] = useState(false);
    const currentLayout = task.data.layout ?? "right";
    const layoutOpt = LAYOUT_OPTIONS.find((l) => l.value === currentLayout);

    if (compact) {
      return (
        <div
          draggable
          onDragStart={(e) => handleTaskDragStart(e as unknown as React.DragEvent, task.id)}
          className={`group/task relative p-2 rounded-lg border border-surface-200 bg-surface-50 hover:shadow-sm transition-all ${
            draggingTaskId === task.id ? "opacity-50" : ""
          }`}
          style={{ cursor: "grab" }}
        >
          <div className="flex items-center gap-1.5 mb-1">
            <span className="text-[9px] font-bold text-surface-400 bg-surface-100 rounded-full w-4 h-4 flex items-center justify-center flex-shrink-0">
              {taskIndex + 1}
            </span>
            {task.data.task.oge_task_number && (
              <span className="text-[9px] font-bold rounded px-1 py-0.5" style={{ color: colorDef.accent, backgroundColor: `${colorDef.accent}15` }}>
                №{task.data.task.oge_task_number}
              </span>
            )}
            <span className="ml-auto text-[8px] font-mono text-surface-300 bg-surface-50 rounded px-1 py-0.5">
              {layoutOpt?.icon}
            </span>
          </div>
          <p className="text-[11px] text-surface-700 leading-snug line-clamp-2">
            {task.data.task.title}
          </p>
          <div className="flex items-center gap-0.5 mt-1.5 opacity-0 group-hover/task:opacity-100 transition-opacity">
            {showLayoutPicker && (
              <button
                onClick={(e) => { e.stopPropagation(); setPickerOpen(!pickerOpen); }}
                className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-surface-100 text-surface-500 hover:text-brand-500 hover:bg-brand-500/15 transition-colors"
                title={layoutOpt?.label}
              >
                {layoutOpt?.icon ?? "T→"}
              </button>
            )}
            <button
              onClick={() => onDeleteTask(task.id)}
              className="text-[10px] w-4 h-4 rounded flex items-center justify-center text-surface-300 hover:text-rose-500 hover:bg-rose-50 transition-colors"
            >
              ×
            </button>
          </div>
          <AnimatePresence>
            {pickerOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setPickerOpen(false)} />
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="absolute left-0 top-full mt-1 bg-surface-50 rounded-xl border border-surface-200 shadow-xl p-1.5 z-40 min-w-[120px]"
                >
                  {LAYOUT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditTask(task.id, { layout: opt.value });
                        setPickerOpen(false);
                      }}
                      className={`w-full flex items-center gap-2 px-2 py-1 rounded-lg text-[11px] transition-colors ${
                        currentLayout === opt.value
                          ? "bg-brand-500/15 text-brand-600 font-medium"
                          : "text-surface-700 hover:bg-surface-50"
                      }`}
                    >
                      <span className="font-mono text-[9px] w-5 text-center">{opt.icon}</span>
                      {opt.label}
                    </button>
                  ))}
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      );
    }

    return (
      <div
        draggable
        onDragStart={(e) => handleTaskDragStart(e as unknown as React.DragEvent, task.id)}
        className={`group/task flex items-center gap-3 p-3 rounded-xl border border-surface-200 bg-surface-50 hover:shadow-card transition-all ${
          draggingTaskId === task.id ? "opacity-50" : ""
        }`}
        style={{ cursor: "grab" }}
      >
        <span className="text-[10px] font-bold text-surface-400 bg-surface-100 rounded-full w-5 h-5 flex items-center justify-center flex-shrink-0">
          {taskIndex + 1}
        </span>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-0.5">
            {task.data.task.oge_task_number && (
              <span className="text-[11px] font-bold rounded px-1.5 py-0.5" style={{ color: colorDef.accent, backgroundColor: `${colorDef.accent}15` }}>
                №{task.data.task.oge_task_number}
              </span>
            )}
            {task.data.task.difficulty && (
              <span className={`text-[11px] font-medium rounded px-1.5 py-0.5 ${DIFF_COLOR[task.data.task.difficulty]?.bg ?? ""} ${DIFF_COLOR[task.data.task.difficulty]?.text ?? ""}`}>
                {DIFF_LABEL[task.data.task.difficulty] ?? ""}
              </span>
            )}
          </div>
          <p className="text-xs text-surface-700 leading-snug line-clamp-2">
            {task.data.task.title}
          </p>
        </div>

        <div className="flex items-center gap-1 opacity-0 group-hover/task:opacity-100 transition-opacity flex-shrink-0">
          {showLayoutPicker && (
            <div className="relative">
              <button
                onClick={(e) => { e.stopPropagation(); setPickerOpen(!pickerOpen); }}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-surface-400 hover:text-brand-500 hover:bg-brand-500/15 transition-colors text-[10px] font-bold"
                title="Расположение задачи"
              >
                {layoutOpt?.icon ?? "T→"}
              </button>
              <AnimatePresence>
                {pickerOpen && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setPickerOpen(false)} />
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="absolute right-0 top-full mt-1 bg-surface-50 rounded-xl border border-surface-200 shadow-xl p-2 z-40 min-w-[140px]"
                    >
                      {LAYOUT_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditTask(task.id, { layout: opt.value });
                            setPickerOpen(false);
                          }}
                          className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs transition-colors ${
                            currentLayout === opt.value
                              ? "bg-brand-500/15 text-brand-600 font-medium"
                              : "text-surface-700 hover:bg-surface-50"
                          }`}
                        >
                          <span className="font-mono text-[10px] w-6 text-center">{opt.icon}</span>
                          {opt.label}
                        </button>
                      ))}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          )}
          <button
            onClick={() => onDeleteTask(task.id)}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-surface-400 hover:text-rose-500 hover:bg-rose-50 transition-colors"
            title="Удалить задание"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  function TaskList({ tasks, startIndex, compact }: { tasks: TaskEntry[]; startIndex: number; compact?: boolean }) {
    if (tasks.length === 0) return null;
    return (
      <div className={compact ? "space-y-1" : "space-y-2"}>
        {tasks.map((task, i) => (
          <motion.div
            key={task.id}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: (startIndex + i) * 0.05 }}
          >
            <TaskCard task={task} taskIndex={startIndex + i} showLayoutPicker compact={compact} />
          </motion.div>
        ))}
      </div>
    );
  }

  return (
    <div
      data-board
      className="flex-shrink-0 flex flex-col bg-surface-50 border-r border-surface-200 overflow-hidden"
      style={boardWidth ? { width: `${boardWidth}px` } : { width: "33.333%" }}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div className="px-6 py-3 border-b border-surface-100 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-shrink-0">
          <div className="w-4 h-4 rounded-full" style={{ backgroundColor: colorDef.accent }} />
          <span className="text-[10px] font-bold uppercase tracking-wide" style={{ color: colorDef.accent }}>
            Сцена {sceneIndex + 1}
          </span>
          <span className="text-sm font-semibold text-surface-900 truncate max-w-[200px]">{scene.title}</span>
        </div>

        <div className="flex items-center gap-1">
          <div className="flex items-center bg-surface-100 rounded-lg p-0.5">
            <button
              onClick={() => { setActiveTab("text"); onAddTextBlock(); }}
              className={`text-xs px-3 py-1.5 rounded-md font-medium transition-colors ${
                activeTab === "text"
                  ? "bg-brand-500 text-white shadow-glow"
                  : "text-surface-500 hover:text-surface-700"
              }`}
            >
              Текст
            </button>
            {onAddNoteBlock && (
              <button
                onClick={() => { setActiveTab("note"); onAddNoteBlock(); }}
                className={`text-xs px-3 py-1.5 rounded-md font-medium transition-colors ${
                  activeTab === "note"
                    ? "bg-brand-500 text-white shadow-glow"
                    : "text-surface-500 hover:text-surface-700"
                }`}
              >
                Запись
              </button>
            )}
            <button
              onClick={() => { setActiveTab("image"); fileInputRef.current?.click(); }}
              className={`text-xs px-3 py-1.5 rounded-md font-medium transition-colors ${
                activeTab === "image"
                  ? "bg-brand-500 text-white shadow-glow"
                  : "text-surface-500 hover:text-surface-700"
              }`}
            >
              Изображения
            </button>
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

          {onToggleBank && (
            <button
              onClick={onToggleBank}
              className={`text-xs px-3 py-1.5 rounded-lg border font-medium transition-colors ${
                bankOpen
                  ? "bg-brand-500/15 border-brand-400 text-brand-600"
                  : "border-surface-200 text-surface-600 hover:border-brand-400 hover:bg-brand-500/15 hover:text-brand-600"
              }`}
            >
              📋 Задания
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {entries.length === 0 && floatingTasks.length === 0 && (
          <div className="flex flex-col items-center justify-center h-64 text-center">
            <div className="w-16 h-16 rounded-2xl bg-surface-100 flex items-center justify-center mb-4">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-surface-400">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <polyline points="10 9 9 9 8 9" />
              </svg>
            </div>
            <p className="text-sm font-medium text-surface-700 mb-1">Сцена пустая</p>
            <p className="text-xs text-surface-500 mb-4">Добавьте текстовый блок и перетащите задания из банка задач</p>
            <button
              onClick={onAddTextBlock}
              className="text-xs px-4 py-2 rounded-xl text-white font-medium transition-colors"
              style={{ backgroundColor: colorDef.accent }}
            >
              + Добавить текстовый блок
            </button>
          </div>
        )}

        <AnimatePresence>
          {entries.map((block, blockIndex) => {
            const isNote = !!block.data.reveal;
            const hasReplaceTasks = block.tasksByLayout.replace.length > 0;
            
            return (
              <motion.div
                key={block.id || `block-${blockIndex}`}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
                className="group"
                draggable={!!onReorderBlocks}
                onDragStart={(e) => handleBlockDragStart(e as unknown as React.DragEvent, blockIndex)}
                onDragOver={(e) => handleBlockDragOver(e as unknown as React.DragEvent, blockIndex)}
                onDragEnd={handleBlockDragEnd}
              >
                {/* Above tasks */}
                {block.tasksByLayout.above.length > 0 && (
                  <div className="ml-10 mb-2">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-[9px] font-bold uppercase tracking-wider text-surface-400">↑ сверху</span>
                      <div className="flex-1 h-px bg-surface-200" />
                    </div>
                    <TaskList tasks={block.tasksByLayout.above} startIndex={0} />
                  </div>
                )}

                {/* Main block row with left/right tasks */}
                <div className="flex items-start gap-2">
                  {/* Left tasks */}
                  {block.tasksByLayout.left.length > 0 && (
                    <div className="flex-shrink-0 w-36">
                      <div className="flex items-center gap-1 mb-1">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-surface-400">←</span>
                        <div className="flex-1 h-px bg-surface-200" />
                      </div>
                      <TaskList tasks={block.tasksByLayout.left} startIndex={block.tasksByLayout.above.length} compact />
                    </div>
                  )}

                  {/* Text block */}
                  <div className="flex-1 min-w-0">
                    <div
                      className={`flex items-start gap-4 p-4 rounded-xl border-2 transition-all ${
                        dragOverBlockId === block.id
                          ? "border-brand-400 bg-brand-500/10"
                          : isNote
                            ? "border-emerald-200 bg-emerald-50/30"
                            : "border-transparent hover:border-surface-200"
                      }`}
                      onDragOver={(e) => handleTextBlockDragOver(e, block.id)}
                      onDragLeave={handleTextBlockDragLeave}
                      onDrop={(e) => handleBlockDrop(e, block.id)}
                    >
                      <div className="flex flex-col items-center pt-1">
                        <span
                          className="text-[10px] font-bold rounded-full w-6 h-6 flex items-center justify-center cursor-grab active:cursor-grabbing"
                          style={{
                            color: isNote ? "#059669" : colorDef.accent,
                            backgroundColor: isNote ? "#d1fae5" : "#f1f5f9",
                          }}
                        >
                          {blockIndex + 1}
                        </span>
                        {blockIndex < entries.length - 1 && (
                          <div className="w-px h-8 bg-surface-200 mt-1" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        {hasReplaceTasks ? (
                          <div>
                            <div className="flex items-center gap-1.5 mb-1.5">
                              <span className="text-[9px] font-bold uppercase tracking-wider text-surface-400">T⇄ вместо текста</span>
                              <div className="flex-1 h-px bg-surface-200" />
                            </div>
                            <TaskList tasks={block.tasksByLayout.replace} startIndex={0} />
                          </div>
                        ) : editingTextId === block.id ? (
                          <div className="space-y-2">
                            <div className="flex gap-2 flex-wrap">
                              <button
                                onClick={() => onEditTextBlock(block.id, { variant: "heading" })}
                                className={`text-[11px] px-2 py-1 rounded ${
                                  block.data.variant === "heading"
                                    ? "text-white"
                                    : "bg-surface-100 text-surface-600"
                                }`}
                                style={block.data.variant === "heading" ? { backgroundColor: colorDef.accent } : {}}
                              >
                                Заголовок
                              </button>
                              <button
                                onClick={() => onEditTextBlock(block.id, { variant: "paragraph" })}
                                className={`text-[11px] px-2 py-1 rounded ${
                                  block.data.variant === "paragraph" && !block.data.reveal
                                    ? "text-white"
                                    : "bg-surface-100 text-surface-600"
                                }`}
                                style={block.data.variant === "paragraph" && !block.data.reveal ? { backgroundColor: colorDef.accent } : {}}
                              >
                                Текст
                              </button>
                              <button
                                onClick={() => onEditTextBlock(block.id, { variant: "paragraph", reveal: true, reveal_delay_ms: block.data.reveal_delay_ms ?? 2000 })}
                                className={`text-[11px] px-2 py-1 rounded ${
                                  block.data.reveal
                                    ? "text-white bg-emerald-500"
                                    : "bg-emerald-100 text-emerald-700"
                                }`}
                              >
                                Для записи
                              </button>
                            </div>

                            {block.data.reveal && (
                              <div className="flex items-center gap-2">
                                <label className="text-[11px] text-surface-600">Задержка (мс):</label>
                                <input
                                  type="number"
                                  value={block.data.reveal_delay_ms ?? 2000}
                                  onChange={(e) => onEditTextBlock(block.id, { reveal_delay_ms: Number(e.target.value) || 2000 })}
                                  className="w-20 border border-surface-200 rounded px-2 py-1 text-xs"
                                  min={500}
                                  step={500}
                                />
                                <span className="text-[10px] text-surface-500">
                                  Разделяй фразы через <code className="bg-surface-100 rounded px-1">..</code>
                                </span>
                              </div>
                            )}

                            <div className="space-y-2">
                              <div>
                                <p className="text-[10px] font-semibold text-surface-500 uppercase mb-1">Markdown</p>
                                <textarea
                                  value={block.data.text}
                                  onChange={(e) => onEditTextBlock(block.id, { text: e.target.value })}
                                  onBlur={() => setEditingTextId(null)}
                                  autoFocus
                                  placeholder={block.data.variant === "heading" ? "Заголовок…" : "==прочитать== или ++записать++ .. фразы"}
                                  rows={block.data.variant === "heading" ? 2 : 6}
                                  className={`w-full resize-none bg-surface-50 focus:outline-none placeholder:text-surface-400 border border-surface-200 rounded-lg px-3 py-2 font-mono ${
                                    block.data.variant === "heading"
                                      ? "text-sm font-bold text-surface-900 leading-tight"
                                      : "text-xs text-surface-700 leading-snug"
                                  }`}
                                />
                              </div>
                              <div>
                                <p className="text-[10px] font-semibold text-surface-500 uppercase mb-1">Превью</p>
                                <div className={`border border-surface-200 rounded-lg px-3 py-2 bg-surface-50 min-h-[60px] ${
                                  block.data.variant === "heading"
                                    ? "text-sm font-bold text-surface-900 leading-tight"
                                    : "text-xs text-surface-700 leading-snug"
                                }`}>
                                  <RichText text={block.data.text} />
                                </div>
                              </div>
                            </div>

                            <p className="text-[10px] text-surface-500">
                              <code className="bg-amber-100 text-amber-800 rounded px-1">==текст==</code> прочитать · {" "}
                              <code className="bg-emerald-100 text-emerald-800 rounded px-1">++текст++</code> записать
                            </p>
                          </div>
                        ) : (
                          <div
                            onClick={() => setEditingTextId(block.id)}
                            className="cursor-text"
                          >
                            {block.data.text ? (
                              <RichText
                                text={block.data.text}
                                className={
                                  block.data.variant === "heading"
                                    ? "text-lg font-bold text-surface-900 leading-tight"
                                    : "text-sm text-surface-700 leading-snug"
                                }
                              />
                            ) : (
                              <span className="text-surface-400 italic text-sm">
                                {block.data.variant === "heading" ? "Заголовок…" : "Текст блока…"}
                              </span>
                            )}
                            {block.data.reveal && (
                              <span className="inline-block mt-1 text-[10px] font-semibold text-emerald-600 bg-emerald-100 rounded px-1.5 py-0.5">
                                Для записи · {(block.data.reveal_delay_ms ?? 2000) / 1000}с
                              </span>
                            )}
                          </div>
                        )}

                        {block.images && block.images.length > 0 && (
                          <div className="mt-2 flex gap-2 flex-wrap">
                            {block.images.map((img) => (
                              <div key={img.id} className="relative group/img">
                                <img
                                  src={img.data.url}
                                  alt={img.data.alt ?? ""}
                                  className="max-h-32 rounded-lg border border-surface-200 object-contain"
                                />
                                {onDeleteImage && (
                                  <button
                                    onClick={(e) => { e.stopPropagation(); onDeleteImage(img.id); }}
                                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center text-xs opacity-0 group-hover/img:opacity-100 transition-opacity"
                                  >
                                    ×
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => onDeleteTextBlock(block.id)}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-surface-400 hover:text-rose-500 hover:bg-rose-50 transition-colors"
                          title="Удалить блок"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Right tasks */}
                  {block.tasksByLayout.right.length > 0 && (
                    <div className="flex-shrink-0 w-36">
                      <div className="flex items-center gap-1 mb-1">
                        <div className="flex-1 h-px bg-surface-200" />
                        <span className="text-[9px] font-bold uppercase tracking-wider text-surface-400">→</span>
                      </div>
                      <TaskList tasks={block.tasksByLayout.right} startIndex={block.tasksByLayout.above.length} compact />
                    </div>
                  )}
                </div>

                {/* Below tasks */}
                {block.tasksByLayout.below.length > 0 && (
                  <div className="ml-10 mt-2">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-[9px] font-bold uppercase tracking-wider text-surface-400">↓ снизу</span>
                      <div className="flex-1 h-px bg-surface-200" />
                    </div>
                    <TaskList tasks={block.tasksByLayout.below} startIndex={block.tasksByLayout.above.length + block.tasksByLayout.left.length + block.tasksByLayout.right.length + block.tasksByLayout.replace.length} />
                  </div>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>

        {floatingImages.length > 0 && (
          <div
            className="border-t border-dashed border-surface-200 pt-4"
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleFloatingDrop}
          >
            <p className="text-xs font-medium text-surface-500 mb-2">Картинки без привязки (перетащи к блоку)</p>
            <div className="flex gap-2 flex-wrap">
              {floatingImages.map((img) => (
                <div
                  key={img.id}
                  draggable
                  onDragStart={(e) => handleImageDragStart(e as unknown as React.DragEvent, img.id)}
                  className={`relative group/img ${draggingImageId === img.id ? "opacity-50" : ""}`}
                  style={{ cursor: "grab" }}
                >
                  <img
                    src={img.data.url}
                    alt={img.data.alt ?? ""}
                    className="max-h-24 rounded-lg border border-amber-200 object-contain"
                  />
                  {onDeleteImage && (
                    <button
                      onClick={() => onDeleteImage(img.id)}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center text-xs opacity-0 group-hover/img:opacity-100 transition-opacity"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {floatingTasks.length > 0 && (
          <div
            className="border-t border-dashed border-surface-200 pt-4"
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleFloatingDrop}
          >
            <p className="text-xs font-medium text-surface-500 mb-2">Задания без блока (перетащи к блоку)</p>
            <div className="space-y-2">
              {floatingTasks.map((task) => (
                <div
                  key={task.id}
                  draggable
                  onDragStart={(e) => handleTaskDragStart(e as unknown as React.DragEvent, task.id)}
                  className={`flex items-center gap-3 p-3 rounded-xl border border-amber-200 bg-amber-50/50 ${
                    draggingTaskId === task.id ? "opacity-50" : ""
                  }`}
                  style={{ cursor: "grab" }}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      {task.data.task.oge_task_number && (
                        <span className="text-[11px] font-bold text-amber-600 bg-amber-100 rounded px-1.5 py-0.5">
                          №{task.data.task.oge_task_number}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-surface-700 leading-snug line-clamp-2">{task.data.task.title}</p>
                  </div>
                  <button
                    onClick={() => onDeleteTask(task.id)}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-surface-400 hover:text-rose-500 hover:bg-rose-50 transition-colors"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
