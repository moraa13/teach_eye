import { useCallback, useEffect, useRef, useState } from "react";
import ReactFlow, {
  Background, Controls, MiniMap, addEdge,
  useNodesState, useEdgesState,
  type Connection, type Node, type ReactFlowInstance,
} from "reactflow";
import "reactflow/dist/style.css";

import TaskNode from "../canvas/TaskNode";
import NoteNode from "../canvas/NoteNode";
import CommentNode from "../canvas/CommentNode";
import TextBlockNode from "../canvas/TextBlockNode";
import type { BoardBlob } from "../canvas/boardPersist";
import type { Scene } from "../../types";
import type { BankTask } from "../../types";
import type { BoardNodeData, TaskNodeData } from "../../stores/board";

const nodeTypes = {
  task: TaskNode,
  note: NoteNode,
  comment: CommentNode,
  text: TextBlockNode,
};

type Props = {
  scene: Scene | null;
  sceneIndex: number;
  onNodesChange: (nodes: Node<BoardNodeData>[], edges: import("reactflow").Edge[]) => void;
  onAddAnnotation: (kind: "note" | "comment" | "text") => void;
};

export default function SceneCanvas({ scene, sceneIndex, onNodesChange, onAddAnnotation }: Props) {
  const [nodes, setNodes, onNodesChangeRF] = useNodesState<BoardNodeData>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const instanceRef = useRef<ReactFlowInstance | null>(null);
  const [ready, setReady] = useState(false);

  // Load scene blob when scene changes
  useEffect(() => {
    if (!scene) {
      setNodes([]);
      setEdges([]);
      setReady(false);
      return;
    }

    const layout = scene.layout as { board?: BoardBlob } | undefined;
    const blob = layout?.board;

    if (blob && blob.nodes.length > 0) {
      const loadedNodes = blob.nodes
        .filter((n) => n.type !== "scene")
        .map((n) => ({
          ...n,
          data: {
            ...n.data,
            onChange: (patch: Record<string, unknown>) => {
              setNodes((nds) =>
                nds.map((node) =>
                  node.id === n.id ? { ...node, data: { ...node.data, ...patch } } : node,
                ),
              );
            },
          },
        })) as Node<BoardNodeData>[];
      setNodes(loadedNodes);
      setEdges(blob.edges ?? []);
    } else {
      setNodes([]);
      setEdges([]);
    }

    requestAnimationFrame(() => setReady(true));
  }, [scene?.id, setNodes, setEdges]);

  // Save on change
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      onNodesChange(nodes, edges);
    }, 800);
    return () => clearTimeout(timer);
  }, [nodes, edges, ready, onNodesChange]);

  const onConnect = useCallback(
    (conn: Connection) => setEdges((eds) => addEdge({ ...conn, animated: true }, eds)),
    [setEdges],
  );

  const centerPosition = useCallback(() => {
    const inst = instanceRef.current;
    if (inst) {
      return inst.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    }
    return { x: 200 + Math.random() * 120, y: 140 + Math.random() * 120 };
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const raw = e.dataTransfer.getData("application/teacheye-task");
      if (!raw) return;
      const task = JSON.parse(raw) as BankTask;
      const position = instanceRef.current?.screenToFlowPosition({
        x: e.clientX,
        y: e.clientY,
      }) ?? centerPosition();

      const newNode: Node<TaskNodeData> = {
        id: `task-bank-${task.id}-${Date.now()}`,
        type: "task",
        position,
        data: { kind: "task", task, target: "everyone", order_in_scene: nodes.length },
      };
      setNodes((nds) => [...nds, newNode]);
    },
    [centerPosition, nodes.length, setNodes],
  );

  if (!scene) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface-50">
        <p className="text-surface-500">Выберите сцену слева</p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-white">
      <div className="px-4 py-2 border-b border-surface-100 flex items-center justify-between">
        <div>
          <span className="text-[10px] font-bold text-brand-500 uppercase tracking-wide">
            Сцена {sceneIndex + 1}
          </span>
          <span className="text-sm font-medium text-surface-900 ml-2">{scene.title}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onAddAnnotation("note")}
            className="text-xs px-2 py-1 rounded border border-surface-200 text-surface-600 hover:border-amber-400 hover:bg-amber-50 transition-colors"
            title="Добавить заметку"
          >
            🗒
          </button>
          <button
            onClick={() => onAddAnnotation("comment")}
            className="text-xs px-2 py-1 rounded border border-surface-200 text-surface-600 hover:border-brand-400 hover:bg-brand-500/15 transition-colors"
            title="Добавить комментарий"
          >
            💬
          </button>
          <button
            onClick={() => onAddAnnotation("text")}
            className="text-xs px-2 py-1 rounded border border-surface-200 text-surface-600 hover:border-brand-400 hover:bg-brand-500/15 transition-colors"
            title="Добавить текст"
          >
            🔤
          </button>
        </div>
      </div>

      <div className="flex-1 relative">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChangeRF}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onInit={(inst) => { instanceRef.current = inst; }}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          onDrop={handleDrop}
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }}
        >
          <Background gap={20} size={1} color="#e2e8f0" />
          <Controls className="!bottom-4 !left-4" />
          <MiniMap
            nodeColor={(n) => n.type === "task" ? "#10b981" : "#94a3b8"}
            className="!bottom-4 !right-4 rounded-xl overflow-hidden"
          />
        </ReactFlow>
      </div>
    </div>
  );
}
