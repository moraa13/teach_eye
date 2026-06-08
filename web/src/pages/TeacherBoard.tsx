import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";

import SceneList from "../components/lesson/SceneList";
import SceneBoardView from "../components/lesson/SceneBoardView";
import PreviewArea from "../components/lesson/PreviewArea";
import BankSidebar from "../components/BankSidebar";
import TeacherLayout from "../components/TeacherLayout";
import { lessonApi, runApi, uploadApi } from "../api";
import { useRosterStore } from "../stores/roster";
import {
  isLegacyFormat,
  splitLegacyBlob,
  readSceneBlob,
  buildLessonPayloadPerScene,
  type BoardBlob,
} from "../components/canvas/boardPersist";
import type { BankTask, Lesson, LessonRun, Scene, SceneColor } from "../types";
import type { TextBlockNodeData } from "../stores/board";

function generateId(prefix: string): string {
  const unique = typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID().slice(0, 8)
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${unique}`;
}

// Classes are fetched from the server via useRosterStore (see LaunchPanel below).

function LaunchPanel({
  lesson,
  onClose,
}: {
  lesson: Lesson | null;
  onClose: () => void;
}) {
  const nav = useNavigate();
  const { classes: allClasses, fetchClasses } = useRosterStore();
  const [className, setClassName] = useState("");
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<LessonRun | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => { fetchClasses(); }, [fetchClasses]);

  let assignedCount = 0;
  if (lesson?.scenes) {
    for (const scene of lesson.scenes) {
      const blob = readSceneBlob(scene);
      if (blob) {
        assignedCount += blob.nodes.filter((n) => n.type === "task").length;
      }
    }
  }

  function copyCode() {
    if (!run?.access_code) return;
    navigator.clipboard.writeText(run.access_code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  async function launch() {
    if (!lesson) return;
    setLaunching(true);
    setError(null);
    try {
      const env = await runApi.create(lesson.id, className);
      setRun((env as any)?.run ?? env);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Не удалось запустить урок");
    } finally {
      setLaunching(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ type: "spring", stiffness: 340, damping: 30 }}
      className="absolute right-0 top-0 bottom-0 w-72 bg-white border-l border-surface-200 shadow-xl z-20 flex flex-col"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-surface-100">
        <h2 className="font-semibold text-surface-900 text-sm">
          {run ? "Урок идёт" : "Запуск урока"}
        </h2>
        <button onClick={onClose} className="text-surface-500 hover:text-surface-900 text-lg leading-none">✕</button>
      </div>

      <div className="p-4 space-y-3 flex-1">
        {lesson && (
          <p className="text-xs text-surface-600 font-medium truncate">{lesson.title}</p>
        )}

        {!run ? (
          <>
            <div className="rounded-lg bg-surface-50 px-3 py-2 text-xs text-surface-700">
              <span className="font-semibold text-brand-600">{assignedCount}</span> задач уйдёт ученикам
            </div>

            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Класс</label>
              <select
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full border border-surface-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:border-brand-400 text-surface-900"
              >
                <option value="">— выбери класс —</option>
                {allClasses.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            {error && (
              <p className="text-xs text-rose-600 bg-rose-50 rounded-lg px-2.5 py-2">{error}</p>
            )}

            <button
              onClick={launch}
              disabled={!lesson || launching}
              className="w-full py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
            >
              {launching ? "Запуск…" : "▶ Запустить урок"}
            </button>
          </>
        ) : (
          <>
            <div className="rounded-xl bg-brand-500 p-4 text-white">
              <p className="text-[11px] font-medium text-brand-200 mb-1 uppercase tracking-wide">Код урока</p>
              <div className="flex items-center gap-2">
                <p className="text-3xl font-black tracking-[0.2em] font-mono leading-none">
                  {run.access_code}
                </p>
                <button
                  onClick={copyCode}
                  className={`ml-auto px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    copied ? "bg-emerald-400 text-white" : "bg-white/20 hover:bg-white/30 text-white"
                  }`}
                >
                  {copied ? "✓" : "📋"}
                </button>
              </div>
              <p className="text-[11px] text-brand-300 mt-2">
                localhost:5173/student
              </p>
            </div>

            <button
              onClick={() => nav(`/teacher/live/${run.id}`)}
              className="w-full py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors"
            >
              Открыть управление →
            </button>

            <button
              onClick={() => setRun(null)}
              className="w-full py-2 rounded-xl border border-surface-200 text-surface-700 text-xs hover:bg-surface-50 transition-colors"
            >
              Запустить ещё раз
            </button>
          </>
        )}
      </div>
    </motion.div>
  );
}

export default function TeacherBoard() {
  const nav = useNavigate();
  const [searchParams] = useSearchParams();

  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [bankOpen, setBankOpen] = useState(false);
  const [launchOpen, setLaunchOpen] = useState(false);
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [sceneBlobs, setSceneBlobs] = useState<Map<number, BoardBlob>>(new Map());

  const [editingTitle, setEditingTitle] = useState(false);
  const [editTitleValue, setEditTitleValue] = useState("");
  const [boardWidth, setBoardWidth] = useState<number | null>(null);
  const [isResizing, setIsResizing] = useState(false);

  const saveTimer = useRef<number | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);

  // Load lesson
  useEffect(() => {
    const id = searchParams.get("lesson");
    if (!id) return;

    lessonApi.get(Number(id))
      .then((l) => {
        let loadedLesson = l;

        if (isLegacyFormat(l)) {
          loadedLesson = splitLegacyBlob(l);
        }

        setLesson(loadedLesson);

        const blobs = new Map<number, BoardBlob>();
        loadedLesson.scenes?.forEach((scene, idx) => {
          const blob = readSceneBlob(scene);
          if (blob) blobs.set(idx, blob);
        });
        setSceneBlobs(blobs);
      })
      .catch(() => {});
  }, [searchParams]);

  // Unified auto-save: triggers on blob changes OR lesson structure changes
  useEffect(() => {
    if (!lesson) return;

    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const payload = buildLessonPayloadPerScene(lesson, sceneBlobs);
      lessonApi.update(lesson.id, payload).catch(() => {});
    }, 800);

    return () => window.clearTimeout(saveTimer.current);
  }, [sceneBlobs, lesson]);

  function handleTitleClick() {
    if (!lesson) return;
    setEditTitleValue(lesson.title);
    setEditingTitle(true);
  }

  function handleTitleSave() {
    if (!lesson || !editTitleValue.trim()) {
      setEditingTitle(false);
      return;
    }
    const newTitle = editTitleValue.trim();
    setLesson({ ...lesson, title: newTitle });
    setEditingTitle(false);

    const payload = buildLessonPayloadPerScene({ ...lesson, title: newTitle }, sceneBlobs);
    lessonApi.update(lesson.id, payload).catch(() => {});
  }

  function handleTitleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      handleTitleSave();
    } else if (e.key === "Escape") {
      setEditingTitle(false);
    }
  }

  const activeScene = lesson?.scenes?.[activeSceneIndex] ?? null;
  const currentBlob = sceneBlobs.get(activeSceneIndex) ?? { nodes: [], edges: [] };
  const taskCount = currentBlob.nodes.filter((n) => n.type === "task").length;

  const updateBlob = useCallback(
    (updater: (blob: BoardBlob) => BoardBlob) => {
      setSceneBlobs((prev) => {
        const next = new Map(prev);
        const current = next.get(activeSceneIndex) ?? { nodes: [], edges: [] };
        next.set(activeSceneIndex, updater(current));
        return next;
      });
    },
    [activeSceneIndex],
  );

  const handleSceneSelect = useCallback((index: number) => {
    setActiveSceneIndex(index);
  }, []);

  const handleSceneAdd = useCallback(() => {
    if (!lesson) return;
    const newScene: Scene = {
      id: Date.now(),
      title: `Сцена ${(lesson.scenes?.length ?? 0) + 1}`,
      scene_type: "board",
      order_index: lesson.scenes?.length ?? 0,
      layout: { board: { nodes: [], edges: [] } },
      notes_text: "",
      widgets: [],
      color: "blue",
    };
    const newLesson = { ...lesson, scenes: [...(lesson.scenes ?? []), newScene] };
    setLesson(newLesson);
    setActiveSceneIndex(newLesson.scenes!.length - 1);
  }, [lesson]);

  const handleSceneReorder = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (!lesson?.scenes) return;
      const scenes = [...lesson.scenes];
      const [moved] = scenes.splice(fromIndex, 1);
      scenes.splice(toIndex, 0, moved);

      const reorderedScenes = scenes.map((s, i) => ({ ...s, order_index: i }));
      setLesson({ ...lesson, scenes: reorderedScenes });

      const newBlobs = new Map<number, BoardBlob>();
      reorderedScenes.forEach((_, idx) => {
        const oldIdx = idx === toIndex ? fromIndex : idx < toIndex ? idx : idx + 1;
        const blob = sceneBlobs.get(oldIdx === fromIndex ? toIndex : oldIdx);
        if (blob) newBlobs.set(idx, blob);
      });
      setSceneBlobs(newBlobs);

      if (activeSceneIndex === fromIndex) {
        setActiveSceneIndex(toIndex);
      } else if (fromIndex < activeSceneIndex && toIndex >= activeSceneIndex) {
        setActiveSceneIndex(activeSceneIndex - 1);
      } else if (fromIndex > activeSceneIndex && toIndex <= activeSceneIndex) {
        setActiveSceneIndex(activeSceneIndex + 1);
      }
    },
    [lesson, sceneBlobs, activeSceneIndex],
  );

  const handleSceneColorChange = useCallback(
    (index: number, color: SceneColor) => {
      if (!lesson?.scenes) return;
      const newScenes = lesson.scenes.map((s, i) =>
        i === index ? { ...s, color } : s,
      );
      setLesson({ ...lesson, scenes: newScenes });
    },
    [lesson],
  );

  const handleAddTextBlock = useCallback(() => {
    const id = generateId("text");
    const newNode = {
      id,
      type: "text",
      position: { x: 0, y: 0 },
      data: { kind: "text" as const, text: "", variant: "heading" as const },
    };

    updateBlob((blob) => ({
      nodes: [...blob.nodes, newNode],
      edges: blob.edges,
    }));
  }, [updateBlob]);

  const handleAddNoteBlock = useCallback(() => {
    const id = generateId("text-note");
    const newNode = {
      id,
      type: "text",
      position: { x: 0, y: 0 },
      data: {
        kind: "text" as const,
        text: "",
        variant: "paragraph" as const,
        reveal: true,
        reveal_delay_ms: 2000,
      },
    };

    updateBlob((blob) => ({
      nodes: [...blob.nodes, newNode],
      edges: blob.edges,
    }));
  }, [updateBlob]);

  const handleEditTextBlock = useCallback(
    (id: string, patch: Partial<TextBlockNodeData>) => {
      updateBlob((blob) => ({
        nodes: blob.nodes.map((n) =>
          n.id === id ? { ...n, data: { ...n.data, ...patch } } : n,
        ),
        edges: blob.edges,
      }));
    },
    [updateBlob],
  );

  const handleDeleteTextBlock = useCallback(
    (id: string) => {
      updateBlob((blob) => ({
        nodes: blob.nodes.filter((n) => n.id !== id),
        edges: blob.edges.filter((e) => e.source !== id && e.target !== id),
      }));
    },
    [updateBlob],
  );

  const handleAddTask = useCallback(
    (task: BankTask, textBlockId?: string) => {
      const id = generateId(`task-bank-${task.id}`);

      // Find the last text block to attach to, or use the provided one
      const blob = sceneBlobs.get(activeSceneIndex) ?? { nodes: [], edges: [] };
      const textBlocks = blob.nodes.filter((n) => n.type === "text");
      const targetTextBlockId = textBlockId ?? (textBlocks.length > 0 ? textBlocks[textBlocks.length - 1].id : undefined);

      const taskCountInScene = blob.nodes.filter((n) => n.type === "task").length;

      const newNode = {
        id,
        type: "task",
        position: { x: 0, y: 0 },
        data: {
          kind: "task" as const,
          task,
          target: "everyone" as const,
          order_in_scene: taskCountInScene,
        },
      };

      const newEdges = targetTextBlockId
        ? [...blob.edges, { id: `edge-${id}`, source: targetTextBlockId, target: id, animated: true }]
        : blob.edges;

      setSceneBlobs((prev) => {
        const next = new Map(prev);
        next.set(activeSceneIndex, {
          nodes: [...blob.nodes, newNode],
          edges: newEdges,
        });
        return next;
      });
    },
    [activeSceneIndex, sceneBlobs],
  );

  const handleDeleteTask = useCallback(
    (id: string) => {
      updateBlob((blob) => ({
        nodes: blob.nodes.filter((n) => n.id !== id),
        edges: blob.edges.filter((e) => e.target !== id),
      }));
    },
    [updateBlob],
  );

  const handleEditTask = useCallback(
    (id: string, patch: Record<string, unknown>) => {
      updateBlob((blob) => ({
        nodes: blob.nodes.map((n) =>
          n.id === id && n.type === "task"
            ? { ...n, data: { ...n.data, ...patch } }
            : n,
        ),
        edges: blob.edges,
      }));
    },
    [updateBlob],
  );

  const handleDeleteAllTasks = useCallback(() => {
    updateBlob((blob) => ({
      nodes: blob.nodes.filter((n) => n.type !== "task"),
      edges: blob.edges.filter((e) => {
        const sourceIsTask = blob.nodes.some((n) => n.id === e.source && n.type === "task");
        const targetIsTask = blob.nodes.some((n) => n.id === e.target && n.type === "task");
        return !sourceIsTask && !targetIsTask;
      }),
    }));
  }, [updateBlob]);

  const handleUploadImage = useCallback(async (file: Blob, attachToBlockId?: string) => {
    try {
      const result = await uploadApi.image(file);
      const imgId = generateId("img");
      const newNode = {
        id: imgId,
        type: "image",
        position: { x: 0, y: 0 },
        data: { kind: "image" as const, url: result.url },
      };

      const blob = sceneBlobs.get(activeSceneIndex) ?? { nodes: [], edges: [] };
      const textBlocks = blob.nodes.filter((n) => n.type === "text");
      const targetId = attachToBlockId ?? (textBlocks.length > 0 ? textBlocks[textBlocks.length - 1].id : undefined);

      const newEdges = targetId
        ? [...blob.edges, { id: `edge-img-${imgId}`, source: targetId, target: imgId }]
        : blob.edges;

      setSceneBlobs((prev) => {
        const next = new Map(prev);
        next.set(activeSceneIndex, {
          nodes: [...blob.nodes, newNode],
          edges: newEdges,
        });
        return next;
      });
    } catch {
      /* ignore upload errors */
    }
  }, [activeSceneIndex, sceneBlobs]);

  const handleDeleteImage = useCallback((id: string) => {
    updateBlob((blob) => ({
      nodes: blob.nodes.filter((n) => n.id !== id),
      edges: blob.edges.filter((e) => e.source !== id && e.target !== id),
    }));
  }, [updateBlob]);

  const handleReorderBlocks = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    updateBlob((blob) => {
      const textNodes = blob.nodes.filter((n) => n.type === "text");
      const otherNodes = blob.nodes.filter((n) => n.type !== "text");
      if (fromIndex >= textNodes.length || toIndex >= textNodes.length) return blob;
      const [moved] = textNodes.splice(fromIndex, 1);
      textNodes.splice(toIndex, 0, moved);
      return { nodes: [...textNodes, ...otherNodes], edges: blob.edges };
    });
  }, [updateBlob]);

  const handleMoveTask = useCallback((taskId: string, toTextBlockId: string | null) => {
    updateBlob((blob) => {
      const newEdges = blob.edges.filter((e) => e.target !== taskId);
      if (toTextBlockId) {
        newEdges.push({ id: `edge-${taskId}-${Date.now()}`, source: toTextBlockId, target: taskId });
      }
      return { nodes: blob.nodes, edges: newEdges };
    });
  }, [updateBlob]);

  const handleMoveImage = useCallback((imageId: string, toTextBlockId: string | null) => {
    updateBlob((blob) => {
      const newEdges = blob.edges.filter((e) => e.target !== imageId);
      if (toTextBlockId) {
        newEdges.push({ id: `edge-${imageId}-${Date.now()}`, source: toTextBlockId, target: imageId });
      }
      return { nodes: blob.nodes, edges: newEdges };
    });
  }, [updateBlob]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const raw = e.dataTransfer.getData("application/teacheye-task");
      if (raw) {
        const task = JSON.parse(raw) as BankTask;
        handleAddTask(task);
        return;
      }
      const files = e.dataTransfer.files;
      if (files.length > 0) {
        const file = files[0];
        if (file.type.startsWith("image/")) {
          handleUploadImage(file);
        }
      }
    },
    [handleAddTask, handleUploadImage],
  );

  useEffect(() => {
    function handlePaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleUploadImage(file);
          }
          break;
        }
      }
    }
    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [handleUploadImage]);

  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);

    const startX = e.clientX;
    const startWidth = containerRef.current?.querySelector("[data-board]")?.getBoundingClientRect().width ?? 0;

    function handleMouseMove(e: MouseEvent) {
      const delta = e.clientX - startX;
      const newWidth = Math.max(300, Math.min(startWidth + delta, window.innerWidth * 0.6));
      setBoardWidth(newWidth);
    }

    function handleMouseUp() {
      setIsResizing(false);
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    }

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  const actions = (
    <>
      <button
        onClick={() => nav("/teacher/library")}
        className="text-sm font-medium px-3 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:border-brand-400 transition-colors"
      >
        ← Библиотека
      </button>

      {lesson && (
        <button
          onClick={() => { setBankOpen(false); setLaunchOpen((v) => !v); }}
          className={`text-sm font-medium px-3 py-1.5 rounded-lg border transition-colors ${
            launchOpen
              ? "bg-brand-50 border-brand-400 text-brand-600"
              : "border-surface-200 text-surface-700 hover:border-brand-400"
          }`}
        >
          ▶ Запустить
        </button>
      )}

      <button
        onClick={() => { setLaunchOpen(false); setBankOpen((v) => !v); }}
        className={`text-sm font-medium px-3 py-1.5 rounded-lg border transition-colors ${
          bankOpen
            ? "bg-brand-50 border-brand-400 text-brand-600"
            : "border-surface-200 text-surface-700 hover:border-brand-400"
        }`}
      >
        📋 Задания
      </button>
    </>
  );

  const titleElement = lesson ? (
    editingTitle ? (
      <input
        type="text"
        value={editTitleValue}
        onChange={(e) => setEditTitleValue(e.target.value)}
        onBlur={handleTitleSave}
        onKeyDown={handleTitleKeyDown}
        autoFocus
        className="text-lg font-bold text-surface-900 bg-transparent border-b-2 border-brand-400 outline-none px-1 py-0.5 min-w-[200px]"
      />
    ) : (
      <button
        onClick={handleTitleClick}
        className="text-lg font-bold text-surface-900 hover:text-brand-600 transition-colors text-left"
        title="Нажмите, чтобы переименовать"
      >
        {lesson.title}
      </button>
    )
  ) : "Редактор";

  return (
    <TeacherLayout title={titleElement} actions={actions}>
      <div className="h-full flex" ref={containerRef}>
        {!lesson ? (
          <div className="flex-1 flex items-center justify-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="text-center space-y-4"
            >
              <p className="text-5xl">📋</p>
              <p className="text-surface-700 font-semibold text-lg">Урок не выбран</p>
              <button
                onClick={() => nav("/teacher/library")}
                className="px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors"
              >
                Открыть библиотеку
              </button>
            </motion.div>
          </div>
        ) : (
          <>
            <SceneList
              scenes={lesson.scenes ?? []}
              activeIndex={activeSceneIndex}
              onSelect={handleSceneSelect}
              onAdd={handleSceneAdd}
              onReorder={handleSceneReorder}
              onColorChange={handleSceneColorChange}
            />

            <SceneBoardView
              scene={activeScene}
              sceneIndex={activeSceneIndex}
              blob={currentBlob}
              sceneColor={activeScene?.color}
              boardWidth={boardWidth ?? undefined}
              onAddTextBlock={handleAddTextBlock}
              onAddNoteBlock={handleAddNoteBlock}
              onEditTextBlock={handleEditTextBlock}
              onDeleteTextBlock={handleDeleteTextBlock}
              onAddTask={handleAddTask}
              onDeleteTask={handleDeleteTask}
              onEditTask={handleEditTask}
              onDeleteImage={handleDeleteImage}
              onReorderBlocks={handleReorderBlocks}
              onMoveTask={handleMoveTask}
              onMoveImage={handleMoveImage}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
            />

            <div
              className={`w-1 flex-shrink-0 cursor-col-resize relative group ${isResizing ? "bg-brand-400" : "bg-transparent"}`}
              onMouseDown={handleResizeStart}
            >
              <div className="absolute inset-y-0 -left-1 -right-1 group-hover:bg-brand-100/30 transition-colors" />
              <div className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-1 h-8 rounded-full transition-all ${
                isResizing ? "bg-brand-500 h-12" : "bg-surface-300 group-hover:bg-brand-400 group-hover:h-10"
              }`} />
            </div>

            <PreviewArea
              blob={currentBlob}
              sceneTitle={activeScene?.title}
              sceneIndex={activeSceneIndex}
            />

            <AnimatePresence>
              {bankOpen && (
                <BankSidebar
                  open={bankOpen}
                  onClose={() => setBankOpen(false)}
                  onAddTask={handleAddTask}
                  sceneColor={activeScene?.color}
                  onDeleteTasks={handleDeleteAllTasks}
                  taskCount={taskCount}
                />
              )}
            </AnimatePresence>

            <AnimatePresence>
              {launchOpen && (
                <LaunchPanel lesson={lesson} onClose={() => setLaunchOpen(false)} />
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </TeacherLayout>
  );
}
