/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Editor, TLShape } from "tldraw";
import type { Widget } from "../lessonRuntimeModels";
import { TEACH_EYE_WIDGET_SHAPE_TYPE } from "../teachEyeWidgetShape";
import {
  TEACH_EYE_BINARY_DEC_TYPE,
  TEACH_EYE_CODE_PUZZLE_TYPE,
  TEACH_EYE_COORD_GRID_TYPE,
  TEACH_EYE_MATCHING_TYPE,
  TEACH_EYE_MULTIPLE_CHOICE_TYPE,
  TEACH_EYE_ORDERING_TYPE,
  TEACH_EYE_TRUTH_TABLE_TYPE,
  isTeachEyeManagedShapeType,
} from "./constants";
import { safeParseJsonArray } from "./lessonBridge";
import { buildBinaryValue, getPairDefinitions } from "../boardWidgets";

export type WidgetCommitPayload = {
  state: Record<string, unknown>;
  preview: Record<string, unknown> | null;
};

function pathsEqual(a: [number, number][], b: [number, number][]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i]![0] !== b[i]![0] || a[i]![1] !== b[i]![1]) return false;
  }
  return true;
}

function normalizeBinBits(raw: unknown[], len: number): (0 | 1)[] {
  const out: (0 | 1)[] = [];
  for (let i = 0; i < len; i++) {
    const v = raw[i];
    out.push(v === 1 ? 1 : 0);
  }
  return out;
}

function widgetById(widgets: Widget[], widgetId: number): Widget | undefined {
  return widgets.find((w) => w.id === widgetId);
}

/** Сериализация state для debounce / сравнения с последним отправленным. */
export function fingerprintWidgetProgressState(payload: WidgetCommitPayload | null): string {
  if (!payload) return "";
  try {
    return JSON.stringify(payload.state);
  } catch {
    return "";
  }
}

function previewMc(
  label: string,
  selectedIndex: number,
  completed: boolean,
): Record<string, unknown> {
  return {
    summary: label,
    metric: `вариант ${selectedIndex + 1}`,
    value: completed ? "верно" : "в работе",
  };
}

function previewBinary(
  label: string,
  tasksLen: number,
  solvedRows: number,
  completed: boolean,
): Record<string, unknown> {
  return {
    summary: label || "Двоичное разложение",
    metric: `${solvedRows}/${tasksLen}`,
    value: completed ? "готово" : "в работе",
  };
}

function previewMatch(
  label: string,
  matched: number,
  total: number,
  completed: boolean,
): Record<string, unknown> {
  return {
    summary: label || "Сопоставление",
    metric: `${matched}/${total}`,
    value: completed ? "готово" : "собирает пары",
  };
}

function previewOrder(label: string, n: number, completed: boolean): Record<string, unknown> {
  return {
    summary: label || "Порядок шагов",
    metric: `${n} шагов`,
    value: completed ? "готово" : "переставляет шаги",
  };
}

function previewCode(label: string, n: number, completed: boolean): Record<string, unknown> {
  return {
    summary: label || "Код-пазл",
    metric: `${n} строк`,
    value: completed ? "готово" : "в работе",
  };
}

function previewTruth(label: string, completed: boolean): Record<string, unknown> {
  return {
    summary: label || "Таблица истинности",
    metric: "столбец F",
    value: completed ? "готово" : "в работе",
  };
}

function previewCoord(label: string, completed: boolean): Record<string, unknown> {
  return {
    summary: label || "Сетка",
    metric: "путь",
    value: completed ? "готово" : "в работе",
  };
}

