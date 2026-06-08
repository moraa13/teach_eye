import { api } from "./client";
import type {
  BankTask, BankTopic, WidgetSpec,
  Lesson, LessonRun, Participant,
  AuthProfile, StudentStats, TeacherOverview,
  LessonRunStats, ScoreConfig,
} from "../types";

// ── Auth & roster ──────────────────────────────────────────────────────────────

type AuthResponse = { token: string; profile: AuthProfile };
export type RosterEntry = { id: number; name: string };

export const authApi = {
  teacherLogin: (name: string, password: string) =>
    api.post<AuthResponse>("/auth/teacher/login", { name, password }),
  teacherRegister: (name: string, password: string) =>
    api.post<AuthResponse>("/auth/teacher/register", { name, password }),
  studentLogin: (studentId: number, pin: string) =>
    api.post<AuthResponse>("/auth/student/login", { student_id: studentId, pin }),
  logout: () => api.post<{ ok: boolean }>("/auth/logout", {}),
  me: () => api.get<AuthProfile>("/auth/me"),
  classes: () => api.get<{ classes: string[] }>("/classes"),
  roster: (className: string) =>
    api.get<{ class_name: string; students: RosterEntry[] }>(
      `/roster/${encodeURIComponent(className)}`,
    ),
};

// ── Teacher: roster management ───────────────────────────────────────────────────

export type RosterStudent = {
  id: number;
  name: string;
  class_name: string;
  has_pin: boolean;
  last_seen: string | null;
  created_at: string | null;
};

export const teacherApi = {
  students: (className?: string) =>
    api.get<RosterStudent[]>(
      `/teacher/students${className ? `?class_name=${encodeURIComponent(className)}` : ""}`,
    ),
  createStudent: (name: string, className: string) =>
    api.post<RosterStudent>("/teacher/students", { name, class_name: className }),
  updateStudent: (id: number, patch: { name?: string; class_name?: string }) =>
    api.patch<RosterStudent>(`/teacher/students/${id}`, patch),
  deleteStudent: (id: number) =>
    api.del<{ ok: boolean; deleted: number }>(`/teacher/students/${id}`),
  setPin: (id: number) =>
    api.post<{ student_id: number; name: string; pin: string }>(
      `/teacher/students/${id}/pin`,
      {},
    ),
  importStudents: (students: { name: string; class_name: string }[]) =>
    api.post<{ created: number; skipped: number }>("/teacher/students/import", { students }),
  overview: (className?: string) =>
    api.get<TeacherOverview>(
      `/teacher/overview${className ? `?class_name=${encodeURIComponent(className)}` : ""}`,
    ),
  studentStats: (id: number) => api.get<StudentStats>(`/teacher/students/${id}/stats`),
  lessonRunStats: (runId: number) => api.get<LessonRunStats>(`/teacher/lessons/${runId}/stats`),
  scoreConfigs: (lessonRunId?: number) =>
    api.get<ScoreConfig[]>(
      `/teacher/score-configs${lessonRunId != null ? `?lesson_run_id=${lessonRunId}` : ""}`,
    ),
  createScoreConfig: (payload: {
    lesson_run_id?: number | null;
    name?: string | null;
    base_points_per_task?: number;
    intervals: { min_score: number; grade: string }[];
  }) => api.post<ScoreConfig>("/teacher/score-configs", payload),
  updateScoreConfig: (id: number, payload: {
    lesson_run_id?: number | null;
    name?: string | null;
    base_points_per_task?: number;
    intervals: { min_score: number; grade: string }[];
  }) => api.put<ScoreConfig>(`/teacher/score-configs/${id}`, payload),
  deleteScoreConfig: (id: number) =>
    api.del<{ ok: boolean; deleted: number }>(`/teacher/score-configs/${id}`),
  exportExcelUrl: (params?: { class_name?: string; lesson_run_id?: number }) => {
    const q = new URLSearchParams();
    if (params?.class_name) q.set("class_name", params.class_name);
    if (params?.lesson_run_id != null) q.set("lesson_run_id", String(params.lesson_run_id));
    return `/teacher/export/excel${q.toString() ? `?${q}` : ""}`;
  },
};

