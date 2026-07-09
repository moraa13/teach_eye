import { describe, it, expect } from "vitest";
import { groupChunksIntoScenes, buildSceneBlob, assembleLesson } from "../lessonAssembly";
import type { MaterialChunk, Material, MaterialSection } from "../../api";

function makeChunk(overrides: Partial<MaterialChunk> & { id: number; chunk_type: string }): MaterialChunk {
  return {
    section_id: 1,
    order_index: 0,
    text_content: null,
    image_id: null,
    task_id: null,
    caption: null,
    meta_json: null,
    layout_hint: "left",
    task: null,
    ...overrides,
  };
}

const _TASK_BASE = { has_answer: false } as const;

describe("groupChunksIntoScenes", () => {
  it("groups 6 text chunks into 2 scenes (max weight 4)", () => {
    const chunks = Array.from({ length: 6 }, (_, i) =>
      makeChunk({ id: i + 1, chunk_type: "text", text_content: `Text ${i}` }),
    );
    const scenes = groupChunksIntoScenes(chunks);
    expect(scenes).toHaveLength(2);
    expect(scenes[0]).toHaveLength(4);
    expect(scenes[1]).toHaveLength(2);
  });

  it("task_ref closes a scene when followed by text", () => {
    const chunks = [
      makeChunk({ id: 1, chunk_type: "text", text_content: "Theory" }),
      makeChunk({ id: 2, chunk_type: "task_ref", task_id: 100, task: { id: 100, title: "Task", oge_task_number: null, difficulty: null, answer_format: null, ..._TASK_BASE } }),
      makeChunk({ id: 3, chunk_type: "text", text_content: "More theory" }),
    ];
    const scenes = groupChunksIntoScenes(chunks);
    expect(scenes).toHaveLength(2);
    expect(scenes[0]).toHaveLength(2);
    expect(scenes[1]).toHaveLength(1);
  });

  it("does not split when task_ref is last chunk", () => {
    const chunks = [
      makeChunk({ id: 1, chunk_type: "text", text_content: "Theory" }),
      makeChunk({ id: 2, chunk_type: "task_ref", task_id: 100, task: { id: 100, title: "Task", oge_task_number: null, difficulty: null, answer_format: null, ..._TASK_BASE } }),
    ];
    const scenes = groupChunksIntoScenes(chunks);
    expect(scenes).toHaveLength(1);
  });

  it("respects custom maxSceneWeight", () => {
    const chunks = Array.from({ length: 3 }, (_, i) =>
      makeChunk({ id: i + 1, chunk_type: "text", text_content: `Text ${i}` }),
    );
    const scenes = groupChunksIntoScenes(chunks, { maxSceneWeight: 2 });
    expect(scenes).toHaveLength(2);
  });
});

describe("buildSceneBlob", () => {
  it("creates text and task nodes with correct positions", () => {
    const chunks = [
      makeChunk({ id: 1, chunk_type: "text", text_content: "Hello" }),
      makeChunk({ id: 2, chunk_type: "task_ref", task_id: 10, task: { id: 10, title: "Task", oge_task_number: 1, difficulty: "easy", answer_format: "short", ..._TASK_BASE } }),
    ];
    const blob = buildSceneBlob(chunks);
    expect(blob.nodes).toHaveLength(2);
    expect(blob.nodes[0].type).toBe("text");
    expect(blob.nodes[0].position.x).toBe(40);
    expect(blob.nodes[0].position.y).toBe(40);
    expect(blob.nodes[1].type).toBe("task");
    expect(blob.nodes[1].position.x).toBe(660);
    expect(blob.nodes[1].position.y).toBe(40);
  });

  it("uses chunk-{id} as node id for determinism", () => {
    const chunks = [makeChunk({ id: 42, chunk_type: "text", text_content: "X" })];
    const blob = buildSceneBlob(chunks);
    expect(blob.nodes[0].id).toBe("chunk-42");
  });

  it("produces identical blobs for identical input (determinism)", () => {
    const chunks = [
      makeChunk({ id: 1, chunk_type: "text", text_content: "A" }),
      makeChunk({ id: 2, chunk_type: "definition", text_content: "B" }),
    ];
    const blob1 = buildSceneBlob(chunks);
    const blob2 = buildSceneBlob(chunks);
    expect(JSON.stringify(blob1)).toBe(JSON.stringify(blob2));
  });

  it("marks first text as heading variant", () => {
    const chunks = [
      makeChunk({ id: 1, chunk_type: "text", text_content: "First" }),
      makeChunk({ id: 2, chunk_type: "text", text_content: "Second" }),
    ];
    const blob = buildSceneBlob(chunks);
    expect((blob.nodes[0].data as any).variant).toBe("heading");
    expect((blob.nodes[1].data as any).variant).toBe("paragraph");
  });

  it("applies info style to definition chunks", () => {
    const chunks = [makeChunk({ id: 1, chunk_type: "definition", text_content: "Def" })];
    const blob = buildSceneBlob(chunks);
    expect((blob.nodes[0].data as any).style).toBe("info");
  });
});

describe("assembleLesson", () => {
  const material: Material = {
    id: 1,
    title: "Test Book",
    grade: "7",
    description: null,
    source_info: null,
    subject_id: null,
    teacher_id: 1,
    is_shared: true,
    created_at: null,
    updated_at: null,
  };

  const section: MaterialSection = {
    id: 1,
    material_id: 1,
    parent_id: null,
    number: "§ 5",
    title: "Coding",
    order_index: 0,
    created_at: null,
  };

  it("produces a valid LessonCreateRequest", () => {
    const chunks = [
      makeChunk({ id: 1, chunk_type: "text", text_content: "Theory" }),
      makeChunk({ id: 2, chunk_type: "task_ref", task_id: 10, task: { id: 10, title: "Task", oge_task_number: null, difficulty: null, answer_format: null, ..._TASK_BASE } }),
    ];
    const result = assembleLesson(material, section, chunks);
    expect(result.title).toBe("Test Book");
    expect(result.grade_band).toBe("7");
    expect(result.topic).toBe("Coding");
    expect(result.scenes.length).toBeGreaterThan(0);
    expect(result.scenes[0].scene_type).toBe("board");
    expect(result.scenes[0].layout.board.nodes.length).toBeGreaterThan(0);
  });

  it("includes section number in scene title", () => {
    const chunks = [makeChunk({ id: 1, chunk_type: "text", text_content: "X" })];
    const result = assembleLesson(material, section, chunks);
    expect(result.scenes[0].title).toContain("§ 5");
    expect(result.scenes[0].title).toContain("Coding");
  });
});
