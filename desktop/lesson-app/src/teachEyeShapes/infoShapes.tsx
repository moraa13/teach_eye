/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PointerEvent as ReactPointerEvent } from "react";
import { BaseBoxShapeUtil, HTMLContainer, T, toDomPrecision, useEditor, useValue } from "tldraw";
import { createShapePropsMigrationSequence } from "@tldraw/tlschema";
import { TEACH_EYE_COORD_GRID_TYPE, TEACH_EYE_TRUTH_TABLE_TYPE } from "./constants";
import { safeParseJsonArray } from "./lessonBridge";
import { useTeachEyeShapeAutosize } from "./useTeachEyeShapeAutosize";

type CheckState = "idle" | "ok" | "bad";

function blockCanvasPointer(e: ReactPointerEvent) {
  e.stopPropagation();
}

function CheckBar({ checkState, onCheck }: { checkState: CheckState; onCheck: () => void }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
      <button
        type="button"
        className="rounded-md bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white shadow hover:bg-sky-500"
        onPointerDown={blockCanvasPointer}
        onClick={(e) => {
          e.stopPropagation();
          onCheck();
        }}
      >
        Проверить
      </button>
      {checkState === "ok" ? (
        <span className="text-sm font-medium text-emerald-400">Верно</span>
      ) : null}
      {checkState === "bad" ? (
        <span className="text-sm font-medium text-red-400">Неверно</span>
      ) : null}
    </div>
  );
}

function rowBits(rowIndex: number, varCount: number): number[] {
  const bits: number[] = [];
  for (let j = 0; j < varCount; j++) {
    bits.push((rowIndex >> (varCount - 1 - j)) & 1);
  }
  return bits;
}

type TruthProps = {
  w: number;
  h: number;
  widgetId: number;
  title: string;
  varCount: number;
  labelsJson: string;
  solutionJson: string;
  outputsJson: string;
  checkState: string;
};

export class TeachEyeTruthTableShapeUtil extends BaseBoxShapeUtil<any> {
  static override type = TEACH_EYE_TRUTH_TABLE_TYPE;
  static override props = {
    w: T.nonZeroNumber,
    h: T.nonZeroNumber,
    widgetId: T.number,
    title: T.string,
    varCount: T.number,
    labelsJson: T.string,
    solutionJson: T.string,
    outputsJson: T.string,
    checkState: T.string,
  };
  static override migrations = createShapePropsMigrationSequence({ sequence: [] });
  override isAspectRatioLocked() {
    return false;
  }
  override canEditWhileLocked() {
    return true;
  }
  override getDefaultProps(): TruthProps {
    return {
      w: 320,
      h: 200,
      widgetId: 0,
      title: "Таблица истинности",
      varCount: 2,
      labelsJson: JSON.stringify(["A", "B"]),
      solutionJson: JSON.stringify([0, 0, 0, 1]),
      outputsJson: JSON.stringify([0, 0, 0, 0]),
      checkState: "idle",
    };
  }
  override component(shape: { id: string; props: TruthProps }) {
    return (
      <HTMLContainer
        style={{
          width: shape.props.w,
          height: shape.props.h,
          pointerEvents: "all",
          overflow: "visible",
        }}
        id={shape.id}
      >
        <TruthInner shapeId={shape.id} />
      </HTMLContainer>
    );
  }
  override indicator(shape: TruthProps & { w: number; h: number }) {
    return <rect width={toDomPrecision(shape.w)} height={toDomPrecision(shape.h)} rx={8} ry={8} />;
  }
}