// ── Bank ─────────────────────────────────────────────────────────────────────

export const bankApi = {
  tasks: (params?: { oge_task_number?: number; difficulty?: string; q?: string }) => {
    const q = new URLSearchParams();
    if (params?.oge_task_number) q.set("oge_task_number", String(params.oge_task_number));
    if (params?.difficulty) q.set("difficulty", params.difficulty);
    if (params?.q) q.set("q", params.q);
    const qs = q.toString() ? `?${q}` : "";
    return api.get<BankTask[]>(`/bank/tasks${qs}`);
  },
  topics: () => api.get<BankTopic[]>("/bank/topics"),
  widget: (taskId: number) => api.get<WidgetSpec>(`/bank/tasks/${taskId}/widget`),
  deleteTask: (id: number) =>
    api.del<void>(`/bank/tasks/${id}`),
  publishTask: (id: number) =>
    api.post<{ ok: boolean; task_id: number }>(`/bank/tasks/${id}/publish`, {}),
  publishDraft: (draftId: number) =>
    api.post<{ task_id: number; draft_id: number; status: string }>(
      `/bank/drafts/${draftId}/commit`,
      { overrides: {} },
    ),
  grade: (taskId: number, answer: unknown, ctx?: { lesson_run_id?: number; scene_id?: number }) =>
    api.post<{
      correct: boolean;
      oge_task_number: number | null;
      attempt_number?: number;
      score_earned?: number;
      star_available?: boolean;
    }>(
      `/bank/tasks/${taskId}/grade`,
      { answer, ...ctx },
    ),
  claimStar: (taskId: number) =>
    api.post<{ score_earned: number; claimed: boolean }>(`/bank/tasks/${taskId}/claim-star`, {}),
};

// ── Hints (Socratic ladder) ───────────────────────────────────────────────────

export const hintApi = {
  status: (taskId: number, studentId: number) =>
    api.get<{ task_id: number; student_id: number; failed_attempts: number; available_tier: number }>(
      `/tasks/${taskId}/hint-status?student_id=${studentId}`,
    ),
  get: (taskId: number, tier: number, studentId?: number) =>
    api.get<{ task_id: number; tier: number; text: string }>(
      `/tasks/${taskId}/hint?tier=${tier}${studentId ? `&student_id=${studentId}` : ""}`,
    ),
};

// ── UI labels (DB-backed microcopy bundle) ────────────────────────────────────
//
// Loaded once at boot from /labels and consumed via web/src/i18n/labels.ts::t().
// The bundle maps label_key → ordered list of variant strings.

export const labelsApi = {
  bundle: () => api.get<Record<string, string[]>>("/labels"),
};

// ── Uploads ──────────────────────────────────────────────────────────────────

export const uploadApi = {
  image: (file: Blob) => {
    const fd = new FormData();
    fd.append("file", file);
    return api.upload<{ url: string; id: number }>("/uploads/image", fd);
  },
};

// ── Me (student cabinet) ─────────────────────────────────────────────────────────

export type HomeworkItem = {
  run_id: number;
  lesson_title: string;
  class_name: string;
  status: string;
  completed: boolean;
  stars_tenths: number;
  started_at: string | null;
  ended_at: string | null;
};

export type MissedItem = {
  run_id: number;
  lesson_title: string;
  class_name: string;
  status: string;
  started_at: string | null;
  ended_at: string | null;
};

export const meApi = {
  stats: () => api.get<StudentStats>("/me/stats"),
  homework: () => api.get<{ homework: HomeworkItem[]; missed: MissedItem[] }>("/me/homework"),
};

// ── Lessons ───────────────────────────────────────────────────────────────────

