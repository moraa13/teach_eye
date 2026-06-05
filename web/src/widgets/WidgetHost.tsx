import type { WidgetProps } from "./types";
import { WIDGET_REGISTRY } from "./registry";
import ShortAnswerWidget from "./ShortAnswerWidget";

/**
 * Renders the right interactive widget for `widget.widget_type`, falling back to the universal
 * short_answer card. Used both in the student session (mode="play") and the constructor preview
 * (mode="preview").
 */
export default function WidgetHost(props: WidgetProps) {
  const Component = WIDGET_REGISTRY[props.widget.widget_type] ?? ShortAnswerWidget;
  return <Component {...props} />;
}
