import type { Widget } from "../types";

export type WidgetMode = "play" | "preview";

/**
 * Common props every interactive widget receives. The widget reads its config from
 * `widget.config`, lets the student manipulate, and (in play/preview) submits the resulting
 * answer string for server-side grading. `onCorrect` fires once the answer is verified correct.
 * `onWrong` fires when the answer is verified incorrect.
 */
export type WidgetProps = {
  widget: Widget;
  mode: WidgetMode;
  lessonRunId?: number;
  sceneId?: number;
  onCorrect?: () => void;
  onWrong?: () => void;
};