export const lessonApi = {
  list: () => api.get<Lesson[]>("/lessons"),
  get: (id: number) => api.get<Lesson>(`/lessons/${id}`),
  create: (payload: unknown) => api.post<Lesson>("/lessons", payload),
  update: (id: number, payload: unknown) => api.put<Lesson>(`/lessons/${id}`, payload),
  deleteLesson: (id: number) =>
    api.del<void>(`/lessons/${id}`),
  listFiltered: (params: { q?: string; grade_band?: string; author?: string }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.grade_band) qs.set("grade_band", params.grade_band);
    if (params.author) qs.set("author", params.author);
    const query = qs.toString();
    return api.get<Lesson[]>(`/lessons${query ? `?${query}` : ""}`);
  },
  assignAuthor: (id: number, author_name: string) =>
    api.patch<{ ok: boolean }>(`/lessons/${id}/author`, { author_name }),
  listAuthors: () => api.get<string[]>("/lessons/authors"),
};

// ── Lesson runs ───────────────────────────────────────────────────────────────

type RunEnvelope = { run: LessonRun; lesson: { scenes: import("../types").Scene[] } };

export type CodeRunRecord = {
  id: number;
  scene_id: number | null;
  scene_title: string;
  source_code: string;
  status: string;
  exit_code: number | null;
  stdout_text: string;
  stderr_text: string;
  friendly_error: string;
  duration_ms: number | null;
  created_at: string | null;
};

export type ParticipantInspect = {
  participant: Participant & { progress_version?: number; activity_points?: number };
  scene: import("../types").Scene | null;
  lesson: { id: number | null; title: string };
  code_runs: CodeRunRecord[];
};

export const runApi = {
  list: () => api.get<LessonRun[]>("/lesson-runs"),
  create: (lessonId: number, className: string) =>
    api.post<RunEnvelope>("/lesson-runs", { lesson_id: lessonId, class_name: className }),
  get: (runId: number) => api.get<RunEnvelope>(`/lesson-runs/${runId}`),
  byCode: (code: string) => api.get<RunEnvelope>(`/lesson-runs/by-code/${code}`),
  advance: (runId: number, sceneIndex?: number) =>
    api.post<RunEnvelope>(`/lesson-runs/${runId}/advance`, sceneIndex == null ? {} : { scene_index: sceneIndex }),
  navigate: (runId: number, sessionId: number, sceneIndex: number) =>
    api.post<RunEnvelope>(`/lesson-runs/${runId}/participants/${sessionId}/navigate`, { scene_index: sceneIndex }),
  endRun: (runId: number) =>
    api.post<RunEnvelope>(`/lesson-runs/${runId}/end`, {}),
  setComment: (runId: number, text: string | null) =>
    api.post<RunEnvelope>(`/lesson-runs/${runId}/comment`, { text }),
  claimGuestProgress: (runId: number, sessionId: number, targetStudentId: number) =>
    api.post<{ ok: boolean; new_session_id: number; target_student: { id: number; name: string } }>(
      `/lesson-runs/${runId}/participants/${sessionId}/claim`,
      { target_student_id: targetStudentId },
    ),
  // name/class are optional: an authenticated student is identified by their token, so the
  // server fills them from the roster. They remain for the legacy anonymous/desktop path.
  join: (runId: number, name = "", className = "") =>
    api.post<{ session_id: number; run: import("../types").LessonRun }>(`/lesson-runs/${runId}/join`, {
      student_name: name,
      class_name: className,
    }),
  participant: (runId: number, sessionId: number) =>
    api.get<Participant>(`/lesson-runs/${runId}/participants/${sessionId}`),
  inspect: (runId: number, sessionId: number) =>
    api.get<ParticipantInspect>(`/lesson-runs/${runId}/participants/${sessionId}/inspect`),
  commitWidgetState: (
    runId: number,
    sessionId: number,
    widgetId: number,
    sceneId: number,
    state: Record<string, unknown>,
  ) =>
    api.post<{ progress: Record<string, Record<string, unknown>>; activity_points: number }>(
      `/lesson-runs/${runId}/participants/${sessionId}/widget-state`,
      {
        widget_id: widgetId,
        scene_id: sceneId,
        state,
        preview: null,
      },
    ),
  injectWidget: (runId: number, sceneIndex: number, taskId: number) =>
    api.post<{ snapshot: unknown; widget: unknown }>(
      `/lesson-runs/${runId}/scenes/${sceneIndex}/widgets`,
      { task_id: taskId },
    ),
  quizStart: (runId: number, taskIds: number[]) =>
    api.post<RunEnvelope>(`/lesson-runs/${runId}/quiz/start`, { task_ids: taskIds }),
  quizAnswer: (runId: number, answer: string) =>
    api.post<{ correct: boolean; quiz: unknown }>(`/lesson-runs/${runId}/quiz/answer`, { answer }),
  quizControl: (runId: number, action: "skip" | "stop") =>
    api.post<RunEnvelope>(`/lesson-runs/${runId}/quiz/control`, { action }),
  spotlight: (runId: number, sessionId: number | null) =>
    api.post<RunEnvelope>(`/lesson-runs/${runId}/spotlight`, { session_id: sessionId }),
  injectTextBlock: (runId: number, sceneIndex: number, text: string, variant: "heading" | "paragraph" = "paragraph", reveal?: boolean, revealDelayMs?: number) =>
    api.post<RunEnvelope>(`/lesson-runs/${runId}/scenes/${sceneIndex}/text-block`, {
      text, variant, reveal: reveal ?? false, reveal_delay_ms: revealDelayMs,
    }),
  injectImage: (runId: number, sceneIndex: number, url: string) =>
    api.post<RunEnvelope>(`/lesson-runs/${runId}/scenes/${sceneIndex}/image`, { url }),
};


