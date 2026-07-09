import type { MaterialChunk, MaterialSection, Material } from "../api";
import { NODE_GAP_Y, NODE_START_X, NODE_START_Y } from "../components/lesson/sceneLayout";

export type SceneBlob = {
  nodes: Array<{
    id: string;
    type: string;
    position: { x: number; y: number };
    data: Record<string, unknown>;
  }>;
  edges: unknown[];
};

export type AssembledScene = {
  title: string;
  scene_type: string;
  order_index: number;
  layout: { board: SceneBlob };
  widgets: unknown[];
};

export type LessonCreateRequest = {
  title: string;
  grade_band: string | null;
  topic: string;
  scenes: AssembledScene[];
};

export type GroupingOpts = {
  maxSceneWeight?: number;
};

const CHUNK_WEIGHT: Record<string, number> = {
  text: 1,
  definition: 1,
  example: 1,
  image: 1,
  task_ref: 2,
};

export function groupChunksIntoScenes(
  chunks: MaterialChunk[],
  opts: GroupingOpts = {},
): MaterialChunk[][] {
  const maxWeight = opts.maxSceneWeight ?? 4;
  const scenes: MaterialChunk[][] = [];
  let current: MaterialChunk[] = [];
  let currentWeight = 0;

  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const w = CHUNK_WEIGHT[c.chunk_type] ?? 1;
    const nextIsText = i + 1 < chunks.length && chunks[i + 1].chunk_type !== "task_ref";

    if (currentWeight + w > maxWeight && current.length > 0) {
      scenes.push(current);
      current = [];
      currentWeight = 0;
    }

    current.push(c);
    currentWeight += w;

    if (c.chunk_type === "task_ref" && nextIsText) {
      scenes.push(current);
      current = [];
      currentWeight = 0;
    }
  }

  if (current.length > 0) {
    scenes.push(current);
  }

  return scenes;
}

export function buildSceneBlob(chunks: MaterialChunk[]): SceneBlob {
  const nodes: SceneBlob["nodes"] = [];
  let cursorY = NODE_START_Y;
  let isFirstText = true;

  for (const c of chunks) {
    const nodeId = `chunk-${c.id}`;

    if (c.chunk_type === "text" || c.chunk_type === "definition" || c.chunk_type === "example") {
      const text = c.chunk_type === "example" ? `Пример. ${c.text_content || ""}` : (c.text_content || "");
      nodes.push({
        id: nodeId,
        type: "text",
        position: { x: NODE_START_X, y: cursorY },
        data: {
          kind: "text",
          text,
          variant: isFirstText ? "heading" : "paragraph",
          style: c.chunk_type === "definition" ? "info" : "plain",
          size: { w: 560 },
        },
      });
      isFirstText = false;
      cursorY += NODE_GAP_Y;
    } else if (c.chunk_type === "image") {
      nodes.push({
        id: nodeId,
        type: "image",
        position: { x: NODE_START_X, y: cursorY },
        data: {
          kind: "image",
          url: c.image_id ? `/uploads/image/${c.image_id}` : "",
          caption: c.caption || "",
          size: { w: 480 },
        },
      });
      cursorY += NODE_GAP_Y;
    } else if (c.chunk_type === "task_ref") {
      const taskY = nodes.length > 0 ? nodes[nodes.length - 1].position.y : cursorY;
      nodes.push({
        id: nodeId,
        type: "task",
        position: { x: 660, y: taskY },
        data: {
          kind: "task",
          task: c.task ? {
            id: c.task.id,
            title: c.task.title,
            oge_task_number: c.task.oge_task_number,
            difficulty: c.task.difficulty,
            answer_format: c.task.answer_format,
          } : null,
          target: "everyone",
          order_in_scene: nodes.filter((n) => n.type === "task").length,
        },
      });
    }
  }

  return { nodes, edges: [] };
}

export function assembleLesson(
  material: Material,
  section: MaterialSection,
  chunks: MaterialChunk[],
  opts: GroupingOpts = {},
): LessonCreateRequest {
  const sceneGroups = groupChunksIntoScenes(chunks, opts);
  const scenes: AssembledScene[] = sceneGroups.map((group, idx) => ({
    title: section.number ? `${section.number} ${section.title}` : section.title,
    scene_type: "board",
    order_index: idx,
    layout: { board: buildSceneBlob(group) },
    widgets: [],
  }));

  return {
    title: material.title,
    grade_band: material.grade,
    topic: section.title,
    scenes,
  };
}
