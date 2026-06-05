import { create } from "zustand";
import { lessonApi } from "../api";
import type { Lesson } from "../types";

const CACHE_TTL_MS = 60_000;

type LessonsStore = {
  // Data
  lessons: Lesson[];
  activeLesson: Lesson | null;

  // Loading state
  lessonsLoading: boolean;
  activeLessonLoading: boolean;
  lessonsError: string | null;
  activeLessonError: string | null;

  // Cache timestamps
  lessonsFetchedAt: number | null;
  activeLessonFetchedAt: number | null;

  // Actions
  fetchLessons: (force?: boolean) => Promise<void>;
  fetchLesson: (id: number, force?: boolean) => Promise<void>;
  setActiveLesson: (lesson: Lesson | null) => void;

  // Mutations
  createLesson: (payload: unknown) => Promise<Lesson>;
  updateLesson: (id: number, payload: unknown) => Promise<void>;

  // Cache control
  isLessonsStale: () => boolean;
  invalidateLessons: () => void;
};

export const useLessonsStore = create<LessonsStore>((set, get) => ({
  // Initial state
  lessons: [],
  activeLesson: null,

  lessonsLoading: false,
  activeLessonLoading: false,
  lessonsError: null,
  activeLessonError: null,

  lessonsFetchedAt: null,
  activeLessonFetchedAt: null,

  // Fetch all lessons. Skips if cache is fresh.
  fetchLessons: async (force = false) => {
    const { lessonsLoading, lessonsFetchedAt } = get();
    if (lessonsLoading) return;
    if (!force && lessonsFetchedAt && Date.now() - lessonsFetchedAt < CACHE_TTL_MS) return;

    set({ lessonsLoading: true, lessonsError: null });
    try {
      const lessons = await lessonApi.list();
      set({ lessons, lessonsFetchedAt: Date.now(), lessonsLoading: false });
    } catch (e: unknown) {
      set({
        lessonsError: e instanceof Error ? e.message : "Ошибка загрузки уроков",
        lessonsLoading: false,
      });
    }
  },

  // Fetch a single lesson by ID. Updates activeLesson.
  fetchLesson: async (id, force = false) => {
    const { activeLessonLoading, activeLesson, activeLessonFetchedAt } = get();
    if (activeLessonLoading) return;
    // If already have this lesson and cache is fresh, skip.
    if (!force && activeLesson?.id === id && activeLessonFetchedAt && Date.now() - activeLessonFetchedAt < CACHE_TTL_MS) {
      return;
    }

    set({ activeLessonLoading: true, activeLessonError: null });
    try {
      const lesson = await lessonApi.get(id);
      set({ activeLesson: lesson, activeLessonFetchedAt: Date.now(), activeLessonLoading: false });
    } catch (e: unknown) {
      set({
        activeLessonError: e instanceof Error ? e.message : "Ошибка загрузки урока",
        activeLessonLoading: false,
      });
    }
  },

  // Set active lesson directly (e.g., from cache or after mutation).
  setActiveLesson: (lesson) => set({ activeLesson: lesson }),

  // Create a new lesson and add it to the list.
  createLesson: async (payload) => {
    const lesson = await lessonApi.create(payload);
    set((state) => ({ lessons: [...state.lessons, lesson] }));
    return lesson;
  },

  // Update an existing lesson in the list and activeLesson if it matches.
  updateLesson: async (id, payload) => {
    const lesson = await lessonApi.update(id, payload);
    set((state) => ({
      lessons: state.lessons.map((l) => (l.id === id ? lesson : l)),
      activeLesson: state.activeLesson?.id === id ? lesson : state.activeLesson,
    }));
  },

  // Cache staleness check
  isLessonsStale: () => {
    const { lessonsFetchedAt } = get();
    return !lessonsFetchedAt || Date.now() - lessonsFetchedAt >= CACHE_TTL_MS;
  },

  // Manual cache invalidation
  invalidateLessons: () => set({ lessonsFetchedAt: null }),
}));
