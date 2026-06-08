import ShortAnswerCard from "../components/quiz/ShortAnswerCard";
import type { WidgetProps } from "./types";

/** Registry adapter for the universal `short_answer` widget (free text/number input). */
export default function ShortAnswerWidget({ widget, lessonRunId, sceneId, onCorrect, onWrong }: WidgetProps) {
  return (
    <ShortAnswerCard
      widget={widget}
      lessonRunId={lessonRunId}
      sceneId={sceneId}
      onCorrect={onCorrect ?? (() => {})}
      onWrong={onWrong}
    />
  );
}