export function diffWidgetStateFromShape(
  shape: TLShape,
  widgets: Widget[],
): WidgetCommitPayload | null {
  const shapeType = shape.type as string;
  if (!isTeachEyeManagedShapeType(shapeType)) return null;
  if (shapeType === TEACH_EYE_WIDGET_SHAPE_TYPE) return null;

  const p = shape.props as Record<string, unknown>;
  const widgetId = Number(p.widgetId);
  const widget = widgetById(widgets, widgetId);
  const title = typeof p.title === "string" ? p.title : widget?.title || "";

  if (shapeType === TEACH_EYE_MULTIPLE_CHOICE_TYPE) {
    const correctIndex = typeof p.correctIndex === "number" ? p.correctIndex : 0;
    const selectedIndex = typeof p.selectedIndex === "number" ? p.selectedIndex : -1;
    if (selectedIndex < 0) {
      return {
        state: { selected_index: -1, completed: false },
        preview: previewMc(title, 0, false),
      };
    }
    const completed = selectedIndex === correctIndex;
    return {
      state: { selected_index: selectedIndex, completed },
      preview: previewMc(title, selectedIndex, completed),
    };
  }

  if (shapeType === TEACH_EYE_BINARY_DEC_TYPE) {
    const weights = safeParseJsonArray<number>(String(p.weightsJson ?? "[]"), [8, 4, 2, 1]);
    const parsed = safeParseJsonArray<unknown>(
      String(p.bitsJson ?? "[]"),
      weights.map(() => 0),
    );
    const bits = normalizeBinBits(parsed, weights.length);
    const tasks =
      widget && widget.widget_type === "binary_decomposition" && Array.isArray(widget.config.tasks)
        ? (widget.config.tasks as Array<{ target_value?: number; bit_count?: number }>)
        : [
            {
              target_value: typeof p.targetNumber === "number" ? p.targetNumber : 0,
              bit_count: weights.length,
            },
          ];
    const rows = tasks.map((t, idx) => {
      if (idx === 0) return { bits: [...bits] };
      const bc = Math.max(1, Number(t.bit_count) || 8);
      return { bits: Array(bc).fill(0) as number[] };
    });
    const completed = tasks.every((entry, index: number) => {
      const row = rows[index];
      return row ? buildBinaryValue(row.bits) === Number(entry?.target_value) : false;
    });
    const solvedRows = tasks.filter((entry, index: number) => {
      const row = rows[index];
      return row ? buildBinaryValue(row.bits) === Number(entry?.target_value) : false;
    }).length;
    return {
      state: { rows, completed },
      preview: previewBinary(title, tasks.length, solvedRows, completed),
    };
  }

  if (shapeType === TEACH_EYE_MATCHING_TYPE) {
    const right = safeParseJsonArray<string>(String(p.rightItemsJson ?? "[]"), []);
    const connections = safeParseJsonArray<[number, number]>(String(p.connectionsJson ?? "[]"), []);
    const pairs = widget ? getPairDefinitions(widget) : [];
    const matches: Record<string, string> = {};
    for (const [li, ri] of connections) {
      matches[String(li)] = right[ri] ?? "";
    }
    const matchedCount = pairs.filter(
      (pair, index: number) => matches[String(index)] === pair?.right,
    ).length;
    const completed = pairs.length > 0 && matchedCount === pairs.length;
    return {
      state: { matches, matched_count: matchedCount, completed },
      preview: previewMatch(title, matchedCount, pairs.length, completed),
    };
  }

  if (shapeType === TEACH_EYE_ORDERING_TYPE) {
    const items = safeParseJsonArray<{ id: string; text: string }>(String(p.itemsJson ?? "[]"), []);
    const byId = new Map(items.map((it) => [it.id, it]));
    let orderIds = safeParseJsonArray<string>(String(p.orderIdsJson ?? "[]"), []);
    orderIds = orderIds.filter((id) => byId.has(id));
    const order = orderIds.map((id) => byId.get(id)!.text);
    const correct = safeParseJsonArray<string>(
      String(p.correctOrderJson ?? "[]"),
      items.map((it) => it.id),
    );
    const completed =
      correct.length > 0 &&
      correct.length === orderIds.length &&
      correct.every((id, i) => id === orderIds[i]);
    return {
      state: { order, completed },
      preview: previewOrder(title, order.length, completed),
    };
  }

  if (shapeType === TEACH_EYE_CODE_PUZZLE_TYPE) {
    const assembly = safeParseJsonArray<string>(String(p.assemblyJson ?? "[]"), []);
    const order = assembly;
    const want =
      typeof p.solution === "string"
        ? p.solution
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean)
            .join("\n")
            .trim()
        : "";
    const built = assembly.join("\n").trim();
    const completed = Boolean(want) && built === want;
    return {
      state: { order, completed },
      preview: previewCode(title, order.length, completed),
    };
  }

  if (shapeType === TEACH_EYE_TRUTH_TABLE_TYPE) {
    const vc = Math.min(3, Math.max(2, Number(p.varCount) || 2));
    const n = 2 ** vc;
    let solution = safeParseJsonArray<number>(String(p.solutionJson ?? "[]"), []).map((x) =>
      x === 1 ? 1 : 0,
    );
    while (solution.length < n) solution.push(0);
    solution = solution.slice(0, n);
    let outputs = safeParseJsonArray<number>(String(p.outputsJson ?? "[]"), []).map((x) =>
      x === 1 ? 1 : 0,
    );
    while (outputs.length < n) outputs.push(0);
    outputs = outputs.slice(0, n);
    const completed = outputs.every((v, i) => v === (solution[i] ?? 0));
    return {
      state: { outputs, completed },
      preview: previewTruth(title, completed),
    };
  }

  if (shapeType === TEACH_EYE_COORD_GRID_TYPE) {
    const sol = safeParseJsonArray<[number, number]>(String(p.solutionPathJson ?? "[]"), []);
    const path = safeParseJsonArray<[number, number]>(String(p.pathJson ?? "[]"), []);
    const completed = pathsEqual(path, sol);
    return {
      state: { path, completed },
      preview: previewCoord(title, completed),
    };
  }

  return null;
}

