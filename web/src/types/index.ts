// ── Bank ─────────────────────────────────────────────────────────────────────

export type BankTask = {
  id: number;
  title: string;
  oge_task_number: number | null;
  difficulty: "easy" | "medium" | "hard" | null;
  answer_format: string | null;
  verify_kind: string | null;
  bank_status: string | null;
  topics: { slug: string; title: string; is_primary: boolean }[];
};

export type BankTopic = {
  id: number;
  slug: string;
  title: string;
  parent_id: number | null;
  oge_task_number: number | null;
};

export type WidgetSpec = {
  widget_type: string;
  title: string;
  config: {
    task_id: number;
    prompt: string;
    answer_format: string;
    oge_task_number: number | null;
    reward_tenths: number;
    server_graded: true;
  };
};

// ── Lesson / Runtime ─────────────────────────────────────────────────────────

export type Widget = {
  id: number;
  widget_type: string;
  title: string;
  order_index?: number;
  layout?: Record<string, unknown>;
  config: Record<string, unknown>;
};

export type Scene = {
  id: number;
  title: string;
  order_index?: number;
  scene_type?: string;
  layout?: Record<string, unknown>;
  notes_text: string;
  widgets: Widget[];
};

export type Lesson = {
  id: number;
  title: string;
  topic: string;
  grade_band?: string;
  level?: string;
  author_name?: string;
  summary?: string;
  tags?: string[];
  status?: string;
  is_template?: boolean;
  scenes: Scene[];
};

export type Participant = {
  session_id: number;
  student_name: string;
  class_name: string;
  current_scene_index: number;
  stars_tenths: number;
  progress: Record<string, Record<string, unknown>>;
};

export type LessonRun = {
  id: number;
  class_name: string;
  access_code: string;
  current_scene_index: number;
  status: string;
  participants: Participant[];
};

// ── Student session (local) ───────────────────────────────────────────────────

export type StudentSession = {
  runId: number;
  sessionId: number;
  studentName: string;
};

// ── Auth ───────────────────────────────────────────────────────────────────────

export type Role = "teacher" | "student";

export type AuthProfile = {
  role: Role;
  student_id: number | null;
  name: string;
  class_name: string;
};

export type AuthState = {
  token: string;
  profile: AuthProfile;
};

// ── Statistics ──────────────────────────────────────────────────────────────────

export type StudentStats = {
  student: { id: number; name: string; class_name: string };
  totals: {
    attempts: number;
    correct: number;
    accuracy: number;
    unique_tasks: number;
    stars_tenths: number;
    lessons: number;
    mastered_topics: number;
  };
  by_oge: { oge_task_number: number; attempts: number; correct: number; accuracy: number }[];
  by_topic: {
    topic_slug: string;
    title: string;
    attempts: number;
    correct: number;
    accuracy: number;
    mastered: boolean;
  }[];
  timeline: { date: string; attempts: number; correct: number }[];
};

export type TeacherStudentRow = {
  id: number;
  name: string;
  class_name: string;
  attempts: number;
  correct: number;
  accuracy: number;
  stars_tenths: number;
  lessons: number;
  last_seen: string | null;
  at_risk: boolean;
};

export type TeacherOverview = {
  class_name: string | null;
  totals: {
    students: number;
    attempts: number;
    correct: number;
    accuracy: number;
    avg_accuracy: number;
    at_risk: number;
  };
  students: TeacherStudentRow[];
  by_oge: { oge_task_number: number; attempts: number; correct: number; accuracy: number }[];
  by_topic: { topic_slug: string; title: string; attempts: number; correct: number; accuracy: number }[];
};
