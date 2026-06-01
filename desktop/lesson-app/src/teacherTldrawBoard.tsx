import { forwardRef } from "react";
import type { Editor, TLEditorSnapshot } from "tldraw";
import type { Widget } from "./lessonRuntimeModels";

import {
  TeachEyeTldrawSurface,
  type TeachEyeTldrawPersistPayload,
  type TeachEyeTldrawSurfaceHandle,
  layoutSnapshotToTldraw,
  snapshotForLessonPersistence,
} from "./teachEyeTldrawSurface";

export type TeacherTldrawPersistPayload = TeachEyeTldrawPersistPayload;

export type TeacherTldrawBoardHandle = TeachEyeTldrawSurfaceHandle;

export type TeacherTldrawBoardProps = {
  sceneMountKey: string;
  initialSnapshot: TLEditorSnapshot | undefined;
  widgets: Widget[];
  onPersist: (payload: TeacherTldrawPersistPayload) => void;
  onWidgetSelect?: (widgetId: number | null) => void;
  onEditorReady?: (editor: Editor) => void;
  interactionMode?: "author" | "student";
};

export const TeacherTldrawBoard = forwardRef<TeacherTldrawBoardHandle, TeacherTldrawBoardProps>(
  function TeacherTldrawBoard({ onPersist, ...rest }, ref) {
    return <TeachEyeTldrawSurface ref={ref} onLessonPersist={onPersist} {...rest} />;
  },
);

TeacherTldrawBoard.displayName = "TeacherTldrawBoard";

export { layoutSnapshotToTldraw, snapshotForLessonPersistence };
