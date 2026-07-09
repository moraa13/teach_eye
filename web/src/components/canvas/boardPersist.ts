import type { Edge, Node } from "reactflow";
import type { BoardNodeData } from "../../stores/board";
import type { Lesson, Scene } from "../../types";
import { migrateZeroPositions, needsMigration } from "../lesson/sceneLayout";

// Per-scene board blobs: each scene has its own layout.board with task/note/comment/text nodes.
// Legacy format (all nodes in scenes[0] with scene-ноды) is migrated via splitLegacyBlob().

export type BoardBlob = {
  nodes: SerializedNode[];
  edges: Edge[];
};

type SerializedNode = {
  id: string;
  type?: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
  hidden?: boolean;
};

export function serializeNode(node: Node<BoardNodeData>): SerializedNode {
  const { onChange: _onChange, ...data } = (node.data ?? {}) as Record<string, unknown>;
  return {
    id: node.id,
    type: node.type,
    position: node.position,
    data,
    hidden: node.hidden,
  };
}

export function readBoardBlob(lesson: Lesson): BoardBlob | null {
  const layout = lesson.scenes?.[0]?.layout as { board?: BoardBlob } | undefined;
  const blob = layout?.board;
  if (!blob || !Array.isArray(blob.nodes)) return null;
  return needsMigration(blob) ? migrateZeroPositions(blob) : blob;
}

export function readSceneBlob(scene: Scene): BoardBlob | null {
  const layout = scene.layout as { board?: BoardBlob } | undefined;
  const blob = layout?.board;
  if (!blob || !Array.isArray(blob.nodes)) return null;
  return needsMigration(blob) ? migrateZeroPositions(blob) : blob;
}

export function isLegacyFormat(lesson: Lesson): boolean {
  const blob = readBoardBlob(lesson);
  if (!blob) return false;
  return blob.nodes.some((n) => n.type === "scene");
}

export function splitLegacyBlob(lesson: Lesson): Lesson {
  const blob = readBoardBlob(lesson);
  if (!blob || !isLegacyFormat(lesson)) return lesson;

  const scenes = lesson.scenes ?? [];
  const sceneNodes = blob.nodes.filter((n) => n.type === "scene");
  const taskNodes = blob.nodes.filter((n) => n.type === "task");
  const otherNodes = blob.nodes.filter((n) => n.type !== "scene" && n.type !== "task");

  const newScenes: Scene[] = scenes.map((scene, idx) => {
    const sceneNodeId = `scene-${scene.id}`;
    const matchingSceneNode = sceneNodes.find((n) => n.id === sceneNodeId);

    const sceneTasks = taskNodes.filter((n) => {
      const data = n.data as { sceneId?: string };
      return data.sceneId === sceneNodeId;
    });

    const sceneOthers = idx === 0 ? otherNodes : [];

    const sceneBlob: BoardBlob = {
      nodes: [...sceneTasks.map(stripSceneId), ...sceneOthers],
      edges: blob.edges.filter((e) => {
        const sourceIsScene = sceneNodes.some((sn) => sn.id === e.source);
        const targetIsScene = sceneNodes.some((sn) => sn.id === e.target);
        return !sourceIsScene && !targetIsScene;
      }),
    };

    return {
      ...scene,
      title: matchingSceneNode?.data?.label as string ?? scene.title,
      layout: { board: sceneBlob },
    };
  });

  if (sceneNodes.length > scenes.length) {
    for (let i = scenes.length; i < sceneNodes.length; i++) {
      const sn = sceneNodes[i];
      const sceneData = sn.data as { label?: string; order_index?: number };
      const sceneBlob: BoardBlob = { nodes: [], edges: [] };
      newScenes.push({
        id: Date.now() + i,
        title: sceneData.label ?? `Сцена ${i + 1}`,
        scene_type: "board",
        order_index: sceneData.order_index ?? i,
        layout: { board: sceneBlob },
        notes_text: "",
        widgets: [],
      });
    }
  }

  return { ...lesson, scenes: newScenes };
}

function stripSceneId(node: SerializedNode): SerializedNode {
  const data = { ...(node.data as Record<string, unknown>) };
  delete data.sceneId;
  return { ...node, data };
}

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

export function buildLessonPayloadPerScene(
  lesson: Lesson,
  sceneBlobs: Map<number, BoardBlob>,
): Record<string, unknown> {
  const scenes = (lesson.scenes ?? []).map((scene, index) => {
    const blob = sceneBlobs.get(index) ?? readSceneBlob(scene) ?? { nodes: [], edges: [] };
    return {
      title: scene.title,
      scene_type: scene.scene_type ?? "board",
      order_index: scene.order_index ?? index,
      layout: { board: blob },
      notes_text: scene.notes_text ?? "",
      widgets: (scene.widgets ?? []).map((widget, wIndex) => ({
        widget_type: widget.widget_type,
        title: widget.title ?? "",
        order_index: widget.order_index ?? wIndex,
        layout: widget.layout ?? {},
        config: widget.config ?? {},
      })),
    };
  });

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
