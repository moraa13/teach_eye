import { useState } from "react";
import type { WidgetProps } from "./types";
import { WIDGET_REGISTRY } from "./registry";
import ShortAnswerWidget from "./ShortAnswerWidget";
import { hintApi } from "../api";
import { useSessionStore } from "../stores/session";

export default function WidgetHost(props: WidgetProps) {
  const { widget, mode } = props;
  const Component = WIDGET_REGISTRY[widget.widget_type] ?? ShortAnswerWidget;
  const [hintText, setHintText] = useState<string | null>(null);
  const [hintTier, setHintTier] = useState(0);
  const [hintLoading, setHintLoading] = useState(false);

  const taskId = (widget.config as Record<string, unknown>)?.task_id as number | undefined;
  const studentId = useSessionStore((s) => s.auth?.profile.student_id);
  const showHintButton = mode === "play" && taskId && studentId;

  async function handleHint() {
    if (!taskId || !studentId) return;
    setHintLoading(true);
    try {
      const nextTier = hintTier + 1;
      const status = await hintApi.status(taskId, studentId);
      if (status.available_tier < nextTier) {
        setHintText("Подсказка пока недоступна. Попробуй ещё раз.");
        return;
      }
      const hint = await hintApi.get(taskId, nextTier, studentId);
      setHintText(hint.text);
      setHintTier(nextTier);
    } catch {
      setHintText("Не удалось загрузить подсказку.");
    } finally {
      setHintLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Component {...props} />
      {showHintButton && (
        <div className="border-t border-surface-200 pt-3">
          <button
            onClick={handleHint}
            disabled={hintLoading}
            className="text-sm font-medium px-3 py-1.5 rounded-lg border border-amber-300 text-amber-700 bg-amber-50 hover:bg-amber-100 transition-colors disabled:opacity-40"
          >
            {hintLoading ? "…" : hintText ? "💡 Следующая подсказка" : "💡 Подсказка"}
          </button>
          {hintText && (
            <div className="mt-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">
              {hintText}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
