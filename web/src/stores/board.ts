import { create } from "zustand";
import type { Node, Edge } from "reactflow";
import type { BankTask } from "../types";

export type SceneNodeData = {
  kind: "scene";
  label: string;
  sceneIndex: number;
  taskCount: number;
};

export type TaskNodeData = {
  kind: "task";
  task: BankTask;
  sceneId: string;
};

type BoardStore = {
  nodes: Node<SceneNodeData | TaskNodeData>[];
  edges: Edge[];
  setNodes: (nodes: Node[]) => void;
  setEdges: (edges: Edge[]) => void;

  activeLessonId: number | null;
  setActiveLessonId: (id: number | null) => void;

  bankFilter: { ogeNum: number | null; difficulty: string | null };
  setBankFilter: (f: Partial<BoardStore["bankFilter"]>) => void;
};

export const useBoardStore = create<BoardStore>((set) => ({
  nodes: [],
  edges: [],
  setNodes: (nodes) => set({ nodes }),
  setEdges: (edges) => set({ edges }),

  activeLessonId: null,
  setActiveLessonId: (id) => set({ activeLessonId: id }),

  bankFilter: { ogeNum: null, difficulty: null },
  setBankFilter: (f) =>
    set((s) => ({ bankFilter: { ...s.bankFilter, ...f } })),
}));
