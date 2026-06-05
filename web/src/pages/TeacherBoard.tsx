import { useCallback, useEffect, useRef, useState } from "react";
import ReactFlow, {
  Background, Controls, MiniMap, addEdge,
  useNodesState, useEdgesState,
  type Connection, type Node, type ReactFlowInstance,
} from "reactflow";
import "reactflow/dist/style.css";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";

import SceneNode from "../components/canvas/SceneNode";
import TaskNode from "../components/canvas/TaskNode";
import NoteNode from "../components/canvas/NoteNode";
import CommentNode from "../components/canvas/CommentNode";
import TextBlockNode from "../components/canvas/TextBlockNode";
import { buildLessonPayload, readBoardBlob, serializeNode } from "../components/canvas/boardPersist";
import BankSidebar from "../components/BankSidebar";
import TeacherLayout from "../components/TeacherLayout";
import { lessonApi, runApi } from "../api";
import type { BankTask, Lesson, LessonRun } from "../types";
import type { BoardNodeData, SceneNodeData, TaskNodeData } from "../stores/board";

const nodeTypes = {
  scene: SceneNode,
  task: TaskNode,
  note: NoteNode,
  comment: CommentNode,
  text: TextBlockNode,
};

type AnnotationKind = "note" | "comment" | "text";

const ALL_CLASSES = [
  "6Д","6Е","6З","6И","6Л",
  "8А","8Б","8В","8Д","8Ч","8Ш","8Ю","8Я",
  "9А","9Б","9В","9Д","9Ч","9Ш","9Ю","9Я",
  "11Ч",
];

function lessonToNodes(lesson: Lesson): Node[] {
  const nodes: Node[] = [];
  lesson.scenes.forEach((scene, si) => {
    const sx = 60, sy = 60 + si * 160;
    nodes.push({
      id: `scene-${scene.id}`,
      type: "scene",
      position: { x: sx, y: sy },
      data: {
        kind: "scene", label: scene.title,
        sceneIndex: si, taskCount: scene.widgets.length,
      } satisfies SceneNodeData,
    });
    scene.widgets.forEach((w, wi) => {
      nodes.push({
        id: `task-${w.id}`,
        type: "task",
        position: { x: sx + 280, y: sy - 40 + wi * 80 },
        data: {
          kind: "task",
          task: {
            id: (w.config.task_id as number) ?? w.id,
            title: w.title,
            oge_task_number: (w.config.oge_task_number as number) ?? null,
            difficulty: null, answer_format: null,
            verify_kind: null, bank_status: null, topics: [],
          },
          sceneId: `scene-${scene.id}`,
        } satisfies TaskNodeData,
      });
    });
  });
  return nodes;
}

// ── Launch mini-panel ─────────────────────────────────────────────────────────

