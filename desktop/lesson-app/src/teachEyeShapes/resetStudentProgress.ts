/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Editor } from "tldraw";
import {
  TEACH_EYE_BINARY_DEC_TYPE,
  TEACH_EYE_CODE_PUZZLE_TYPE,
  TEACH_EYE_COORD_GRID_TYPE,
  isTeachEyeManagedShapeType,
  TEACH_EYE_MATCHING_TYPE,
  TEACH_EYE_MULTIPLE_CHOICE_TYPE,
  TEACH_EYE_ORDERING_TYPE,
  TEACH_EYE_TRUTH_TABLE_TYPE,
} from "./constants";
import { safeParseJsonArray } from "./lessonBridge";

/** Сбрасывает только «ученический» прогресс внутри teach-eye шейпов (не трогает конфиг учителя). */
export function resetTeachEyeStudentProgressOnPage(editor: Editor): void {
  const shapes = editor.getCurrentPageShapes().filter((s) => isTeachEyeManagedShapeType(s.type));
  if (!shapes.length) return;

  editor.run(
    () => {
      for (const shape of shapes) {
        const id = shape.id;
        const t = shape.type as string;
        const p = shape.props as Record<string, unknown>;

        if (t === TEACH_EYE_MULTIPLE_CHOICE_TYPE) {
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: { ...p, selectedIndex: -1, checkState: "idle" },
          } as any);
          continue;
        }
        if (t === TEACH_EYE_BINARY_DEC_TYPE) {
          const weights = safeParseJsonArray<number>(String(p.weightsJson ?? "[]"), [8, 4, 2, 1]);
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: { ...p, bitsJson: JSON.stringify(weights.map(() => 0)), checkState: "idle" },
          } as any);
          continue;
        }
        if (t === TEACH_EYE_MATCHING_TYPE) {
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: {
              ...p,
              connectionsJson: JSON.stringify([]),
              pendingLeftIndex: -1,
              checkState: "idle",
            },
          } as any);
          continue;
        }
        if (t === TEACH_EYE_ORDERING_TYPE) {
          const items = safeParseJsonArray<{ id: string; text: string }>(
            String(p.itemsJson ?? "[]"),
            [],
          );
          const correct = safeParseJsonArray<string>(
            String(p.correctOrderJson ?? "[]"),
            items.map((it) => it.id),
          );
          const orderIds = (() => {
            const o = [...correct];
            for (let i = o.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [o[i], o[j]] = [o[j]!, o[i]!];
            }
            return o;
          })();
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: { ...p, orderIdsJson: JSON.stringify(orderIds), checkState: "idle" },
          } as any);
          continue;
        }
        if (t === TEACH_EYE_CODE_PUZZLE_TYPE) {
          const lines = String(p.solution ?? "")
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean);
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: {
              ...p,
              snippetsJson: JSON.stringify([...lines]),
              assemblyJson: JSON.stringify([]),
              checkState: "idle",
            },
          } as any);
          continue;
        }
        if (t === TEACH_EYE_TRUTH_TABLE_TYPE) {
          const vc = Math.min(3, Math.max(2, Number(p.varCount) || 2));
          const n = 2 ** vc;
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: {
              ...p,
              outputsJson: JSON.stringify(Array.from({ length: n }, () => 0)),
              checkState: "idle",
            },
          } as any);
          continue;
        }
        if (t === TEACH_EYE_COORD_GRID_TYPE) {
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: { ...p, pathJson: JSON.stringify([]), checkState: "idle" },
          } as any);
          continue;
        }
      }
    },
    { ignoreShapeLock: true },
  );
}
