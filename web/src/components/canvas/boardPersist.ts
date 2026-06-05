import type { Edge, Node } from "reactflow";
import type { BoardNodeData } from "../../stores/board";
import type { Lesson } from "../../types";

// The board canvas is persisted as a JSON blob inside the lesson's first scene
// `layout.board`. This keeps real lesson widgets untouched (annotations and
// board-only tasks are decoration; student-facing tasks go through assignments)
// and needs no schema migration — `layout_json` already round-trips on the server.

export type BoardBlob = {
  nodes: SerializedNode[];
  edges: Edge[];
};

type SerializedNode = {
  id: string;
  type?: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
};

/** Drops transient handlers (e.g. `onChange`) so node data is JSON-safe. */
export function serializeNode(node: Node<BoardNodeData>): SerializedNode {
  const { onChange: _onChange, ...data } = (node.data ?? {}) as Record<string, unknown>;
  return {
    id: node.id,
    type: node.type,
    position: node.position,
    data,
  };
}

export function readBoardBlob(lesson: Lesson): BoardBlob | null {
  const layout = lesson.scenes?.[0]?.layout as { board?: BoardBlob } | undefined;
  const blob = layout?.board;
  return blob && Array.isArray(blob.nodes) ? blob : null;
}

/**
 * Builds a full `PUT /lessons/{id}` payload that echoes every existing field
 * (so defaults don't clobber lesson metadata) and injects the board blob into
 * the first scene's layout, creating a default board scene if the lesson is empty.
 */
export function buildLessonPayload(lesson: Lesson, blob: BoardBlob): Record<string, unknown> {
  const scenes = (lesson.scenes ?? []).map((scene, index) => ({
    title: scene.title,
    scene_type: scene.scene_type ?? "board",
    order_index: scene.order_index ?? index,
    layout: index === 0 ? { ...(scene.layout ?? {}), board: blob } : scene.layout ?? {},
    notes_text: scene.notes_text ?? "",
    widgets: (scene.widgets ?? []).map((widget, wIndex) => ({
      widget_type: widget.widget_type,
      title: widget.title ?? "",
      order_index: widget.order_index ?? wIndex,
      layout: widget.layout ?? {},
      config: widget.config ?? {},
    })),
  }));

  if (scenes.length === 0) {
    scenes.push({
      title: "Доска",
      scene_type: "board",
      order_index: 0,
      layout: { board: blob },
      notes_text: "",
      widgets: [],
    });
  }

  return {
    title: lesson.title,
    grade_band: lesson.grade_band ?? "",
    topic: lesson.topic ?? "",
    level: lesson.level ?? "",
    author_name: lesson.author_name ?? "",
    summary: lesson.summary ?? "",
    tags: lesson.tags ?? [],
    status: lesson.status ?? "draft",
    is_template: lesson.is_template ?? true,
    scenes,
  };
}
