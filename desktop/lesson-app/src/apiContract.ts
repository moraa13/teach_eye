// [VIBE-CONTEXT]
// Role: Single source of truth for every backend path the desktop Lesson Mode client calls.
// State: Session 18 — extracted from inline string literals in useDesktopAppState.ts so the
//        desktop ↔ server contract is greppable in one place and cannot silently drift.
// Why: An earlier project review wrongly reported a path mismatch (hallucinated /runs/... routes).
//      Centralizing paths here makes the real contract auditable against server/main.py at a glance.
//
// Mirror of server/main.py routes. Keep in lockstep: if a route changes on the server,
// it changes here, and every call site updates by type-checking.

export const API = {
  health: "/health",
  login: "/login",

  lessons: "/lessons",
  lesson: (lessonId: number | string) => `/lessons/${lessonId}`,
  demoLesson: "/lessons/demo/ip-powers",

  lessonRuns: "/lesson-runs",
  lessonRun: (runId: number | string) => `/lesson-runs/${runId}`,
  lessonRunAdvance: (runId: number | string) => `/lesson-runs/${runId}/advance`,
  lessonRunJoin: (runId: number | string) => `/lesson-runs/${runId}/join`,

  participant: (runId: number | string, sessionId: number | string) =>
    `/lesson-runs/${runId}/participants/${sessionId}`,
  participantInspect: (runId: number | string, sessionId: number | string) =>
    `/lesson-runs/${runId}/participants/${sessionId}/inspect`,
  participantNavigate: (runId: number | string, sessionId: number | string) =>
    `/lesson-runs/${runId}/participants/${sessionId}/navigate`,
  participantStars: (runId: number | string, sessionId: number | string) =>
    `/lesson-runs/${runId}/participants/${sessionId}/stars`,
  participantWidgetState: (runId: number | string, sessionId: number | string) =>
    `/lesson-runs/${runId}/participants/${sessionId}/widget-state`,

  codeRuns: "/lesson-mode/code-runs",
} as const;