export function applyProgressToManagedShapes(
  editor: Editor,
  _sceneId: number,
  widgets: Widget[],
  progressByWidgetId: Record<string, Record<string, unknown>>,
): void {
  const shapes = editor.getCurrentPageShapes().filter((s) => isTeachEyeManagedShapeType(s.type));
  if (!shapes.length) return;

  editor.run(
    () => {
      for (const shape of shapes) {
        const id = shape.id;
        const t = shape.type as string;
        const p = shape.props as Record<string, unknown>;
        const wid = Number(p.widgetId);
        const progress = progressByWidgetId[String(wid)] ?? {};

        if (t === TEACH_EYE_WIDGET_SHAPE_TYPE) continue;

        if (t === TEACH_EYE_MULTIPLE_CHOICE_TYPE) {
          if (!("selected_index" in progress)) continue;
          const si = typeof progress.selected_index === "number" ? progress.selected_index : -1;
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: { ...p, selectedIndex: si, checkState: "idle" },
          } as any);
          continue;
        }

        if (t === TEACH_EYE_BINARY_DEC_TYPE) {
          if (!Array.isArray(progress.rows) || progress.rows.length === 0) continue;
          const weights = safeParseJsonArray<number>(String(p.weightsJson ?? "[]"), [8, 4, 2, 1]);
          const rows = progress.rows;
          const row0 =
            rows[0] && typeof rows[0] === "object" && !Array.isArray(rows[0])
              ? (rows[0] as Record<string, unknown>)
              : null;
          const rawBits =
            row0 && Array.isArray(row0.bits)
              ? row0.bits.map((b) => (b ? 1 : 0))
              : weights.map(() => 0);
          const bits = normalizeBinBits(rawBits, weights.length);
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: { ...p, bitsJson: JSON.stringify(bits), checkState: "idle" },
          } as any);
          continue;
        }

        if (t === TEACH_EYE_MATCHING_TYPE) {
          const matchesObj =
            progress.matches &&
            typeof progress.matches === "object" &&
            !Array.isArray(progress.matches)
              ? (progress.matches as Record<string, unknown>)
              : null;
          if (!matchesObj || Object.keys(matchesObj).length === 0) continue;
          const right = safeParseJsonArray<string>(String(p.rightItemsJson ?? "[]"), []);
          const left = safeParseJsonArray<string>(String(p.leftItemsJson ?? "[]"), []);
          const connections: [number, number][] = [];
          for (let li = 0; li < left.length; li++) {
            const v = matchesObj[String(li)];
            if (typeof v !== "string" || !v) continue;
            const ri = right.indexOf(v);
            if (ri >= 0) connections.push([li, ri]);
          }
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: {
              ...p,
              connectionsJson: JSON.stringify(connections),
              pendingLeftIndex: -1,
              checkState: "idle",
            },
          } as any);
          continue;
        }

        if (t === TEACH_EYE_ORDERING_TYPE) {
          const fromProgress = Array.isArray(progress.order) ? (progress.order as string[]) : [];
          if (fromProgress.length === 0) continue;
          const items = safeParseJsonArray<{ id: string; text: string }>(
            String(p.itemsJson ?? "[]"),
            [],
          );
          const byText = new Map(items.map((it) => [it.text, it.id]));
          const orderIds: string[] = [];
          for (const text of fromProgress) {
            const idFound = byText.get(text);
            if (idFound) orderIds.push(idFound);
          }
          const seen = new Set(orderIds);
          for (const it of items) {
            if (!seen.has(it.id)) orderIds.push(it.id);
          }
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: { ...p, orderIdsJson: JSON.stringify(orderIds), checkState: "idle" },
          } as any);
          continue;
        }

        if (t === TEACH_EYE_CODE_PUZZLE_TYPE) {
          const fromProgress = Array.isArray(progress.order) ? (progress.order as string[]) : [];
          if (fromProgress.length === 0) continue;
          const allLines = safeParseJsonArray<string>(String(p.snippetsJson ?? "[]"), []);
          const wgt = widgetById(widgets, wid);
          const configLines =
            wgt && wgt.widget_type === "code_puzzle" && Array.isArray(wgt.config.lines)
              ? wgt.config.lines.map(String)
              : allLines;
          const pool = configLines.length > 0 ? [...new Set(configLines)] : [...new Set(allLines)];
          const assembly = fromProgress.filter((l) => pool.includes(l));
          const bank = pool.filter((l) => !assembly.includes(l));
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: {
              ...p,
              snippetsJson: JSON.stringify([...bank, ...assembly]),
              assemblyJson: JSON.stringify(assembly),
              checkState: "idle",
            },
          } as any);
          continue;
        }

        if (t === TEACH_EYE_TRUTH_TABLE_TYPE) {
          if (!Array.isArray(progress.outputs)) continue;
          const vc = Math.min(3, Math.max(2, Number(p.varCount) || 2));
          const n = 2 ** vc;
          let outputs = (progress.outputs as unknown[]).map((x) => (x === 1 ? 1 : 0));
          while (outputs.length < n) outputs.push(0);
          outputs = outputs.slice(0, n);
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: { ...p, outputsJson: JSON.stringify(outputs), checkState: "idle" },
          } as any);
          continue;
        }

        if (t === TEACH_EYE_COORD_GRID_TYPE) {
          if (!("path" in progress)) continue;
          const rawPath = Array.isArray(progress.path) ? progress.path : [];
          const path: [number, number][] = [];
          for (const entry of rawPath) {
            if (
              Array.isArray(entry) &&
              entry.length >= 2 &&
              typeof entry[0] === "number" &&
              typeof entry[1] === "number"
            ) {
              path.push([entry[0]!, entry[1]!]);
            }
          }
          editor.updateShape({
            id: id as any,
            type: t as any,
            props: { ...p, pathJson: JSON.stringify(path), checkState: "idle" },
          } as any);
        }
      }
    },
    { ignoreShapeLock: true },
  );
}

/** После гидратации — начальные отпечатки, чтобы не слать POST сразу. */
export function collectWidgetSyncFingerprints(
  editor: Editor,
  widgets: Widget[],
): Map<number, string> {
  const out = new Map<number, string>();
  const shapes = editor.getCurrentPageShapes().filter((s) => isTeachEyeManagedShapeType(s.type));
  for (const shape of shapes) {
    const p = shape.props as { widgetId?: number };
    const wid = Number(p.widgetId);
    const payload = diffWidgetStateFromShape(shape, widgets);
    out.set(wid, fingerprintWidgetProgressState(payload));
  }
  return out;
}