// ── Task templates ─────────────────────────────────────────────────────────────

export type TemplateSlot = {
  id: string;
  label: string;
  type:
    | "enum" | "int" | "word_from_slot" | "preset" | "computed"
    | "list" | "text" | "codes" | "pick_from_slot"
    | "logic_builder" | "table_builder" | "graph_builder" | "euler_builder"
    | "executor_builder" | "url_builder" | "trace_builder";
  options?: string[];
  default?: string | number;
  range?: [number, number];
  source_slot?: string;
  word_bank?: Record<string, string[]>;
};

export type TaskTemplate = {
  id: number;
  title: string;
  oge_task_number: number;
  difficulty: string;
  task_family: string;
  slots: TemplateSlot[];
  stem_template: string;
  question: string;
  answer_format: string;
  status: string;
};

export type TemplatePreview = {
  stem: string;
  question: string;
  extra_text: string;
  answer_format: string;
  resolved_slots: Record<string, string>;
};

export type GenerateResult = {
  task_id: number;
  content_hash: string;
  already_in_lesson: boolean;
  widget: import("../types").WidgetSpec;
};

export const templateApi = {
  list: (ogeNum?: number) => {
    const qs = ogeNum != null ? `?oge_task_number=${ogeNum}` : "";
    return api.get<TaskTemplate[]>(`/templates${qs}`);
  },
  get: (id: number) => api.get<TaskTemplate>(`/templates/${id}`),
  preview: (id: number, slotValues: Record<string, string>, extraText = "") =>
    api.post<TemplatePreview>(`/templates/${id}/preview`, {
      slot_values: slotValues,
      extra_text: extraText,
    }),
  generate: (id: number, slotValues: Record<string, string>, extraText = "", lessonId?: number) =>
    api.post<GenerateResult>(`/templates/${id}/generate`, {
      slot_values: slotValues,
      extra_text: extraText,
      lesson_id: lessonId ?? null,
    }),
};
