import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";

import SceneCanvasEditor from "../components/lesson/SceneCanvasEditor";
import PreviewArea from "../components/lesson/PreviewArea";
import ScenePlayPreview from "../components/lesson/ScenePlayPreview";
import BankSidebar from "../components/BankSidebar";
import ParagraphInsertSidebar, { type ParagraphChunkInsertion } from "../components/materials/ParagraphInsertSidebar";
import TeacherLayout from "../components/TeacherLayout";
import { lessonApi, runApi, uploadApi } from "../api";
import { useRosterStore } from "../stores/roster";
import { useBoardStore } from "../stores/board";
import {
  isLegacyFormat,
  splitLegacyBlob,
  readSceneBlob,
  buildLessonPayloadPerScene,
  type BoardBlob,
} from "../components/canvas/boardPersist";
import { nextCascadeY, migrateZeroPositions, needsMigration, type ScenePreset } from "../components/lesson/sceneLayout";
import type { TextbookTemplate } from "../components/lesson/SceneCanvasEditor";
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
      className="absolute right-0 top-0 bottom-0 w-72 bg-surface-50 border-l border-surface-200 shadow-xl z-20 flex flex-col"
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
                className="w-full border border-surface-200 rounded-xl px-3 py-2 text-sm bg-surface-50 focus:outline-none focus:border-brand-400 text-surface-900"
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
              className="w-full py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-300 shadow-glow disabled:opacity-40 transition-colors"
            >
              {launching ? "Запуск…" : "▶ Запустить урок"}
            </button>
          </>
        ) : (
          <>
            <div className="rounded-xl bg-brand-500 p-4 text-white shadow-glow">
              <p className="text-[11px] font-medium text-white/70 mb-1 uppercase tracking-wide">Код урока</p>
              <div className="flex items-center gap-2">
                <p className="text-3xl font-black tracking-[0.2em] font-mono leading-none">
                  {run.access_code}
                </p>
                <button
                  onClick={copyCode}
                  className={`ml-auto px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    copied ? "bg-emerald-400 text-white" : "bg-surface-0/20 hover:bg-surface-0/30 text-white"
                  }`}
                >
                  {copied ? "✓" : "📋"}
                </button>
              </div>
              <p className="text-[11px] text-white/60 mt-2">
                {window.location.origin}/student
              </p>
            </div>

            <button
              onClick={() => nav(`/teacher/live/${run.id}`)}
              className="w-full py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-300 shadow-glow transition-colors"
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
  const [paragraphOpen, setParagraphOpen] = useState(false);
  const [launchOpen, setLaunchOpen] = useState(false);
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [sceneBlobs, setSceneBlobs] = useState<Map<number, BoardBlob>>(new Map());

  const [editingTitle, setEditingTitle] = useState(false);
  const [editTitleValue, setEditTitleValue] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const [undoStack, setUndoStack] = useState<Map<number, BoardBlob>[]>([]);
  const [redoStack, setRedoStack] = useState<Map<number, BoardBlob>[]>([]);
  const [playPreviewOpen, setPlayPreviewOpen] = useState(false);

  const saveTimer = useRef<number | undefined>(undefined);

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
          if (blob) {
            blobs.set(idx, needsMigration(blob) ? migrateZeroPositions(blob) : blob);
          }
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
    (updater: (blob: BoardBlob) => BoardBlob, skipUndo = false) => {
      setSceneBlobs((prev) => {
        if (!skipUndo) {
          setUndoStack((stack) => {
            const newStack = [...stack, new Map(prev)];
            return newStack.slice(-50);
          });
          setRedoStack([]);
        }
        const next = new Map(prev);
        const current = next.get(activeSceneIndex) ?? { nodes: [], edges: [] };
        next.set(activeSceneIndex, updater(current));
        return next;
      });
    },
    [activeSceneIndex],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const prev = stack[stack.length - 1];
      setRedoStack((redo) => [...redo, new Map(sceneBlobs)]);
      setSceneBlobs(prev);
      return stack.slice(0, -1);
    });
  }, [sceneBlobs]);

  const handleRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setUndoStack((undo) => [...undo, new Map(sceneBlobs)]);
      setSceneBlobs(next);
      return stack.slice(0, -1);
    });
  }, [sceneBlobs]);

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

  const handleSceneTypeChange = useCallback(
    (index: number, sceneType: string) => {
      if (!lesson?.scenes) return;
      const newScenes = lesson.scenes.map((s, i) =>
        i === index ? { ...s, scene_type: sceneType } : s,
      );
      setLesson({ ...lesson, scenes: newScenes });
    },
    [lesson],
  );

  const handleSceneDelete = useCallback(
    (index: number) => {
      if (!lesson?.scenes || lesson.scenes.length <= 1) return;
      const newScenes = lesson.scenes
        .filter((_, i) => i !== index)
        .map((s, i) => ({ ...s, order_index: i }));
      setLesson({ ...lesson, scenes: newScenes });

      const newBlobs = new Map<number, BoardBlob>();
      let newIdx = 0;
      for (let i = 0; i < lesson.scenes.length; i++) {
        if (i === index) continue;
        const b = sceneBlobs.get(i);
        if (b) newBlobs.set(newIdx, b);
        newIdx++;
      }
      setSceneBlobs(newBlobs);
      setActiveSceneIndex((prev) => Math.max(0, Math.min(newScenes.length - 1, prev > index ? prev - 1 : prev)));
    },
    [lesson, sceneBlobs],
  );

  const handleAddTextBlock = useCallback(() => {
    const id = generateId("text");
    const y = nextCascadeY(sceneBlobs.get(activeSceneIndex) ?? { nodes: [], edges: [] });
    const newNode = {
      id,
      type: "text",
      position: { x: 40, y },
      data: { kind: "text" as const, text: "", variant: "heading" as const },
    };

    updateBlob((blob) => ({
      nodes: [...blob.nodes, newNode],
      edges: blob.edges,
    }));
  }, [updateBlob, sceneBlobs, activeSceneIndex]);

  const handleAddNoteBlock = useCallback(() => {
    const id = generateId("text-note");
    const y = nextCascadeY(sceneBlobs.get(activeSceneIndex) ?? { nodes: [], edges: [] });
    const newNode = {
      id,
      type: "text",
      position: { x: 40, y },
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
  }, [updateBlob, sceneBlobs, activeSceneIndex]);

  const handleAddTemplate = useCallback(
    (template: TextbookTemplate) => {
      const blob = sceneBlobs.get(activeSceneIndex) ?? { nodes: [], edges: [] };
      const baseY = nextCascadeY(blob);
      const newNodes = template.blocks.map((block, i) => ({
        id: generateId(`text-${template.id}-${i}`),
        type: "text" as const,
        position: { x: block.offsetX, y: baseY + block.offsetY },
        data: {
          kind: "text" as const,
          text: block.text,
          variant: block.variant,
          reveal: block.reveal ?? false,
          reveal_delay_ms: block.reveal_delay_ms ?? 2000,
        },
      }));

      updateBlob((b) => ({
        nodes: [...b.nodes, ...newNodes],
        edges: b.edges,
      }));
    },
    [updateBlob, sceneBlobs, activeSceneIndex],
  );

  const handleApplyPreset = useCallback(
    (preset: ScenePreset) => {
      const blob = sceneBlobs.get(activeSceneIndex) ?? { nodes: [], edges: [] };
      const baseY = nextCascadeY(blob);
      const newNodes: typeof blob.nodes = [];
      const textBlockIds: string[] = [];

      for (const block of preset.blocks) {
        if (block.type === "text") {
          const nodeId = generateId(`preset-${preset.id}-${block.id}`);
          newNodes.push({
            id: nodeId,
            type: "text",
            position: { x: block.x, y: baseY + block.y },
            data: {
              kind: "text" as const,
              text: block.text ?? "",
              variant: block.variant ?? "paragraph",
              style: block.style ?? "plain",
              fontSize: block.fontSize ?? "md",
              size: block.w ? { w: block.w } : undefined,
              reveal: false,
            },
          });
          textBlockIds.push(nodeId);
        } else if (block.type === "task-slot") {
          const nodeId = generateId(`preset-slot-${preset.id}-${block.id}`);
          newNodes.push({
            id: nodeId,
            type: "text",
            position: { x: block.x, y: baseY + block.y },
            data: {
              kind: "text" as const,
              text: "\u27f5 \u043f\u0435\u0440\u0435\u0442\u0430\u0449\u0438\u0442\u0435 \u0437\u0430\u0434\u0430\u0447\u0443 \u0438\u0437 \u0431\u0430\u043d\u043a\u0430",
              variant: "paragraph" as const,
              style: "info" as const,
              fontSize: "sm" as const,
              size: { w: 320 },
              reveal: false,
            },
          });
        }
      }

      updateBlob((b) => ({
        nodes: [...b.nodes, ...newNodes],
        edges: b.edges,
      }));
    },
    [updateBlob, sceneBlobs, activeSceneIndex],
  );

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
    (task: BankTask, textBlockId?: string, dropPosition?: { x: number; y: number }) => {
      const id = generateId(`task-bank-${task.id}`);

      setSceneBlobs((prev) => {
        const blob = prev.get(activeSceneIndex) ?? { nodes: [], edges: [] };
        const textBlocks = blob.nodes.filter((n) => n.type === "text");
        const targetTextBlockId = textBlockId ?? (textBlocks.length > 0 ? textBlocks[textBlocks.length - 1].id : undefined);
        const taskCountInScene = blob.nodes.filter((n) => n.type === "task").length;
        const y = dropPosition?.y ?? nextCascadeY(blob);
        const x = dropPosition?.x ?? 500;

        const newNode = {
          id,
          type: "task",
          position: { x, y },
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

        const next = new Map(prev);
        next.set(activeSceneIndex, {
          nodes: [...blob.nodes, newNode],
          edges: newEdges,
        });
        return next;
      });
    },
    [activeSceneIndex],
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

  const handleUploadImage = useCallback(async (file: Blob, attachToBlockId?: string, dropPosition?: { x: number; y: number }) => {
    try {
      const result = await uploadApi.image(file);
      const imgId = generateId("img");

      setSceneBlobs((prev) => {
        const blob = prev.get(activeSceneIndex) ?? { nodes: [], edges: [] };
        const textBlocks = blob.nodes.filter((n) => n.type === "text");
        const targetId = attachToBlockId ?? (textBlocks.length > 0 ? textBlocks[textBlocks.length - 1].id : undefined);
        const y = dropPosition?.y ?? nextCascadeY(blob);
        const x = dropPosition?.x ?? 40;

        const newNode = {
          id: imgId,
          type: "image",
          position: { x, y },
          data: { kind: "image" as const, url: result.url },
        };

        const newEdges = targetId
          ? [...blob.edges, { id: `edge-img-${imgId}`, source: targetId, target: imgId }]
          : blob.edges;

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
  }, [activeSceneIndex]);

  const handleDeleteImage = useCallback((id: string) => {
    updateBlob((blob) => ({
      nodes: blob.nodes.filter((n) => n.id !== id),
      edges: blob.edges.filter((e) => e.source !== id && e.target !== id),
    }));
  }, [updateBlob]);

  const handleInsertParagraphChunk = useCallback(
    (insertion: ParagraphChunkInsertion, chunkId: number) => {
      // Все три ветки (text/image/task) кладём в ОДНУ мутацию blob — это гарантирует, что
      // подряд вставленные чанки не накладываются друг на друга по Y: каскад считается от
      // только что обновлённого blob, а не от прошлого снапшота React state.
      setSceneBlobs((prev) => {
        const blob = prev.get(activeSceneIndex) ?? { nodes: [], edges: [] };
        const y = nextCascadeY(blob);
        const baseId = `chunk-${chunkId}-${generateId("ins").slice(-6)}`;
        let newNode;
        if (insertion.kind === "text") {
          newNode = {
            id: baseId,
            type: "text",
            position: { x: insertion.x, y },
            data: {
              kind: "text" as const,
              text: insertion.text,
              variant: insertion.variant,
              style: insertion.style,
              size: { w: insertion.width },
            },
          };
        } else if (insertion.kind === "image") {
          newNode = {
            id: baseId,
            type: "image",
            position: { x: insertion.x, y },
            data: {
              kind: "image" as const,
              url: insertion.url,
              caption: insertion.caption || undefined,
              size: { w: insertion.width },
            },
          };
        } else if (insertion.kind === "table") {
          newNode = {
            id: baseId,
            type: "table",
            position: { x: insertion.x, y },
            data: {
              kind: "table" as const,
              headers: insertion.headers,
              rows: insertion.rows,
              caption: insertion.caption || undefined,
              variant: insertion.variant,
              size: { w: insertion.width },
            },
          };
        } else if (insertion.kind === "code") {
          newNode = {
            id: baseId,
            type: "code",
            position: { x: insertion.x, y },
            data: {
              kind: "code" as const,
              code: insertion.code,
              lang: insertion.lang || undefined,
              caption: insertion.caption || undefined,
              size: { w: insertion.width },
            },
          };
        } else {
          const taskCountInScene = blob.nodes.filter((n) => n.type === "task").length;
          newNode = {
            id: baseId,
            type: "task",
            position: { x: insertion.x, y },
            data: {
              kind: "task" as const,
              task: insertion.task,
              target: "everyone" as const,
              order_in_scene: taskCountInScene,
            },
          };
        }
        const next = new Map(prev);
        next.set(activeSceneIndex, {
          nodes: [...blob.nodes, newNode],
          edges: blob.edges,
        });
        return next;
      });
    },
    [activeSceneIndex],
  );

  const handleUpdateNodePosition = useCallback((nodeId: string, x: number, y: number) => {
    updateBlob((blob) => ({
      nodes: blob.nodes.map((n) =>
        n.id === nodeId ? { ...n, position: { x, y } } : n,
      ),
      edges: blob.edges,
    }));
  }, [updateBlob]);

  const handleSelectNode = useCallback((nodeId: string | null) => {
    setSelectedNodeId(nodeId);
  }, []);

  const handleDeleteNode = useCallback((nodeId: string) => {
    updateBlob((blob) => ({
      nodes: blob.nodes.filter((n) => n.id !== nodeId),
      edges: blob.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
    }));
    setSelectedNodeId(null);
  }, [updateBlob]);

  const handleDuplicateNode = useCallback((nodeId: string) => {
    updateBlob((blob) => {
      const node = blob.nodes.find((n) => n.id === nodeId);
      if (!node) return blob;
      const newId = generateId(node.type ?? "node");
      const newNode = {
        ...node,
        id: newId,
        position: {
          x: (node.position?.x ?? 0) + 24,
          y: (node.position?.y ?? 0) + 24,
        },
      };
      return {
        nodes: [...blob.nodes, newNode],
        edges: blob.edges,
      };
    });
    setSelectedNodeId(null);
  }, [updateBlob]);

  const handleMoveNode = useCallback((nodeId: string, dx: number, dy: number) => {
    updateBlob((blob) => ({
      nodes: blob.nodes.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              position: {
                x: (n.position?.x ?? 0) + dx,
                y: (n.position?.y ?? 0) + dy,
              },
            }
          : n,
      ),
      edges: blob.edges,
    }));
  }, [updateBlob]);

  const handleResizeNode = useCallback((nodeId: string, w: number, h?: number) => {
    updateBlob((blob) => ({
      nodes: blob.nodes.map((n) =>
        n.id === nodeId
          ? { ...n, data: { ...n.data, size: { w, ...(h != null ? { h } : {}) } } }
          : n,
      ),
      edges: blob.edges,
    }));
  }, [updateBlob]);

  const handleAddComment = useCallback((x: number, y: number) => {
    const id = generateId("comment");
    updateBlob((blob) => ({
      nodes: [...blob.nodes, {
        id,
        type: "note",
        position: { x, y },
        data: { kind: "comment" as const, text: "", color: "yellow" },
      }],
      edges: blob.edges,
    }));
    setSelectedNodeId(id);
  }, [updateBlob]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "TEXTAREA" || target.tagName === "INPUT") return;

      if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "y" || (e.key === "z" && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "d" && selectedNodeId) {
        e.preventDefault();
        handleDuplicateNode(selectedNodeId);
      } else if ((e.ctrlKey || e.metaKey) && e.key === "c" && selectedNodeId) {
        e.preventDefault();
        const node = currentBlob.nodes.find((n) => n.id === selectedNodeId);
        if (node) {
          useBoardStore.getState().setClipboard([node.data as any]);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === "v") {
        e.preventDefault();
        const clipboard = useBoardStore.getState().clipboard;
        if (clipboard.length > 0) {
          const id = generateId("paste");
          const data = clipboard[0];
          updateBlob((blob) => ({
            nodes: [...blob.nodes, {
              id,
              type: data.kind === "task" ? "task" : data.kind === "image" ? "image" : "text",
              position: { x: 100, y: 100 },
              data,
            }],
            edges: blob.edges,
          }));
          setSelectedNodeId(id);
        }
      } else if (selectedNodeId) {
        const step = e.shiftKey ? 1 : 8;
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          handleMoveNode(selectedNodeId, -step, 0);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          handleMoveNode(selectedNodeId, step, 0);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          handleMoveNode(selectedNodeId, 0, -step);
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          handleMoveNode(selectedNodeId, 0, step);
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleUndo, handleRedo, handleDuplicateNode, handleMoveNode, selectedNodeId]);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const target = e.currentTarget as HTMLElement;
      const rect = target.getBoundingClientRect();
      const x = Math.round(e.clientX - rect.left);
      const y = Math.round(e.clientY - rect.top);
      const raw = e.dataTransfer.getData("application/teacheye-task");
      if (raw) {
        const task = JSON.parse(raw) as BankTask;
        handleAddTask(task, undefined, { x, y });
        return;
      }
      const files = e.dataTransfer.files;
      if (files.length > 0) {
        const file = files[0];
        if (file.type.startsWith("image/")) {
          handleUploadImage(file, undefined, { x, y });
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

  const actions = (
    <>
      <button
        onClick={() => nav("/teacher/materials")}
        className="text-sm font-medium px-3 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:border-brand-400 transition-colors"
      >
        📖 Из материалов
      </button>

      <button
        onClick={() => nav("/teacher/library")}
        className="text-sm font-medium px-3 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:border-brand-400 transition-colors"
      >
        ← Библиотека
      </button>

      {lesson && (
        <button
          onClick={() => setLaunchOpen((v) => !v)}
          className={`text-sm font-semibold tracking-wide px-3 py-1.5 rounded-lg border transition-all ${
            launchOpen
              ? "bg-brand-500 border-brand-500 text-white shadow-glow"
              : "bg-brand-500 border-brand-500 text-white hover:bg-brand-300 shadow-glow"
          }`}
        >
          ▶ Запустить
        </button>
      )}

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
      <div className="h-full flex">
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
                className="px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-300 shadow-glow transition-colors"
              >
                Открыть библиотеку
              </button>
            </motion.div>
          </div>
        ) : (
          <>
            <BankSidebar
              docked
              open
              onClose={() => {}}
              onAddTask={handleAddTask}
              sceneColor={activeScene?.color}
              onDeleteTasks={handleDeleteAllTasks}
              taskCount={taskCount}
            />

            <SceneCanvasEditor
              scene={activeScene}
              sceneIndex={activeSceneIndex}
              totalScenes={lesson.scenes?.length ?? 0}
              onPrevScene={() => handleSceneSelect(Math.max(0, activeSceneIndex - 1))}
              onNextScene={() => handleSceneSelect(Math.min((lesson.scenes?.length ?? 1) - 1, activeSceneIndex + 1))}
              onAddScene={handleSceneAdd}
              onChangeSceneColor={(color) => handleSceneColorChange(activeSceneIndex, color)}
              onChangeSceneType={(t) => handleSceneTypeChange(activeSceneIndex, t)}
              onDeleteScene={(lesson.scenes?.length ?? 0) > 1 ? () => handleSceneDelete(activeSceneIndex) : undefined}
              blob={currentBlob}
              sceneColor={activeScene?.color}
              selectedNodeId={selectedNodeId}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              onAddTextBlock={handleAddTextBlock}
              onAddNoteBlock={handleAddNoteBlock}
              onAddTemplate={handleAddTemplate}
              onEditTextBlock={handleEditTextBlock}
              onDeleteTextBlock={handleDeleteTextBlock}
              onAddTask={handleAddTask}
              onDeleteTask={handleDeleteTask}
              onDeleteImage={handleDeleteImage}
              onDeleteNode={handleDeleteNode}
              onUploadImage={handleUploadImage}
              onUpdateNodePosition={handleUpdateNodePosition}
              onResizeNode={handleResizeNode}
              onAddComment={handleAddComment}
              onSelectNode={handleSelectNode}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onToggleParagraph={() => { setLaunchOpen(false); setParagraphOpen((v) => !v); }}
              paragraphOpen={paragraphOpen}
              onPlayPreview={() => setPlayPreviewOpen(true)}
              onApplyPreset={handleApplyPreset}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
            />

            <PreviewArea
              blob={currentBlob}
              sceneTitle={activeScene?.title}
              sceneIndex={activeSceneIndex}
              selectedNodeId={selectedNodeId}
              onSelectNode={handleSelectNode}
              onDoubleClickNode={(nodeId) => {
                setSelectedNodeId(nodeId);
              }}
              onAddComment={handleAddComment}
            />

            <AnimatePresence>
              {paragraphOpen && (
                <ParagraphInsertSidebar
                  open={paragraphOpen}
                  onClose={() => setParagraphOpen(false)}
                  onInsert={handleInsertParagraphChunk}
                />
              )}
            </AnimatePresence>

            <AnimatePresence>
              {launchOpen && (
                <LaunchPanel lesson={lesson} onClose={() => setLaunchOpen(false)} />
              )}
            </AnimatePresence>

            <AnimatePresence>
              {playPreviewOpen && (
                <ScenePlayPreview
                  blob={currentBlob}
                  sceneTitle={activeScene?.title}
                  onClose={() => setPlayPreviewOpen(false)}
                />
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </TeacherLayout>
  );
}
