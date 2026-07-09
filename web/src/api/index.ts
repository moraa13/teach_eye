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
  tasks: (params?: {
    oge_task_number?: number;
    exam_task_number?: number;
    task_source?: string;
    difficulty?: string;
    q?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.oge_task_number) q.set("oge_task_number", String(params.oge_task_number));
    if (params?.exam_task_number) q.set("exam_task_number", String(params.exam_task_number));
    if (params?.task_source) q.set("task_source", params.task_source);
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
      voice_line?: string | null;
      attempt_number?: number;
      score_earned?: number;
      star_available?: boolean;
    }>(
      `/bank/tasks/${taskId}/grade`,
      { answer, ...ctx },
    ),
  claimStar: (taskId: number) =>
    api.post<{ score_earned: number; claimed: boolean }>(`/bank/tasks/${taskId}/claim-star`, {}),
  createFreeform: (payload: {
    title: string;
    oge_task_number: number | null;
    difficulty: "easy" | "medium" | "hard";
    stem_html: string;
    answer_type: string;
    answer: string;
    widget_type: string;
    widget_config: Record<string, unknown>;
  }) => api.post<BankTask>("/bank/tasks/freeform", payload),
  getFull: (id: number) =>
    api.get<{
      id: number;
      title: string;
      oge_task_number: number | null;
      difficulty: "easy" | "medium" | "hard";
      stem_html: string;
      answer_type: string;
      answer: string;
      widget_config: Record<string, unknown>;
    }>(`/bank/tasks/${id}/full`),
  updateFreeform: (
    id: number,
    payload: {
      title: string;
      oge_task_number: number | null;
      difficulty: "easy" | "medium" | "hard";
      stem_html: string;
      answer_type: string;
      answer: string;
      widget_type: string;
      widget_config: Record<string, unknown>;
    },
  ) => api.patch<BankTask>(`/bank/tasks/${id}`, payload),
};

export type PhraseBankTopic = {
  title: string;
  oge_tasks: number[];
  placeholders: string[];
  correct: string[];
  correct_struggle: string[];
  incorrect: string[];
  incorrect_repeat: string[];
  hint: string[];
  signature: string[];
  [key: string]: unknown;
};

export type PhraseBank = {
  common: Record<string, string[]>;
  streaks: Record<string, string[]>;
  topics: Record<string, PhraseBankTopic>;
  voice_profiles: Record<string, unknown>;
  [key: string]: unknown;
};

export const phraseBankApi = {
  get: () => api.get<PhraseBank>("/teacher/phrase-bank"),
  save: (bank: PhraseBank) =>
    api.put<{ ok: boolean; errors: string[] }>("/teacher/phrase-bank", { bank }),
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
  list: () => api.get<Lesson[]>("/lessons?include_scenes=true"),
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
    qs.set("include_scenes", "true");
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
  // server fills them from the roster. Anonymous joins still pass name/class for guest progress.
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
  blockAdvance: (runId: number, blockIndex?: number) =>
    api.post<RunEnvelope>(`/lesson-runs/${runId}/block-advance`, { block_index: blockIndex ?? null }),
};


// ── Task templates ─────────────────────────────────────────────────────────────

export type TemplateSlot = {
  id: string;
  label: string;
  type:
    | "enum" | "int" | "word_from_slot" | "preset" | "computed"
    | "list" | "text" | "codes" | "pick_from_slot"
    | "logic_builder" | "table_builder" | "graph_builder" | "euler_builder"
    | "executor_builder" | "url_builder" | "trace_builder" | "truth_table_builder";
  options?: string[];
  default?: string | number;
  range?: [number, number];
  source_slot?: string;
  word_bank?: Record<string, string[]>;
};

