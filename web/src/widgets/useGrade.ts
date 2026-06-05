import { useRef, useState } from "react";
import { bankApi } from "../api";
import { t } from "../i18n/labels";

export type GradeState = "idle" | "loading" | "correct" | "wrong";

/**
 * Shared grading hook for widgets. Submits the student's assembled answer to the server
 * (never grades locally) and tracks a small state machine for visual feedback.
 *
 * On every transition into "correct" or "wrong", `phrase` is populated from the DB-backed
 * UI labels bundle using key `task.{correct|incorrect}.{ogeTaskNumber}`. The seed includes
 * an internal attempt counter so each retry yields a different variant.
 */
export function useGrade(
  taskId: number,
  ctx?: { lesson_run_id?: number; scene_id?: number },
) {
  const [state, setState] = useState<GradeState>("idle");
  const [phrase, setPhrase] = useState<string>("");
  const attemptRef = useRef(0);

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
        setPhrase(t(key, seed));
      } else {
        setPhrase("");
      }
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
    reset: () => { setState("idle"); setPhrase(""); },
  };
}
