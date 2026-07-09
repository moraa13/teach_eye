import { useRef, useState } from "react";
import { bankApi } from "../api";
import { useStarStore } from "../stores/star";
import { t } from "../i18n/labels";

export type GradeState = "idle" | "loading" | "correct" | "wrong";

/**
 * Shared grading hook for widgets. Submits the student's assembled answer to the server
 * (never grades locally) and tracks a small state machine for visual feedback.
 *
 * When the server returns star_available=true (probability decreases per retry), the global
 * star store is notified — a single FlyingStar overlay in the app root renders the animation.
 * score_earned and attempt_number are also returned for the correct-answer chip.
 */
export function useGrade(
  taskId: number,
  ctx?: { lesson_run_id?: number; scene_id?: number },
) {
  const [state, setState] = useState<GradeState>("idle");
  const [phrase, setPhrase] = useState<string>("");
  const [scoreEarned, setScoreEarned] = useState<number | null>(null);
  const [attemptNumber, setAttemptNumber] = useState<number | null>(null);
  const attemptRef = useRef(0);
  const showStar = useStarStore((s) => s.show);

  async function submit(answer: string): Promise<boolean> {
    if (state === "loading" || state === "correct") return state === "correct";
    setState("loading");
    try {
      const res = await bankApi.grade(taskId, answer, ctx);
      attemptRef.current += 1;
      const ogeNum = res.oge_task_number;
      const seed = `${ctx?.lesson_run_id ?? "x"}:${taskId}:${attemptRef.current}`;
      if (ogeNum != null) {
        const key = res.correct ? `task.correct.${ogeNum}` : `task.incorrect.${ogeNum}`;
        setPhrase(res.voice_line || t(key, seed));
      } else {
        setPhrase(res.voice_line || "");
      }
      if (res.score_earned != null) setScoreEarned(res.score_earned);
      if (res.attempt_number != null) setAttemptNumber(res.attempt_number);
      if (res.star_available) showStar(taskId);
      setState(res.correct ? "correct" : "wrong");
      return res.correct;
    } catch {
      setState("idle");
      setPhrase("");
      return false;
    }
  }

  return {
    state,
    phrase,
    submit,
    scoreEarned,
    attemptNumber,
    reset: () => {
      setState("idle");
      setPhrase("");
      setScoreEarned(null);
      setAttemptNumber(null);
    },
  };
}
