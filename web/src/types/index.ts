// ── Bank ─────────────────────────────────────────────────────────────────────

export type BankTask = {
  id: number;
  title: string;
  oge_task_number: number | null;
  difficulty: "easy" | "medium" | "hard" | null;
  answer_format: string | null;
  verify_kind: string | null;
  bank_status: string | null;
  task_source: string | null;
  exam_task_number: number | null;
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
  position?: { x: number; y: number };
};

export type SceneColor = "blue" | "green" | "purple" | "orange" | "pink" | "teal" | "red" | "slate";

export type TextBlock = {
  id: string;
  text: string;
  variant: "heading" | "paragraph";
  order_index: number;
  widget_ids: number[];
  reveal?: boolean;
  reveal_delay_ms?: number;
  images?: string[];
  position?: { x: number; y: number };
};

export type ImageBlock = {
  id: string;
  url: string;
  caption?: string;
  position?: { x: number; y: number };
  size?: { w?: number; h?: number };
};

export type TableBlockData = {
  id: string;
  headers?: string[];
  rows: string[][];
  caption?: string;
  variant?: "data" | "code-trace";
  position?: { x: number; y: number };
  size?: { w?: number; h?: number };
};

export type CodeBlockData = {
  id: string;
  code: string;
  lang?: string;
  caption?: string;
  position?: { x: number; y: number };
  size?: { w?: number; h?: number };
};

export type Scene = {
  id: number;
  title: string;
  order_index?: number;
  scene_type?: string;
  layout?: Record<string, unknown>;
  notes_text: string;
  widgets: Widget[];
  color?: SceneColor;
  text_blocks?: TextBlock[];
  /** Standalone images placed on the scene that aren't attached to a text block. */
  image_blocks?: ImageBlock[];
  /** Structured tables (data or code-trace variants). */
  table_blocks?: TableBlockData[];
  /** Source code listings with optional language hint. */
  code_blocks?: CodeBlockData[];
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
  highest_unlocked_scene_index: number;
  stars_tenths: number;
  homework_bonus_tenths?: number;
  progress: Record<string, Record<string, unknown>>;
  is_guest: boolean;
  claimed_by_student_id: number | null;
};

export type LessonRun = {
  id: number;
  lesson_id: number;
  lesson_title: string;
  class_name: string;
  access_code: string;
  current_scene_index: number;
  highest_unlocked_scene_index: number;
  scene_count: number;
  status: string;
  live_comment?: string | null;
  teacher_state?: {
    spotlight_session_id?: number | null;
    visible_block_index?: number;
    board_active?: boolean;
    board_page?: number;
    board_pages?: number;
  };
  /** Live quiz state, present only while a quiz is active or just ended. */
  quiz?: {
    mode?: string;
    status?: string;                    // "active" | "ended"
    questions?: number[];               // task_id list
    current_index?: number;
    order?: number[];                   // session_id rotation
    current_turn?: number;
    current_session_id?: number | null;
    scores?: Record<string, number>;    // session_id → points
  } | null;
  started_at?: string | null;
  ended_at?: string | null;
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
  teacher_id: number | null;
  name: string;
  class_name: string;
  is_admin?: boolean;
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
    total_score: number;
  };
  by_oge: { oge_task_number: number; attempts: number; correct: number; accuracy: number; score_earned: number }[];
  by_topic: {
    topic_slug: string;
    title: string;
    attempts: number;
    correct: number;
    accuracy: number;
    score_earned: number;
    mastered: boolean;
  }[];
  timeline: { date: string; attempts: number; correct: number; score: number }[];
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
  total_score: number;
  last_seen: string | null;
  at_risk: boolean;
};

// ── Score configs ─────────────────────────────────────────────────────────────

export type ScoreInterval = { min_score: number; grade: string };

export type ScoreConfig = {
  id: number;
  teacher_id: number | null;
  lesson_run_id: number | null;
  name: string | null;
  base_points_per_task: number;
  intervals: ScoreInterval[];
  created_at: string;
};

// ── Lesson-run stats (per-session breakdown) ──────────────────────────────────

export type SessionTaskStats = {
  task_id: number;
  oge_task_number: number | null;
  attempt_number: number;
  is_correct: boolean;
  score_earned: number;
  star_claimed: boolean;
};

export type SessionStudentRow = {
  id: number;
  name: string;
  class_name: string;
  tasks: SessionTaskStats[];
  total_score: number;
  correct_count: number;
  grade?: string | null;
};

export type LessonRunStats = {
  lesson_run_id: number;
  students: SessionStudentRow[];
  by_task: {
    task_id: number;
    oge_task_number: number | null;
    total_students: number;
    correct_count: number;
    avg_score: number;
  }[];
  config: ScoreConfig | null;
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

// ── Schedule ─────────────────────────────────────────────────────────────────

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
