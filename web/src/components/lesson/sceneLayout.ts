import type { BoardBlob } from "../canvas/boardPersist";
import type { TextBlockNodeData, TaskNodeData, ImageNodeData } from "../../stores/board";
import type { Scene, Widget } from "../../types";

export const CANVAS_W = 1280;
export const NODE_GAP_Y = 160;
export const NODE_START_X = 40;
export const NODE_START_Y = 40;

export type LayoutNode = {
  id: string;
  kind: "text" | "task" | "image" | "comment";
  x: number;
  y: number;
  data: Record<string, unknown>;
};

export const SNAP_GRID = 8;
export const SNAP_THRESHOLD = 6;

export type SnapGuide = {
  type: "vertical" | "horizontal";
  position: number;
};

export function computeSnapGuides(
  nodes: LayoutNode[],
  draggingId: string,
  x: number,
  y: number,
  width = 400,
  height = 100,
): { x: number; y: number; guides: SnapGuide[] } {
  const guides: SnapGuide[] = [];
  let snappedX = x;
  let snappedY = y;

  const draggingNode = nodes.find((n) => n.id === draggingId);
  if (!draggingNode) return { x, y, guides };

  const otherNodes = nodes.filter((n) => n.id !== draggingId);

  for (const other of otherNodes) {
    const otherW = 400;
    const otherH = 100;

    const edgesX = [other.x, other.x + otherW / 2, other.x + otherW];
    const edgesY = [other.y, other.y + otherH / 2, other.y + otherH];
    const dragEdgesX = [x, x + width / 2, x + width];
    const dragEdgesY = [y, y + height / 2, y + height];

    for (const ox of edgesX) {
      for (const dx of dragEdgesX) {
        if (Math.abs(ox - dx) < SNAP_THRESHOLD) {
          snappedX = x + (ox - dx);
          guides.push({ type: "vertical", position: ox });
        }
      }
    }

    for (const oy of edgesY) {
      for (const dy of dragEdgesY) {
        if (Math.abs(oy - dy) < SNAP_THRESHOLD) {
          snappedY = y + (oy - dy);
          guides.push({ type: "horizontal", position: oy });
        }
      }
    }
  }

  if (guides.length === 0) {
    snappedX = Math.round(x / SNAP_GRID) * SNAP_GRID;
    snappedY = Math.round(y / SNAP_GRID) * SNAP_GRID;
  }

  return { x: Math.max(0, snappedX), y: Math.max(0, snappedY), guides };
}

export function readSceneNodes(blob: BoardBlob): LayoutNode[] {
  return blob.nodes.map((n) => {
    const pos = n.position ?? { x: 0, y: 0 };
    const kind = (n.data as Record<string, unknown>).kind as string;
    return {
      id: n.id,
      kind: (kind === "text" || kind === "task" || kind === "image" || kind === "comment") ? kind : "text",
      x: pos.x,
      y: pos.y,
      data: n.data as Record<string, unknown>,
    };
  });
}

export function sortByPosition(nodes: LayoutNode[]): LayoutNode[] {
  return [...nodes].sort((a, b) => a.y - b.y || a.x - b.x);
}

export function nextCascadeY(blob: BoardBlob): number {
  if (blob.nodes.length === 0) return NODE_START_Y;
  let maxY = 0;
  for (const n of blob.nodes) {
    const py = n.position?.y ?? 0;
    if (py > maxY) maxY = py;
  }
  return maxY + NODE_GAP_Y;
}

export function needsMigration(blob: BoardBlob): boolean {
  if (blob.nodes.length === 0) return false;
  return blob.nodes.every((n) => {
    const p = n.position ?? { x: 0, y: 0 };
    return p.x === 0 && p.y === 0;
  });
}

export function migrateZeroPositions(blob: BoardBlob): BoardBlob {
  if (!needsMigration(blob)) return blob;

  const textNodes = blob.nodes.filter((n) => n.type === "text");
  const taskNodes = blob.nodes.filter((n) => n.type === "task");
  const imageNodes = blob.nodes.filter((n) => n.type === "image");

  const edgeMap = new Map<string, string[]>();
  for (const edge of blob.edges) {
    const sourceIsText = textNodes.some((n) => n.id === edge.source);
    const targetIsTask = taskNodes.some((n) => n.id === edge.target);
    if (sourceIsText && targetIsTask) {
      const existing = edgeMap.get(edge.source) ?? [];
      existing.push(edge.target);
      edgeMap.set(edge.source, existing);
    }
  }

  let cursorY = NODE_START_Y;
  const assigned = new Map<string, { x: number; y: number }>();

  for (const tn of textNodes) {
    assigned.set(tn.id, { x: NODE_START_X + 200, y: cursorY });
    const taskIds = edgeMap.get(tn.id) ?? [];
    let taskCursorX = NODE_START_X + 500;
    for (const tid of taskIds) {
      assigned.set(tid, { x: taskCursorX, y: cursorY });
      taskCursorX += 220;
    }
    cursorY += NODE_GAP_Y;
  }

  const connectedTaskIds = new Set(Array.from(edgeMap.values()).flat());
  for (const tn of taskNodes) {
    if (!connectedTaskIds.has(tn.id)) {
      assigned.set(tn.id, { x: NODE_START_X, y: cursorY });
      cursorY += NODE_GAP_Y;
    }
  }

  for (const img of imageNodes) {
    assigned.set(img.id, { x: NODE_START_X, y: cursorY });
    cursorY += NODE_GAP_Y;
  }

  return {
    nodes: blob.nodes.map((n) => ({
      ...n,
      position: assigned.get(n.id) ?? n.position ?? { x: 0, y: 0 },
    })),
    edges: blob.edges,
  };
}

