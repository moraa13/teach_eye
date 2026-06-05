import { useState } from "react";
import { bankApi } from "../api";

export type GradeState = "idle" | "loading" | "correct" | "wrong";

/**
 * Shared grading hook for widgets. Submits the student's assembled answer to the server
 * (never grades locally) and tracks a small state machine for visual feedback.
 */
export function useGrade(
  taskId: number,
  ctx?: { lesson_run_id?: number; scene_id?: number },
) {
  const [state, setState] = useState<GradeState>("idle");

  async function submit(answer: string): Promise<boolean> {
    if (state === "loading" || state === "correct") return state === "correct";
    setState("loading");
    try {
      const { correct } = await bankApi.grade(taskId, answer, ctx);
      setState(correct ? "correct" : "wrong");
      return correct;
    } catch {
      setState("idle");
      return false;
    }
  }

  return { state, submit, reset: () => setState("idle") };
}