export type TaskTemplate = {
  id: number;
  title: string;
  oge_task_number: number | null;
  exam_task_number: number | null;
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
  list: (opts?: { ogeNum?: number; track?: string }) => {
    const params = new URLSearchParams();
    if (opts?.ogeNum != null) params.set("oge_task_number", String(opts.ogeNum));
    if (opts?.track) params.set("track", opts.track);
    const qs = params.toString();
    return api.get<TaskTemplate[]>(`/templates${qs ? `?${qs}` : ""}`);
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

// ── EGE numeric-file generator (tasks 17/25/26/27) ────────────────────────

export type EgeFileConditionParam = {
  id: string;
  label: string;
  type: "int" | "text";
  default: string | number;
};
export type EgeFileCondition = {
  id: string;
  label: string;
  description: string;
  params: EgeFileConditionParam[];
};

export type EgeFileGenerateResult = {
  file_text: string;
  answer: number | string;
};

export const egeFilesApi = {
  conditions: () => api.get<EgeFileCondition[]>("/ege-files/conditions"),
  generate: (req: {
    n: number;
    value_min: number;
    value_max: number;
    seed?: number;
    condition_id: string;
    params: Record<string, unknown>;
  }) => api.post<EgeFileGenerateResult>("/ege-files/generate", req),
};

// ── Exam tracks (ОГЭ / ЕГЭ / классы школы) ────────────────────────────────

export type ExamTrack = {
  id: number;
  slug: string;
  title: string;
  short_title: string;
  task_count: number | null;
  sort_order: number;
  icon: string | null;
  color: string | null;
  is_exam: boolean;
};

export const examTrackApi = {
  list: () => api.get<ExamTrack[]>("/exam-tracks"),
};

// ── Kompege preset corpus (готовые варианты с kompege.ru) ─────────────────

export type KompegePreset = {
  external_id: string | null;
  label: string | null;
  difficulty: string | null;
  stem_text: string | null;
  stem_html: string | null;
  answer: string | null;
  source_url: string | null;
};

export const kompegeApi = {
  list: (taskNumber: number, limit = 200) =>
    api.get<KompegePreset[]>(`/kompege-presets?task_number=${taskNumber}&limit=${limit}`),
};

// ── Schedule ───────────────────────────────────────────────────────────────

export type ScheduleEntry = {
  id: number;
  lesson_id: number;
  lesson_title: string | null;
  class_name: string;
  weekday: number;  // 0=Monday, 6=Sunday
  lesson_number: number;  // 1-10
  room: string | null;
  active: boolean;
  created_at: string | null;
};

export type ScheduleEntryCreate = {
  lesson_id: number;
  class_name: string;
  weekday: number;
  lesson_number: number;
  room?: string | null;
};

export type ScheduleEntryUpdate = {
  lesson_id?: number | null;
  class_name?: string | null;
  weekday?: number | null;
  lesson_number?: number | null;
  room?: string | null;
  active?: boolean | null;
};

export type NextLessonResponse = {
  entry: ScheduleEntry;
  lesson: Lesson | null;
} | null;

export const scheduleApi = {
  list: (weekday?: number) => {
    const qs = weekday != null ? `?weekday=${weekday}` : "";
    return api.get<ScheduleEntry[]>(`/schedule${qs}`);
  },
  create: (payload: ScheduleEntryCreate) =>
    api.post<ScheduleEntry>("/schedule", payload),
  update: (id: number, payload: ScheduleEntryUpdate) =>
    api.put<ScheduleEntry>(`/schedule/${id}`, payload),
  delete: (id: number) =>
    api.del<void>(`/schedule/${id}`),
  nextLesson: () => api.get<NextLessonResponse>("/schedule/next-lesson"),
};

// ── Live board ───────────────────────────────────────────────────────────

export type BoardEventIn = {
  event_type: string;
  page_index: number;
  payload: Record<string, unknown>;
};

export type BoardGetResponse = {
  events: { seq: number; page: number; type: string; payload: Record<string, unknown> }[];
  last_seq: number;
  active: boolean;
  page: number;
  pages: number;
};

export type BoardPostEventsResponse = {
  last_seq: number;
};

export const boardApi = {
  get: (runId: number, since: number) =>
    api.get<BoardGetResponse>(`/lesson-runs/${runId}/board?since=${since}`),
  postEvents: (runId: number, events: BoardEventIn[]) =>
    api.post<BoardPostEventsResponse>(`/lesson-runs/${runId}/board/events`, { events }),
  setState: (runId: number, patch: { active?: boolean; page?: number; add_page?: boolean }) =>
    api.post<import("../types").LessonRun>(`/lesson-runs/${runId}/board/state`, patch),
};

// ── Materials ──────────────────────────────────────────────────────────────

export type MaterialChunk = {
  id: number;
  section_id: number;
  order_index: number;
  chunk_type: "text" | "definition" | "example" | "image" | "task_ref" | "table" | "code";
  text_content: string | null;
  image_id: number | null;
  task_id: number | null;
  caption: string | null;
  meta_json: string | null;
  layout_hint: "left" | "center" | "right";
  task: {
    id: number;
    title: string;
    oge_task_number: number | null;
    difficulty: string | null;
    answer_format: string | null;
    has_answer: boolean;
  } | null;
  /** Present when chunk_type === "table"; sourced from meta_json by the server. */
  table?: {
    headers: string[];
    rows: string[][];
    variant: "data" | "code-trace";
  };
  /** Present when chunk_type === "code". */
  code?: {
    code: string;
    lang: string;
  };
};

export type MaterialSection = {
  id: number;
  material_id: number;
  parent_id: number | null;
  number: string | null;
  title: string;
  order_index: number;
  created_at: string | null;
  chunk_count?: number;
  chunks?: MaterialChunk[];
};

export type Material = {
  id: number;
  title: string;
  grade: string | null;
  description: string | null;
  source_info: string | null;
  subject_id: number | null;
  teacher_id: number;
  is_shared: boolean;
  created_at: string | null;
  updated_at: string | null;
  sections?: MaterialSection[];
};

export const materialsApi = {
  list: (params?: { q?: string; grade?: string }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set("q", params.q);
    if (params?.grade) qs.set("grade", params.grade);
    const query = qs.toString();
    return api.get<Material[]>(`/materials${query ? `?${query}` : ""}`);
  },
  get: (id: number) => api.get<Material>(`/materials/${id}`),
  create: (payload: { title: string; grade?: string; description?: string; source_info?: string; is_shared?: boolean }) =>
    api.post<Material>("/materials", payload),
  update: (id: number, payload: { title?: string; grade?: string; description?: string; source_info?: string; is_shared?: boolean }) =>
    api.put<Material>(`/materials/${id}`, payload),
  delete: (id: number) => api.del<void>(`/materials/${id}`),

  createSection: (materialId: number, payload: { parent_id?: number; number?: string; title: string }) =>
    api.post<MaterialSection>(`/materials/${materialId}/sections`, payload),
  updateSection: (id: number, payload: { parent_id?: number; number?: string; title?: string }) =>
    api.put<MaterialSection>(`/materials/sections/${id}`, payload),
  deleteSection: (id: number) => api.del<void>(`/materials/sections/${id}`),
  reorderSections: (materialId: number, orderedIds: number[]) =>
    api.post<{ ok: boolean }>(`/materials/${materialId}/sections/reorder`, { ordered_ids: orderedIds }),

  listChunks: (sectionId: number) =>
    api.get<MaterialChunk[]>(`/materials/sections/${sectionId}/chunks`),
  createChunk: (sectionId: number, payload: {
    chunk_type: string;
    text_content?: string;
    image_id?: number;
    task_id?: number;
    caption?: string;
    after_chunk_id?: number;
  }) => api.post<MaterialChunk>(`/materials/sections/${sectionId}/chunks`, payload),
  bulkCreateChunks: (sectionId: number, chunks: { chunk_type: string; text_content?: string }[]) =>
    api.post<MaterialChunk[]>(`/materials/sections/${sectionId}/chunks/bulk`, { chunks }),
  updateChunk: (id: number, payload: {
    chunk_type?: string;
    text_content?: string;
    image_id?: number;
    task_id?: number;
    caption?: string;
  }) => api.put<MaterialChunk>(`/materials/chunks/${id}`, payload),
  deleteChunk: (id: number) => api.del<void>(`/materials/chunks/${id}`),
  reorderChunks: (sectionId: number, orderedIds: number[]) =>
    api.post<{ ok: boolean }>(`/materials/sections/${sectionId}/chunks/reorder`, { ordered_ids: orderedIds }),
};

// ── Lesson templates (gallery) ──────────────────────────────────────────────────

// Parsed textbook corpus

export type ParsedAsset = {
  id?: string;
  kind?: string;
  path: string;
  page?: number;
  sourcePage?: number;
  bbox?: Record<string, number>;
};

export type ParsedLessonBlock = {
  id: string;
  type: string;
  title?: string;
  prompt?: string;
  text?: string;
  content?: string;
  number?: string | number | null;
  interaction?: string;
  items?: unknown[];
  subitems?: unknown[];
  assets?: ParsedAsset[];
  asset?: ParsedAsset;
  needsTeacherReview?: boolean;
};

export type ParsedLessonSummary = {
  id: string;
  section?: string;
  pageRange?: number[];
  path: string;
  blockCount?: number;
  taskCount?: number;
  questionCount?: number;
  ocrStatus?: string;
};

export type ParsedBookSummary = {
  id: string;
  title: string;
  profile: string;
  path: string;
  pages: number;
  stats: Record<string, unknown>;
};

export type ParsedManifest = {
  schemaVersion: number;
  generatedBy: string;
  books: ParsedBookSummary[];
};

export type ParsedBook = ParsedBookSummary & {
  sourcePdf?: string;
  parsedPages?: number;
  lessons: ParsedLessonSummary[];
  warningRules?: string[];
};

export type ParsedLesson = {
  id: string;
  source?: Record<string, unknown>;
  lesson: {
    title?: string;
    section?: string;
    pageRange?: number[];
    boardMode?: string;
    teacherReviewRequired?: boolean;
  };
  blocks: ParsedLessonBlock[];
  assets?: ParsedAsset[];
  ocr?: { status?: string; text?: string };
  rawText?: string;
  parserWarnings?: string[];
};

export const parsedBooksApi = {
  manifest: () => api.get<ParsedManifest>("/parsed-books/manifest"),
  book: (bookId: string) => api.get<ParsedBook>(`/parsed-books/books/${encodeURIComponent(bookId)}`),
  lesson: (path: string) =>
    api.get<ParsedLesson>(`/parsed-books/lesson?path=${encodeURIComponent(path)}`),
  assetUrl: (path: string) => `/api/parsed-books/asset?path=${encodeURIComponent(path)}`,
};

export type LessonTemplate = {
  id: number;
  title: string;
  grade_band: string;
  topic: string;
  level: string;
  author_name: string;
  summary: string;
  tags: string[];
  status: string;
  is_template: boolean;
  scene_count: number;
  scene_titles: string[];
  updated_at: string | null;
};

export const lessonTemplateApi = {
  list: () => api.get<LessonTemplate[]>("/lesson-templates"),
  clone: (id: number) => api.post<Lesson>(`/lesson-templates/${id}/clone`, {}),
};