export function buildOrderedWidgetsFromScene(
  scene: Scene,
): Widget[] {
  const widgets = scene.widgets ?? [];
  const textBlocks = (scene.text_blocks ?? [])
    .slice()
    .sort((a, b) => {
      const ay = a.position?.y ?? 0;
      const ax = a.position?.x ?? 0;
      const by = b.position?.y ?? 0;
      const bx = b.position?.x ?? 0;
      return ay - by || ax - bx;
    });

  if (textBlocks.length > 0) {
    const result: Widget[] = [];
    const seen = new Set<number>();
    for (const block of textBlocks) {
      for (const wid of block.widget_ids) {
        if (seen.has(wid)) continue;
        const w = widgets.find((w) => w.id === wid);
        if (w) {
          result.push(w);
          seen.add(wid);
        }
      }
    }
    for (const w of widgets) {
      if (!seen.has(w.id)) result.push(w);
    }
    return result;
  }

  return [...widgets].sort((a, b) => {
    const ay = a.position?.y ?? 0;
    const ax = a.position?.x ?? 0;
    const by = b.position?.y ?? 0;
    const bx = b.position?.x ?? 0;
    return ay - by || ax - bx;
  });
}

export type { TextBlockNodeData, TaskNodeData, ImageNodeData };

export type ScenePresetBlock = {
  id: string;
  type: "text" | "task-slot";
  x: number;
  y: number;
  text?: string;
  variant?: "heading" | "paragraph";
  style?: "plain" | "info" | "warning" | "success";
  fontSize?: "sm" | "md" | "lg";
  w?: number;
};

export type ScenePreset = {
  id: string;
  label: string;
  blocks: ScenePresetBlock[];
};

export const SCENE_PRESETS: ScenePreset[] = [
  {
    id: "text-left-task-right",
    label: "Текст слева + задача справа",
    blocks: [
      { id: "p-text", type: "text", x: 40, y: NODE_START_Y, text: "\u270f\ufe0f \u041e\u0441\u043d\u043e\u0432\u043d\u043e\u0439 \u0442\u0435\u043a\u0441\u0442", variant: "paragraph", style: "plain", fontSize: "md", w: 560 },
      { id: "p-task", type: "task-slot", x: 660, y: NODE_START_Y },
    ],
  },
  {
    id: "two-columns",
    label: "Две колонки",
    blocks: [
      { id: "p-col1", type: "text", x: 40, y: NODE_START_Y, text: "\u270f\ufe0f \u041b\u0435\u0432\u0430\u044f \u043a\u043e\u043b\u043e\u043d\u043a\u0430", variant: "paragraph", style: "plain", fontSize: "md", w: 560 },
      { id: "p-col2", type: "text", x: 660, y: NODE_START_Y, text: "\u270f\ufe0f \u041f\u0440\u0430\u0432\u0430\u044f \u043a\u043e\u043b\u043e\u043d\u043a\u0430", variant: "paragraph", style: "info", fontSize: "md", w: 560 },
    ],
  },
  {
    id: "heading-list-task",
    label: "Заголовок + список + задача",
    blocks: [
      { id: "p-h", type: "text", x: 40, y: NODE_START_Y, text: "\u270f\ufe0f \u0417\u0430\u0433\u043e\u043b\u043e\u0432\u043e\u043a", variant: "heading", style: "plain", fontSize: "lg", w: 800 },
      { id: "p-list", type: "text", x: 40, y: NODE_START_Y + NODE_GAP_Y, text: "\u270f\ufe0f \u041f\u0443\u043d\u043a\u0442 1\n\u270f\ufe0f \u041f\u0443\u043d\u043a\u0442 2\n\u270f\ufe0f \u041f\u0443\u043d\u043a\u0442 3", variant: "paragraph", style: "plain", fontSize: "md", w: 560 },
      { id: "p-task", type: "task-slot", x: 660, y: NODE_START_Y + NODE_GAP_Y },
    ],
  },
  {
    id: "theory-example",
    label: "Теория + пример",
    blocks: [
      { id: "p-theory", type: "text", x: 40, y: NODE_START_Y, text: "\u270f\ufe0f \u0422\u0435\u043e\u0440\u0438\u044f: \u043e\u043f\u0440\u0435\u0434\u0435\u043b\u0435\u043d\u0438\u044f, \u0444\u043e\u0440\u043c\u0443\u043b\u044b", variant: "paragraph", style: "plain", fontSize: "md", w: 560 },
      { id: "p-example", type: "text", x: 660, y: NODE_START_Y, text: "\u270f\ufe0f \u041f\u0440\u0438\u043c\u0435\u0440 \u0440\u0435\u0448\u0435\u043d\u0438\u044f", variant: "paragraph", style: "info", fontSize: "md", w: 560 },
    ],
  },
];
