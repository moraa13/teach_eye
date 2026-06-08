import { create } from "zustand";
import { lessonApi } from "../api";
import type { Lesson } from "../types";

const CACHE_TTL_MS = 60_000;

type LessonFilters = {
  q: string;
  grade_band: string;
  author: string;
};

type LessonsStore = {
  lessons: Lesson[];
  activeLesson: Lesson | null;

  lessonsLoading: boolean;
  activeLessonLoading: boolean;
  lessonsError: string | null;
  activeLessonError: string | null;

  lessonsFetchedAt: number | null;
  activeLessonFetchedAt: number | null;

  lessonFilters: LessonFilters;
  authors: string[];

  fetchLessons: (force?: boolean) => Promise<void>;
  fetchLesson: (id: number, force?: boolean) => Promise<void>;
  setActiveLesson: (lesson: Lesson | null) => void;

  createLesson: (payload: unknown) => Promise<Lesson>;
  updateLesson: (id: number, payload: unknown) => Promise<void>;

  setLessonFilter: (key: keyof LessonFilters, value: string) => void;
  deleteLesson: (id: number) => Promise<void>;
  assignAuthor: (id: number, author_name: string) => Promise<void>;
  fetchAuthors: () => Promise<void>;

  isLessonsStale: () => boolean;
  invalidateLessons: () => void;
};

export const useLessonsStore = create<LessonsStore>((set, get) => ({
  lessons: [],
  activeLesson: null,

  lessonsLoading: false,
  activeLessonLoading: false,
  lessonsError: null,
  activeLessonError: null,

  lessonsFetchedAt: null,
  activeLessonFetchedAt: null,

  lessonFilters: { q: "", grade_band: "", author: "" },
  authors: [],

  fetchLessons: async (force = false) => {
    const { lessonsLoading, lessonsFetchedAt, lessonFilters } = get();
    if (lessonsLoading) return;
    if (!force && lessonsFetchedAt && Date.now() - lessonsFetchedAt < CACHE_TTL_MS) return;

    set({ lessonsLoading: true, lessonsError: null });
    try {
      const params: Record<string, string> = {};
      if (lessonFilters.q) params.q = lessonFilters.q;
      if (lessonFilters.grade_band) params.grade_band = lessonFilters.grade_band;
      if (lessonFilters.author) params.author = lessonFilters.author;

      const lessons = Object.keys(params).length > 0
        ? await lessonApi.listFiltered(params)
        : await lessonApi.list();
      set({ lessons, lessonsFetchedAt: Date.now(), lessonsLoading: false });
    } catch (e: unknown) {
      set({
        lessonsError: e instanceof Error ? e.message : "Ошибка загрузки уроков",
        lessonsLoading: false,
      });
    }
  },

  fetchLesson: async (id, force = false) => {
    const { activeLessonLoading, activeLesson, activeLessonFetchedAt } = get();
    if (activeLessonLoading) return;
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

  setActiveLesson: (lesson) => set({ activeLesson: lesson }),

  createLesson: async (payload) => {
    const lesson = await lessonApi.create(payload);
    set((state) => ({ lessons: [...state.lessons, lesson] }));
    return lesson;
  },

  updateLesson: async (id, payload) => {
    const lesson = await lessonApi.update(id, payload);
    set((state) => ({
      lessons: state.lessons.map((l) => (l.id === id ? lesson : l)),
      activeLesson: state.activeLesson?.id === id ? lesson : state.activeLesson,
    }));
  },

  setLessonFilter: (key, value) => {
    set((state) => ({
      lessonFilters: { ...state.lessonFilters, [key]: value },
    }));
    get().fetchLessons(true);
  },

  deleteLesson: async (id) => {
    try {
      await lessonApi.deleteLesson(id);
      set((state) => ({
        lessons: state.lessons.filter((l) => l.id !== id),
      }));
      get().fetchLessons(true);
    } catch (e) {
      console.error("Failed to delete lesson:", e);
      throw e;
    }
  },

  assignAuthor: async (id, author_name) => {
    await lessonApi.assignAuthor(id, author_name);
    set((state) => ({
      lessons: state.lessons.map((l) =>
        l.id === id ? { ...l, author_name } : l
      ),
    }));
  },

  fetchAuthors: async () => {
    try {
      const authors = await lessonApi.listAuthors();
      set({ authors });
    } catch {
      // silent
    }
  },

  isLessonsStale: () => {
    const { lessonsFetchedAt } = get();
    return !lessonsFetchedAt || Date.now() - lessonsFetchedAt >= CACHE_TTL_MS;
  },

  invalidateLessons: () => set({ lessonsFetchedAt: null }),
}));