function TruthInner({ shapeId }: { shapeId: string }) {
  const editor = useEditor();
  const rootRef = useTeachEyeShapeAutosize(editor, shapeId, TEACH_EYE_TRUTH_TABLE_TYPE, {
    minW: 260,
    minH: 120,
  });
  const props = useValue(
    `teach-eye-truth-${shapeId}`,
    () => {
      const s = editor.getShape(shapeId as any) as unknown as {
        type: string;
        props: TruthProps;
      } | null;
      return s && s.type === TEACH_EYE_TRUTH_TABLE_TYPE ? s.props : null;
    },
    [editor, shapeId],
  );
  if (!props) return null;
  const vc = Math.min(3, Math.max(2, props.varCount || 2));
  const n = 2 ** vc;
  const labels = safeParseJsonArray<string>(props.labelsJson, ["A", "B"]).slice(0, vc);
  let solution = safeParseJsonArray<number>(props.solutionJson, []).map((x) => (x === 1 ? 1 : 0));
  while (solution.length < n) solution.push(0);
  solution = solution.slice(0, n);
  let outputs = safeParseJsonArray<number>(props.outputsJson, []).map((x) => (x === 1 ? 1 : 0));
  while (outputs.length < n) outputs.push(0);
  outputs = outputs.slice(0, n);
  const ring =
    props.checkState === "ok"
      ? "ring-2 ring-emerald-500"
      : props.checkState === "bad"
        ? "ring-2 ring-red-500"
        : "";
  const patch = (p: Partial<TruthProps>) =>
    editor.updateShape({
      id: shapeId as any,
      type: TEACH_EYE_TRUTH_TABLE_TYPE as any,
      props: { ...props, ...p },
    } as any);

  return (
    <div
      ref={rootRef}
      className={`inline-flex min-w-full max-w-full flex-col rounded-lg border border-white/15 bg-slate-900/95 p-3 text-slate-100 shadow-lg ${ring}`}
      onPointerDown={blockCanvasPointer}
    >
      <div className="text-xs font-semibold uppercase tracking-wide text-sky-300/90">
        {props.title}
      </div>
      <p className="mt-1 text-[11px] text-slate-400">Заполни столбец F значениями 0 и 1.</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              {labels.map((lb) => (
                <th
                  key={lb}
                  className="border border-white/15 bg-white/10 px-2 py-1 text-center font-semibold"
                >
                  {lb}
                </th>
              ))}
              <th className="border border-white/15 bg-sky-500/20 px-2 py-1 text-center font-semibold">
                F
              </th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: n }, (_, i) => (
              <tr key={i}>
                {rowBits(i, vc).map((b, j) => (
                  <td
                    key={j}
                    className="border border-white/10 px-2 py-1 text-center text-slate-300"
                  >
                    {b}
                  </td>
                ))}
                <td className="border border-white/10 p-0">
                  <button
                    type="button"
                    className="w-full px-2 py-1 font-mono font-bold hover:bg-white/10"
                    onClick={() => {
                      const next = [...outputs];
                      next[i] = next[i] === 1 ? 0 : 1;
                      patch({ outputsJson: JSON.stringify(next), checkState: "idle" });
                    }}
                  >
                    {outputs[i]}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <CheckBar
        checkState={props.checkState as CheckState}
        onCheck={() => {
          const ok = outputs.every((v, i) => v === (solution[i] ?? 0));
          patch({ checkState: ok ? "ok" : "bad" });
        }}
      />
    </div>
  );
}

type CoordProps = {
  w: number;
  h: number;
  widgetId: number;
  title: string;
  cols: number;
  rows: number;
  cellSize: number;
  solutionPathJson: string;
  pathJson: string;
  checkState: string;
};

export class TeachEyeCoordGridShapeUtil extends BaseBoxShapeUtil<any> {
  static override type = TEACH_EYE_COORD_GRID_TYPE;
  static override props = {
    w: T.nonZeroNumber,
    h: T.nonZeroNumber,
    widgetId: T.number,
    title: T.string,
    cols: T.number,
    rows: T.number,
    cellSize: T.number,
    solutionPathJson: T.string,
    pathJson: T.string,
    checkState: T.string,
  };
  static override migrations = createShapePropsMigrationSequence({ sequence: [] });
  override isAspectRatioLocked() {
    return false;
  }
  override canEditWhileLocked() {
    return true;
  }
  override getDefaultProps(): CoordProps {
    return {
      w: 320,
      h: 280,
      widgetId: 0,
      title: "Сетка",
      cols: 8,
      rows: 8,
      cellSize: 28,
      solutionPathJson: JSON.stringify([
        [0, 0],
        [1, 0],
        [2, 0],
      ]),
      pathJson: JSON.stringify([]),
      checkState: "idle",
    };
  }
  override component(shape: { id: string; props: CoordProps }) {
    return (
      <HTMLContainer
        style={{
          width: shape.props.w,
          height: shape.props.h,
          pointerEvents: "all",
          overflow: "visible",
        }}
        id={shape.id}
      >
        <CoordInner shapeId={shape.id} />
      </HTMLContainer>
    );
  }
  override indicator(shape: CoordProps & { w: number; h: number }) {
    return <rect width={toDomPrecision(shape.w)} height={toDomPrecision(shape.h)} rx={8} ry={8} />;
  }
}

