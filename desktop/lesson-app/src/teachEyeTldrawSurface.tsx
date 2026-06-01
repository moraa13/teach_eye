import {
  Component,
  forwardRef,
  type ErrorInfo,
  type ReactNode,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
import { Tldraw, useEditor, type Editor, type TLEditorSnapshot, type TLShape } from "tldraw";
import "tldraw/tldraw.css";

import { TeachEyeWidgetShapeUtil } from "./teachEyeWidgetShape";
import {
  buildTeachEyeShapePartialFromWidget,
  mergeWidgetFromTeachEyeShape,
  type TeachEyeShapeLike,
} from "./teachEyeShapes/lessonBridge";
import { isTeachEyeManagedShapeType } from "./teachEyeShapes/constants";
import { TEACH_EYE_NATIVE_SHAPE_UTILS } from "./teachEyeShapes/nativeShapes";
import { TEACH_EYE_INFO_SHAPE_UTILS } from "./teachEyeShapes/infoShapes";
import { setTeachEyeBoardInteractionMode } from "./teachEyeShapes/boardMode";
import { resetTeachEyeStudentProgressOnPage } from "./teachEyeShapes/resetStudentProgress";
import {
  applyProgressToManagedShapes,
  collectWidgetSyncFingerprints,
  diffWidgetStateFromShape,
  fingerprintWidgetProgressState,
} from "./teachEyeShapes/studentProgressHydrate";
import type { Widget } from "./lessonRuntimeModels";
import { teachEyeDebugAppendLogLine } from "./teachEyeDebug";

const PERSIST_DEBOUNCE_MS = 380;
const STUDENT_SYNC_DEBOUNCE_MS = 380;

function widgetIdsFingerprintFromShapes(shapes: Array<{ props: { widgetId: number } }>): string {
  return shapes
    .map((s) => s.props.widgetId)
    .sort((a, b) => a - b)
    .join(",");
}

function widgetIdsFingerprintFromWidgets(widgets: Widget[]): string {
  return widgets
    .map((w) => w.id)
    .sort((a, b) => a - b)
    .join(",");
}

/** Strip session for mount — persisted session breaks reload when tldraw session schema drifts (hypothesis H12). */
function mountSnapshotDocumentOnly(o: Record<string, unknown>): TLEditorSnapshot | undefined {
  if (!(o.document && typeof o.document === "object")) return undefined;
  return { document: o.document as TLEditorSnapshot["document"] } as TLEditorSnapshot;
}

/** Store only `document` in lesson layout (stable JSON + reload). */
export function snapshotForLessonPersistence(snapshot: TLEditorSnapshot): unknown {
  if (snapshot && typeof snapshot === "object" && "document" in snapshot && snapshot.document)
    return { document: snapshot.document };
  return snapshot;
}

/** Layout field may store a full editor snapshot ({ document, session }) or only document { store, schema }. */
export function layoutSnapshotToTldraw(raw: unknown): TLEditorSnapshot | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }
  const o = raw as Record<string, unknown>;
  if ("document" in o && o.document && typeof o.document === "object") {
    return mountSnapshotDocumentOnly(o)!;
  }
  if ("store" in o && "schema" in o) {
    return { document: raw as TLEditorSnapshot["document"] } as TLEditorSnapshot;
  }
  return undefined;
}

const TEACH_EYE_BOARD_SHAPE_UTILS = [
  ...TEACH_EYE_NATIVE_SHAPE_UTILS,
  ...TEACH_EYE_INFO_SHAPE_UTILS,
  TeachEyeWidgetShapeUtil,
];

function isTeachEyeManagedBoardShape(shape: TLShape): boolean {
  return isTeachEyeManagedShapeType(shape.type);
}

function getSelectedTeachEyeWidgetId(editor: Editor): number | null {
  for (const id of editor.getSelectedShapeIds()) {
    const shape = editor.getShape(id);
    if (shape && isTeachEyeManagedBoardShape(shape)) {
      return (shape as unknown as { props: { widgetId: number } }).props.widgetId;
    }
  }
  return null;
}

class TldrawBoardErrorBoundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  override state = { err: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { err: error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("TldrawBoardErrorBoundary", error, info);
  }

  override render() {
    if (this.state.err) {
      return (
        <div
          className="teacher-tldraw-root"
          style={{ padding: 16, color: "#fecaca", overflow: "auto" }}
        >
          <strong style={{ display: "block", marginBottom: 8 }}>Ошибка доски (tldraw)</strong>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, margin: 0 }}>
            {this.state.err.stack || this.state.err.message}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}

export type TeachEyeTldrawPersistPayload = {
  snapshot: TLEditorSnapshot;
  widgets?: Widget[];
};

export type TeachEyeTldrawSurfaceHandle = {
  flushPersist: (opts?: { syncWidgetsFromShapes?: boolean }) => void;
  resetStudentWidgetProgress: () => void;
  exportSelectedTeachEyePng: () => Promise<void>;
};

export type TeachEyeTldrawSurfaceProps = {
  sceneMountKey: string;
  initialSnapshot: TLEditorSnapshot | undefined;
  widgets: Widget[];
  interactionMode?: "author" | "student";
  /** Сохранение урока (редактор). */
  onLessonPersist?: (payload: TeachEyeTldrawPersistPayload) => void;
  onWidgetSelect?: (widgetId: number | null) => void;
  onEditorReady?: (editor: Editor) => void;
  /** Ученик: POST widget-state через родителя. */
  onStudentWidgetCommit?: (
    widgetId: number,
    state: Record<string, unknown>,
    preview: Record<string, unknown> | null,
  ) => void;
  /** Ученик: слать изменения виджетов (только interactive). */
  enableStudentWidgetSync?: boolean;
  /** Прогресс сцены по строковому widget id (как в participant.progress). */
  studentProgressSlice?: Record<string, Record<string, unknown>>;
  studentSceneId?: number;
  /** Повторная гидратация при смене прогресса / сессии (строка или число). */
  studentProgressSyncKey?: string | number;
  className?: string;
};

export const TeachEyeTldrawSurface = forwardRef<
  TeachEyeTldrawSurfaceHandle,
  TeachEyeTldrawSurfaceProps
>(function TeachEyeTldrawSurface(
  {
    sceneMountKey,
    initialSnapshot,
    widgets,
    onLessonPersist,
    onWidgetSelect,
    onEditorReady,
    interactionMode = "author",
    onStudentWidgetCommit,
    enableStudentWidgetSync = false,
    studentProgressSlice = {},
    studentSceneId = 0,
    studentProgressSyncKey,
    className = "teacher-tldraw-root",
  },
  ref,
) {
  const editorRef = useRef<Editor | null>(null);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const widgetsRef = useRef(widgets);
  widgetsRef.current = widgets;

  const studentFpRef = useRef<Map<number, string>>(new Map());
  const studentBootRef = useRef(true);
  const studentSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressSliceRef = useRef(studentProgressSlice);
  progressSliceRef.current = studentProgressSlice;

  useLayoutEffect(() => {
    setTeachEyeBoardInteractionMode(interactionMode);
    return () => setTeachEyeBoardInteractionMode("author");
  }, [interactionMode]);

  useEffect(() => {
    const line = `${JSON.stringify({
      sessionId: "ffe9af",
      runId: "tldraw-mount",
      hypothesisId: "H2",
      location: "teachEyeTldrawSurface.tsx",
      message: "TeachEyeTldrawSurface mounted",
      data: {
        sceneMountKey,
        widgetCount: widgets.length,
        hasInitialSnapshot: Boolean(initialSnapshot),
        studentSync: enableStudentWidgetSync,
      },
      timestamp: Date.now(),
    })}\n`;
    teachEyeDebugAppendLogLine(line);
  }, [sceneMountKey, widgets.length, initialSnapshot, enableStudentWidgetSync]);

  const runFlushPersist = useCallback(
    (opts?: { syncWidgetsFromShapes?: boolean }) => {
      if (!onLessonPersist) return;
      try {
        const editor = editorRef.current;
        if (!editor) return;

        const shapes = editor.getCurrentPageShapes().filter(isTeachEyeManagedBoardShape);
        const shapeByWidgetId = new Map(
          shapes.map((s) => [(s as unknown as { props: { widgetId: number } }).props.widgetId, s]),
        );
        const baseWidgets = widgetsRef.current;
        const nextWidgets = baseWidgets.map((widget, orderIndex) => {
          const shape = shapeByWidgetId.get(widget.id);
          if (!shape) return widget;
          return mergeWidgetFromTeachEyeShape(
            widget,
            shape as unknown as TeachEyeShapeLike,
            orderIndex,
          );
        });

        const structureChanged =
          widgetIdsFingerprintFromShapes(
            shapes as unknown as Array<{ props: { widgetId: number } }>,
          ) !== widgetIdsFingerprintFromWidgets(baseWidgets);
        const includeWidgets = opts?.syncWidgetsFromShapes === true || structureChanged;

        let snapshot: TLEditorSnapshot;
        try {
          snapshot = editor.getSnapshot();
        } catch {
          try {
            snapshot = { document: editor.store.getStoreSnapshot() } as TLEditorSnapshot;
          } catch {
            return;
          }
        }

        const snapshotToSave = snapshotForLessonPersistence(snapshot) as TLEditorSnapshot;
        onLessonPersist(
          includeWidgets
            ? { snapshot: snapshotToSave, widgets: nextWidgets }
            : { snapshot: snapshotToSave },
        );
      } catch {
        /* logged in devtools */
      }
    },
    [onLessonPersist],
  );

  useImperativeHandle(
    ref,
    () => ({
      flushPersist: (opts) => {
        if (persistTimerRef.current) {
          clearTimeout(persistTimerRef.current);
          persistTimerRef.current = null;
        }
        runFlushPersist(opts);
      },
      resetStudentWidgetProgress: () => {
        const editor = editorRef.current;
        if (!editor) return;
        resetTeachEyeStudentProgressOnPage(editor);
        if (persistTimerRef.current) {
          clearTimeout(persistTimerRef.current);
          persistTimerRef.current = null;
        }
        runFlushPersist({ syncWidgetsFromShapes: true });
      },
      exportSelectedTeachEyePng: async () => {
        const editor = editorRef.current;
        if (!editor) return;
        const ids = editor.getSelectedShapeIds();
        if (ids.length !== 1) {
          window.alert("Выбери ровно один виджет TeachEye на доске.");
          return;
        }
        const sh = editor.getShape(ids[0]!);
        if (!sh || !isTeachEyeManagedBoardShape(sh)) {
          window.alert("Выбранный объект — не виджет TeachEye.");
          return;
        }
        const ed = editor as Editor & {
          toImage: (
            ids: string[],
            opts: { format: string; pixelRatio?: number },
          ) => Promise<{ blob: Blob }>;
        };
        const { blob } = await ed.toImage([ids[0]!], { format: "png", pixelRatio: 2 });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `teach-eye-widget-${String(ids[0]).replace(/:/g, "-")}.png`;
        a.click();
        URL.revokeObjectURL(url);
      },
    }),
    [runFlushPersist],
  );

  const schedulePersist = useCallback(() => {
    if (!onLessonPersist) return;
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(() => {
      persistTimerRef.current = null;
      runFlushPersist();
    }, PERSIST_DEBOUNCE_MS);
  }, [onLessonPersist, runFlushPersist]);

  const runStudentDiffAndCommit = useCallback(() => {
    if (!enableStudentWidgetSync || !onStudentWidgetCommit) return;
    if (studentBootRef.current) return;
    const editor = editorRef.current;
    if (!editor) return;
    const list = widgetsRef.current;
    try {
      const shapes = editor
        .getCurrentPageShapes()
        .filter((s) => isTeachEyeManagedShapeType((s as { type: string }).type));
      for (const shape of shapes) {
        const payload = diffWidgetStateFromShape(shape, list);
        if (!payload) continue;
        const wid = Number((shape.props as { widgetId: number }).widgetId);
        const fp = fingerprintWidgetProgressState(payload);
        if (studentFpRef.current.get(wid) === fp) continue;
        studentFpRef.current.set(wid, fp);
        onStudentWidgetCommit(wid, payload.state, payload.preview);
      }
    } catch {
      /* ignore */
    }
  }, [enableStudentWidgetSync, onStudentWidgetCommit]);

  const scheduleStudentSync = useCallback(() => {
    if (!enableStudentWidgetSync || !onStudentWidgetCommit) return;
    if (studentSyncTimerRef.current) clearTimeout(studentSyncTimerRef.current);
    studentSyncTimerRef.current = setTimeout(() => {
      studentSyncTimerRef.current = null;
      runStudentDiffAndCommit();
    }, STUDENT_SYNC_DEBOUNCE_MS);
  }, [enableStudentWidgetSync, onStudentWidgetCommit, runStudentDiffAndCommit]);

  const handleMount = useCallback(
    (editor: Editor) => {
      editorRef.current = editor;
      studentBootRef.current = true;
      onEditorReady?.(editor);

      const removePersist = onLessonPersist
        ? editor.store.listen(
            () => {
              schedulePersist();
            },
            { source: "user", scope: "document" },
          )
        : () => {};

      const removeStudent =
        enableStudentWidgetSync && onStudentWidgetCommit
          ? editor.store.listen(
              () => {
                scheduleStudentSync();
              },
              { source: "user", scope: "document" },
            )
          : () => {};

      try {
        bootstrapWidgetsIfNeeded(editor, widgetsRef.current, initialSnapshot);
      } catch {
        /* bootstrap error */
      }

      try {
        applyProgressToManagedShapes(
          editor,
          studentSceneId,
          widgetsRef.current,
          progressSliceRef.current,
        );
        studentFpRef.current = collectWidgetSyncFingerprints(editor, widgetsRef.current);
      } catch {
        studentFpRef.current = collectWidgetSyncFingerprints(editor, widgetsRef.current);
      }
      studentBootRef.current = false;

      return () => {
        removePersist();
        removeStudent();
        if (persistTimerRef.current) {
          clearTimeout(persistTimerRef.current);
          persistTimerRef.current = null;
        }
        if (studentSyncTimerRef.current) {
          clearTimeout(studentSyncTimerRef.current);
          studentSyncTimerRef.current = null;
        }
        try {
          if (onLessonPersist) runFlushPersist({ syncWidgetsFromShapes: true });
        } catch {
          /* */
        }
        editorRef.current = null;
      };
    },
    [
      initialSnapshot,
      onEditorReady,
      onLessonPersist,
      runFlushPersist,
      schedulePersist,
      enableStudentWidgetSync,
      onStudentWidgetCommit,
      scheduleStudentSync,
      studentSceneId,
    ],
  );

  useEffect(() => {
    if (studentProgressSyncKey === undefined) return;
    let cancelled = false;
    let attempts = 0;
    const apply = () => {
      if (cancelled) return;
      attempts++;
      if (attempts > 200) return;
      const editor = editorRef.current;
      if (!editor) {
        requestAnimationFrame(apply);
        return;
      }
      studentBootRef.current = true;
      try {
        applyProgressToManagedShapes(
          editor,
          studentSceneId,
          widgetsRef.current,
          progressSliceRef.current,
        );
        studentFpRef.current = collectWidgetSyncFingerprints(editor, widgetsRef.current);
      } catch {
        /* */
      }
      studentBootRef.current = false;
    };
    apply();
    return () => {
      cancelled = true;
    };
  }, [studentProgressSyncKey, studentSceneId, sceneMountKey]);

  useEffect(() => {
    return () => {
      editorRef.current = null;
    };
  }, []);

  return (
    <div className={className}>
      <TldrawBoardErrorBoundary>
        <Tldraw
          key={sceneMountKey}
          shapeUtils={[...TEACH_EYE_BOARD_SHAPE_UTILS]}
          snapshot={initialSnapshot}
          onMount={handleMount}
        >
          <TeachEyeLockManagedShapes interactionMode={interactionMode} />
          <TeachEyeWidgetSync widgets={widgets} />
          {onWidgetSelect ? <TeachEyeSelectionBridge onWidgetSelect={onWidgetSelect} /> : null}
        </Tldraw>
      </TldrawBoardErrorBoundary>
    </div>
  );
});

TeachEyeTldrawSurface.displayName = "TeachEyeTldrawSurface";

function TeachEyeLockManagedShapes({ interactionMode }: { interactionMode: "author" | "student" }) {
  const editor = useEditor();
  useEffect(() => {
    const lock = interactionMode === "student";
    editor.run(
      () => {
        const list = editor.getCurrentPageShapes().filter(isTeachEyeManagedBoardShape);
        if (!list.length) return;
        editor.updateShapes(
          list.map((s) => ({ id: s.id, type: s.type, isLocked: lock })) as never[],
        );
      },
      { ignoreShapeLock: true },
    );
  }, [editor, interactionMode]);
  return null;
}

function bootstrapWidgetsIfNeeded(
  editor: Editor,
  widgets: Widget[],
  initialSnapshot: TLEditorSnapshot | undefined,
): boolean {
  if (initialSnapshot) return false;
  if (!widgets.length) return false;
  const existing = editor
    .getCurrentPageShapes()
    .filter((s) => isTeachEyeManagedShapeType((s as { type: string }).type));
  if (existing.length > 0) return false;

  const partials = [];
  for (let index = 0; index < widgets.length; index++) {
    partials.push(buildTeachEyeShapePartialFromWidget(widgets[index], index));
  }
  editor.createShapes(partials as never[]);
  return true;
}

function TeachEyeWidgetSync({ widgets }: { widgets: Widget[] }) {
  const editor = useEditor();
  const widgetsRef = useRef(widgets);
  widgetsRef.current = widgets;
  const widgetsKey = widgets.map((w) => w.id).join(",");

  useEffect(() => {
    const list = widgetsRef.current;
    try {
      editor.run(() => {
        const existingIds = new Set(
          editor
            .getCurrentPageShapes()
            .filter((s) => isTeachEyeManagedShapeType((s as { type: string }).type))
            .map((s) => (s as unknown as { props: { widgetId: number } }).props.widgetId),
        );
        for (let index = 0; index < list.length; index++) {
          const w = list[index];
          if (existingIds.has(w.id)) continue;
          const partial = buildTeachEyeShapePartialFromWidget(w, index);
          editor.createShape({
            type: partial.type,
            x: partial.x,
            y: partial.y,
            props: partial.props,
          } as never);
        }
      });
    } catch {
      /* */
    }
  }, [editor, widgetsKey]);

  return null;
}

function TeachEyeSelectionBridge({
  onWidgetSelect,
}: {
  onWidgetSelect: (widgetId: number | null) => void;
}) {
  const editor = useEditor();
  const lastEmittedRef = useRef<number | null | undefined>(undefined);
  const onWidgetSelectRef = useRef(onWidgetSelect);
  onWidgetSelectRef.current = onWidgetSelect;

  useEffect(() => {
    return editor.store.listen(
      () => {
        try {
          const id = getSelectedTeachEyeWidgetId(editor);
          if (lastEmittedRef.current === id) return;
          lastEmittedRef.current = id;
          onWidgetSelectRef.current(id);
        } catch {
          /* */
        }
      },
      { scope: "session", source: "user" },
    );
  }, [editor]);

  return null;
}
