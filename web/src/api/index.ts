import { api } from "./client";
import type {
  BankTask, BankTopic, WidgetSpec,
  Lesson, LessonRun, Participant,
  AuthProfile, StudentStats, TeacherOverview,
} from "../types";

// ── Auth & roster ──────────────────────────────────────────────────────────────

type AuthResponse = { token: string; profile: AuthProfile };
export type RosterEntry = { id: number; name: string };

export const authApi = {
  teacherLogin: (password: string) =>
    api.post<AuthResponse>("/auth/teacher/login", { password }),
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
};

// ── Bank ─────────────────────────────────────────────────────────────────────

export const bankApi = {
  tasks: (params?: { oge_task_number?: number; difficulty?: string }) => {
    const q = new URLSearchParams();
    if (params?.oge_task_number) q.set("oge_task_number", String(params.oge_task_number));
    if (params?.difficulty) q.set("difficulty", params.difficulty);
    const qs = q.toString() ? `?${q}` : "";
    return api.get<BankTask[]>(`/bank/tasks${qs}`);
  },
  topics: () => api.get<BankTopic[]>("/bank/topics"),
  widget: (taskId: number) => api.get<WidgetSpec>(`/bank/tasks/${taskId}/widget`),
  // ctx ties the attempt to a live lesson (so it shows in stats with run/scene attribution).
  grade: (taskId: number, answer: unknown, ctx?: { lesson_run_id?: number; scene_id?: number }) =>
    api.post<{ correct: boolean; oge_task_number: number | null }>(
      `/bank/tasks/${taskId}/grade`,
      { answer, ...ctx },
    ),
};

// ── UI labels (DB-backed microcopy bundle) ────────────────────────────────────
//
// Loaded once at boot from /labels and consumed via web/src/i18n/labels.ts::t().
// The bundle maps label_key → ordered list of variant strings.

export const labelsApi = {
  bundle: () => api.get<Record<string, string[]>>("/labels"),
};

// ── Me (student cabinet) ─────────────────────────────────────────────────────────

export const meApi = {
  stats: () => api.get<StudentStats>("/me/stats"),
};

// ── Lessons ───────────────────────────────────────────────────────────────────

export const lessonApi = {
  list: () => api.get<Lesson[]>("/lessons"),
  get: (id: number) => api.get<Lesson>(`/lessons/${id}`),
  create: (payload: unknown) => api.post<Lesson>("/lessons", payload),
  update: (id: number, payload: unknown) => api.put<Lesson>(`/lessons/${id}`, payload),
};

// ── Lesson runs ───────────────────────────────────────────────────────────────

type RunEnvelope = { run: LessonRun; lesson: { scenes: import("../types").Scene[] } };

export const runApi = {
  create: (lessonId: number, className: string) =>
    api.post<RunEnvelope>("/lesson-runs", { lesson_id: lessonId, class_name: className }),
  get: (runId: number) => api.get<RunEnvelope>(`/lesson-runs/${runId}`),
  byCode: (code: string) => api.get<RunEnvelope>(`/lesson-runs/by-code/${code}`),
  advance: (runId: number) => api.post(`/lesson-runs/${runId}/advance`, {}),
  // name/class are optional: an authenticated student is identified by their token, so the
  // server fills them from the roster. They remain for the legacy anonymous/desktop path.
  join: (runId: number, name = "", className = "") =>
    api.post<{ session_id: number; run: import("../types").LessonRun }>(`/lesson-runs/${runId}/join`, {
      student_name: name,
      class_name: className,
    }),
  participant: (runId: number, sessionId: number) =>
    api.get<Participant>(`/lesson-runs/${runId}/participants/${sessionId}`),
  commitWidgetState: (
    runId: number,
    sessionId: number,
    widgetId: number,
    sceneId: number,
    state: Record<string, unknown>,
  ) =>
    api.put(`/lesson-runs/${runId}/participants/${sessionId}/widget-state`, {
      widget_id: widgetId,
      scene_id: sceneId,
      state,
      preview: null,
    }),
};


// ── Task templates ─────────────────────────────────────────────────────────────

export type TemplateSlot = {
  id: string;
  label: string;
  type:
    | "enum" | "int" | "word_from_slot" | "preset" | "computed"
    | "list" | "text" | "codes" | "pick_from_slot"
    | "logic_builder" | "table_builder" | "graph_builder" | "euler_builder"
    | "executor_builder" | "pairs_builder" | "order_builder" | "url_builder" | "trace_builder";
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