function pathsEqual(a: [number, number][], b: [number, number][]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i]![0] !== b[i]![0] || a[i]![1] !== b[i]![1]) return false;
  }
  return true;
}

function CoordInner({ shapeId }: { shapeId: string }) {
  const editor = useEditor();
  const rootRef = useTeachEyeShapeAutosize(editor, shapeId, TEACH_EYE_COORD_GRID_TYPE, {
    minW: 200,
    minH: 160,
  });
  const props = useValue(
    `teach-eye-coord-${shapeId}`,
    () => {
      const s = editor.getShape(shapeId as any) as unknown as {
        type: string;
        props: CoordProps;
      } | null;
      return s && s.type === TEACH_EYE_COORD_GRID_TYPE ? s.props : null;
    },
    [editor, shapeId],
  );
  if (!props) return null;
  const cols = Math.min(24, Math.max(2, props.cols));
  const rows = Math.min(24, Math.max(2, props.rows));
  const cs = Math.min(48, Math.max(16, props.cellSize));
  const sol = safeParseJsonArray<[number, number]>(props.solutionPathJson, []);
  const path = safeParseJsonArray<[number, number]>(props.pathJson, []);
  const ring =
    props.checkState === "ok"
      ? "ring-2 ring-emerald-500"
      : props.checkState === "bad"
        ? "ring-2 ring-red-500"
        : "";
  const patch = (p: Partial<CoordProps>) =>
    editor.updateShape({
      id: shapeId as any,
      type: TEACH_EYE_COORD_GRID_TYPE as any,
      props: { ...props, ...p },
    } as any);

  const toggleCell = (x: number, y: number) => {
    const i = path.findIndex((p) => p[0] === x && p[1] === y);
    let next: [number, number][];
    if (i >= 0) next = path.filter((_, j) => j !== i);
    else next = [...path, [x, y] as [number, number]];
    patch({ pathJson: JSON.stringify(next), checkState: "idle" });
  };

  const clearPath = () => patch({ pathJson: JSON.stringify([]), checkState: "idle" });

  return (
    <div
      ref={rootRef}
      className={`inline-flex min-w-full max-w-full flex-col rounded-lg border border-white/15 bg-slate-900/95 p-3 text-slate-100 shadow-lg ${ring}`}
      onPointerDown={blockCanvasPointer}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-sky-300/90">
          {props.title}
        </div>
        <button
          type="button"
          className="rounded border border-white/20 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
          onClick={(e) => {
            e.stopPropagation();
            clearPath();
          }}
        >
          Очистить путь
        </button>
      </div>
      <p className="mt-1 text-[11px] text-slate-400">
        Клик по клеткам — траектория (как «Робот»). Проверка: совпадение с эталонным путём учителя.
      </p>
      <div
        className="mt-2 inline-block rounded border border-white/10 bg-slate-950/80 p-1"
        style={{ lineHeight: 0 }}
      >
        <div
          className="grid gap-px bg-white/15 p-px"
          style={{
            gridTemplateColumns: `repeat(${cols}, ${cs}px)`,
            gridTemplateRows: `repeat(${rows}, ${cs}px)`,
          }}
        >
          {Array.from({ length: rows * cols }, (_, idx) => {
            const x = idx % cols;
            const y = Math.floor(idx / cols);
            const onPath = path.some((p) => p[0] === x && p[1] === y);
            return (
              <button
                key={idx}
                type="button"
                className={`flex items-center justify-center border border-white/5 text-[10px] font-mono ${
                  onPath
                    ? "bg-sky-500/40 text-white"
                    : "bg-slate-900/90 text-slate-600 hover:bg-slate-800"
                }`}
                style={{ width: cs, height: cs }}
                onClick={() => toggleCell(x, y)}
                aria-label={`Клетка ${x},${y}`}
              >
                {onPath ? path.findIndex((p) => p[0] === x && p[1] === y) + 1 : ""}
              </button>
            );
          })}
        </div>
      </div>
      <CheckBar
        checkState={props.checkState as CheckState}
        onCheck={() => {
          const ok = pathsEqual(path, sol);
          patch({ checkState: ok ? "ok" : "bad" });
        }}
      />
    </div>
  );
}

export const TEACH_EYE_INFO_SHAPE_UTILS = [
  TeachEyeTruthTableShapeUtil,
  TeachEyeCoordGridShapeUtil,
] as const;
