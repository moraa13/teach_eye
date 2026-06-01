import { createShapeId, type Editor, type TLShapeId } from "tldraw";

/** Создаёт пустой frame «ОГЭ задание» в центре вьюпорта; учитель вставляет скрин внутрь. */
export function createOgeTaskFrame(editor: Editor): TLShapeId {
  const id = createShapeId();
  const b = editor.getViewportPageBounds();
  const w = 640;
  const h = 480;
  const x = b.x + (b.w - w) / 2;
  const y = b.y + (b.h - h) / 2;
  editor.createShape({
    id,
    type: "frame",
    x,
    y,
    props: { w, h, name: "ОГЭ: скрин задания", color: "blue" },
  } as Parameters<Editor["createShape"]>[0]);
  return id;
}

export function getSingleSelectedShapeId(editor: Editor): TLShapeId | null {
  const ids = editor.getSelectedShapeIds();
  return ids.length === 1 ? ids[0]! : null;
}

export function getSelectedImageShapeId(editor: Editor): TLShapeId | null {
  const id = getSingleSelectedShapeId(editor);
  if (!id) return null;
  const sh = editor.getShape(id);
  return sh?.type === "image" ? id : null;
}

export function getSelectedFrameShapeId(editor: Editor): TLShapeId | null {
  const id = getSingleSelectedShapeId(editor);
  if (!id) return null;
  const sh = editor.getShape(id);
  return sh?.type === "frame" ? id : null;
}