function LaunchPanel({
  lesson,
  onClose,
}: {
  lesson: Lesson | null;
  onClose: () => void;
}) {
  const nav = useNavigate();
  const [className, setClassName] = useState("");
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<LessonRun | null>(null);
  const [copied, setCopied] = useState(false);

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
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Класс</label>
              <select
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full border border-surface-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:border-brand-400 text-surface-900"
              >
                <option value="">— выбери класс —</option>
                {ALL_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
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

// ── main page ─────────────────────────────────────────────────────────────────

export default function TeacherBoard() {
  const nav = useNavigate();
  const [searchParams] = useSearchParams();

  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [bankOpen, setBankOpen] = useState(false);
  const [launchOpen, setLaunchOpen] = useState(false);

  const [nodes, setNodes, onNodesChange] = useNodesState<BoardNodeData>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  const instanceRef = useRef<ReactFlowInstance | null>(null);
  const [boardReady, setBoardReady] = useState(false);
  const saveTimer = useRef<number | undefined>(undefined);

  // Patch one node's data in place (used by self-editing annotation nodes).
  const updateNodeData = useCallback(
    (id: string, patch: Record<string, unknown>) => {
      setNodes((nds) =>
        nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)),
      );
    },
    [setNodes],
  );

  // Re-attach the transient onChange handler to annotation nodes after (de)serialization,
  // so they can edit themselves without the handler ever being persisted.
  const attachHandlers = useCallback(
    (list: Node<BoardNodeData>[]): Node<BoardNodeData>[] =>
      list.map((n) => {
        const kind = (n.data as { kind?: string })?.kind;
        if (kind === "note" || kind === "comment" || kind === "text") {
          return {
            ...n,
            data: { ...n.data, onChange: (p: Record<string, unknown>) => updateNodeData(n.id, p) },
          };
        }
        return n;
      }),
    [updateNodeData],
  );

  // Load lesson from ?lesson= query param; restore the saved board canvas if present.
  useEffect(() => {
    const id = searchParams.get("lesson");
    if (!id) return;
    setBoardReady(false);
    lessonApi.get(Number(id))
      .then((l) => {
        setLesson(l);
        const blob = readBoardBlob(l);
        if (blob && blob.nodes.length) {
          setNodes(attachHandlers(blob.nodes as unknown as Node<BoardNodeData>[]));
          setEdges(blob.edges ?? []);
        } else {
          setNodes(lessonToNodes(l) as Node<BoardNodeData>[]);
          setEdges([]);
        }
        // Defer marking ready so the initial setNodes doesn't trigger a save.
        requestAnimationFrame(() => setBoardReady(true));
      })
      .catch(() => {});
  }, [searchParams, attachHandlers, setNodes, setEdges]);

  // Debounced board persistence into the lesson's first-scene layout blob.
  useEffect(() => {
    if (!boardReady || !lesson) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const blob = { nodes: nodes.map(serializeNode), edges };
      lessonApi.update(lesson.id, buildLessonPayload(lesson, blob)).catch(() => {});
    }, 800);
    return () => window.clearTimeout(saveTimer.current);
  }, [nodes, edges, boardReady, lesson]);

  const onConnect = useCallback(
    (conn: Connection) => setEdges((eds) => addEdge({ ...conn, animated: true }, eds)),
    [setEdges],
  );

  // Center of the current viewport in flow coordinates (for inserting new nodes).
  const centerPosition = useCallback(() => {
    const inst = instanceRef.current;
    if (inst) {
      return inst.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    }
    return { x: 200 + Math.random() * 120, y: 140 + Math.random() * 120 };
  }, []);

  function addAnnotation(kind: AnnotationKind) {
    const id = `${kind}-${Date.now()}`;
    const base: BoardNodeData =
      kind === "note"
        ? { kind: "note", text: "", color: "yellow" }
        : kind === "comment"
          ? { kind: "comment", text: "", author: "" }
          : { kind: "text", text: "", variant: "paragraph" };
    const node: Node<BoardNodeData> = {
      id,
      type: kind,
      position: centerPosition(),
      data: { ...base, onChange: (p: Record<string, unknown>) => updateNodeData(id, p) },
    };
    setNodes((nds) => [...nds, node]);
  }

  function handleAddTask(task: BankTask, position?: { x: number; y: number }) {
    const newNode: Node<TaskNodeData> = {
      id: `task-bank-${task.id}-${Date.now()}`,
      type: "task",
      position: position ?? centerPosition(),
      data: { kind: "task", task, sceneId: "", target: "board" },
    };
    setNodes((nds) => [...nds, newNode]);
  }

  const actions = (
    <>
      <button
        onClick={() => nav("/teacher/library")}
        className="text-sm font-medium px-3 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:border-brand-400 transition-colors"
      >
        ← Библиотека
      </button>

      {lesson && (
        <div className="flex items-center gap-1 mr-1 pr-2 border-r border-surface-200">
          <button
            onClick={() => addAnnotation("note")}
            className="text-sm px-2.5 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:border-amber-400 hover:bg-amber-50 transition-colors"
            title="Добавить заметку"
          >
            🗒 Заметка
          </button>
          <button
            onClick={() => addAnnotation("comment")}
            className="text-sm px-2.5 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:border-brand-400 hover:bg-brand-50 transition-colors"
            title="Добавить комментарий"
          >
            💬 Коммент
          </button>
          <button
            onClick={() => addAnnotation("text")}
            className="text-sm px-2.5 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:border-brand-400 hover:bg-brand-50 transition-colors"
            title="Добавить текстовый блок"
          >
            🔤 Текст
          </button>
        </div>
      )}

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

  return (
    <TeacherLayout title={lesson?.title ?? "Редактор"} actions={actions}>
      <div className="h-full relative">
        {!lesson ? (
          <div className="flex items-center justify-center h-full">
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
          <ReactFlow
            nodes={nodes} edges={edges}
            onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onInit={(inst) => { instanceRef.current = inst; }}
            nodeTypes={nodeTypes}
            fitView fitViewOptions={{ padding: 0.2 }}
            onDrop={(e) => {
              e.preventDefault();
              const raw = e.dataTransfer.getData("application/teacheye-task");
              if (!raw) return;
              const position = instanceRef.current?.screenToFlowPosition({
                x: e.clientX,
                y: e.clientY,
              });
              handleAddTask(JSON.parse(raw) as BankTask, position);
            }}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }}
          >
            <Background gap={20} size={1} color="#e2e8f0" />
            <Controls className="!bottom-4 !left-4" />
            <MiniMap
              nodeColor={(n) => n.type === "scene" ? "#4f72f5" : "#94a3b8"}
              className="!bottom-4 !right-4 rounded-xl overflow-hidden"
            />
          </ReactFlow>
        )}

        <AnimatePresence>
          {bankOpen && (
            <BankSidebar open={bankOpen} onClose={() => setBankOpen(false)} onAddTask={handleAddTask} />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {launchOpen && (
            <LaunchPanel lesson={lesson} onClose={() => setLaunchOpen(false)} />
          )}
        </AnimatePresence>
      </div>
    </TeacherLayout>
  );
}
