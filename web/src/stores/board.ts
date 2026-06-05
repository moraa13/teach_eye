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
  /** Where this task was pushed: board-only, selected students, or everyone. */
  target?: "board" | "selected" | "everyone";
};

// ── Free-form annotation nodes (sticky notes, comments, text blocks) ──────────
// `onChange` is injected transiently at render time so nodes can edit themselves;
// it is stripped before the board is persisted (see TeacherBoard `serializeNode`).

export type NoteNodeData = {
  kind: "note";
  text: string;
  color: string;
  onChange?: (patch: Partial<Pick<NoteNodeData, "text" | "color">>) => void;
};

export type CommentNodeData = {
  kind: "comment";
  text: string;
  author?: string;
  onChange?: (patch: Partial<Pick<CommentNodeData, "text">>) => void;
};

export type TextBlockNodeData = {
  kind: "text";
  text: string;
  variant: "heading" | "paragraph";
  onChange?: (patch: Partial<Pick<TextBlockNodeData, "text" | "variant">>) => void;
};

export type BoardNodeData =
  | SceneNodeData
  | TaskNodeData
  | NoteNodeData
  | CommentNodeData
  | TextBlockNodeData;

type BoardStore = {
  nodes: Node<BoardNodeData>[];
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
