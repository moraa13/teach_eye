import { create } from "zustand";
import type { Node, Edge } from "reactflow";
import type { BankTask } from "../types";

// Task nodes live inside per-scene blobs (scene = parent container, not a node).
// order_in_scene controls display order within a scene's canvas.

export type TaskLayout = "right" | "left" | "below" | "above" | "replace";

export type TaskNodeData = {
  kind: "task";
  task: BankTask;
  target?: "board" | "selected" | "everyone";
  order_in_scene?: number;
  layout?: TaskLayout;
  size?: { w: number; h?: number };
  z?: number;
};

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
  color?: string;
  resolved?: boolean;
  z?: number;
  onChange?: (patch: Partial<Pick<CommentNodeData, "text" | "resolved">>) => void;
};

export type TextBlockNodeData = {
  kind: "text";
  text: string;
  variant: "heading" | "paragraph";
  reveal?: boolean;
  reveal_delay_ms?: number;
  style?: "plain" | "info" | "warning" | "success";
  fontSize?: "sm" | "md" | "lg";
  size?: { w: number; h?: number };
  z?: number;
  onChange?: (patch: Partial<Pick<TextBlockNodeData, "text" | "variant" | "reveal" | "reveal_delay_ms" | "style" | "fontSize">>) => void;
};

export type ImageNodeData = {
  kind: "image";
  url: string;
  alt?: string;
  caption?: string;
  size?: { w: number; h?: number };
  z?: number;
};

export type TableNodeData = {
  kind: "table";
  /** Заголовки колонок (необязательны: первая строка может уже быть header). */
  headers?: string[];
  rows: string[][];
  caption?: string;
  /** "data" — обычная таблица, "code-trace" — таблица трассировки кода (monospace + zebra). */
  variant?: "data" | "code-trace";
  size?: { w: number; h?: number };
  z?: number;
};

export type CodeNodeData = {
  kind: "code";
  code: string;
  /** Подсветка — оставим строкой, без enum: фронт мапит по словарю. */
  lang?: string;
  caption?: string;
  size?: { w: number; h?: number };
  z?: number;
};

export type BoardNodeData =
  | TaskNodeData
  | NoteNodeData
  | CommentNodeData
  | TextBlockNodeData
  | ImageNodeData
  | TableNodeData
  | CodeNodeData;

type BoardStore = {
  nodes: Node<BoardNodeData>[];
  edges: Edge[];
  setNodes: (nodes: Node[]) => void;
  setEdges: (edges: Edge[]) => void;

  activeLessonId: number | null;
  setActiveLessonId: (id: number | null) => void;

  activeSceneIndex: number;
  setActiveSceneIndex: (index: number) => void;

  bankFilter: { ogeNum: number | null; difficulty: string | null; source: "oge" | "kege" };
  setBankFilter: (f: Partial<BoardStore["bankFilter"]>) => void;

  clipboard: BoardNodeData[];
  setClipboard: (nodes: BoardNodeData[]) => void;
};

export const useBoardStore = create<BoardStore>((set) => ({
  nodes: [],
  edges: [],
  setNodes: (nodes) => set({ nodes }),
  setEdges: (edges) => set({ edges }),

  activeLessonId: null,
  setActiveLessonId: (id) => set({ activeLessonId: id }),

  activeSceneIndex: 0,
  setActiveSceneIndex: (index) => set({ activeSceneIndex: index }),

  bankFilter: { ogeNum: null, difficulty: null, source: "oge" },
  setBankFilter: (f) =>
    set((s) => ({ bankFilter: { ...s.bankFilter, ...f } })),

  clipboard: [],
  setClipboard: (nodes) => set({ clipboard: nodes }),
}));
