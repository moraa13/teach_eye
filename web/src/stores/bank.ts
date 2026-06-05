import { create } from "zustand";
import { bankApi, templateApi } from "../api";
import type { BankTask, BankTopic } from "../types";
import type { TaskTemplate } from "../api";

// Cache TTL: 60 seconds. After this, the next fetch will hit the network again.
const CACHE_TTL_MS = 60_000;

type BankFilters = {
  oge_task_number: number | null;
  difficulty: string | null;
};

type BankStore = {
  // Data
  tasks: BankTask[];
  topics: BankTopic[];
  templates: TaskTemplate[];
  filters: BankFilters;

  // Loading state
  tasksLoading: boolean;
  topicsLoading: boolean;
  templatesLoading: boolean;
  tasksError: string | null;
  topicsError: string | null;
  templatesError: string | null;

  // Cache timestamps
  tasksFetchedAt: number | null;
  topicsFetchedAt: number | null;
  templatesFetchedAt: number | null;

  // Actions
  fetchTasks: (force?: boolean) => Promise<void>;
  fetchTopics: (force?: boolean) => Promise<void>;
  fetchTemplates: (force?: boolean) => Promise<void>;
  setFilters: (f: Partial<BankFilters>) => void;

  // Cache control
  isTasksStale: () => boolean;
  isTopicsStale: () => boolean;
  isTemplatesStale: () => boolean;
  invalidateTasks: () => void;
  invalidateTopics: () => void;
  invalidateTemplates: () => void;
};

export const useBankStore = create<BankStore>((set, get) => ({
  // Initial state
  tasks: [],
  topics: [],
  templates: [],
  filters: { oge_task_number: null, difficulty: null },

  tasksLoading: false,
  topicsLoading: false,
  templatesLoading: false,
  tasksError: null,
  topicsError: null,
  templatesError: null,

  tasksFetchedAt: null,
  topicsFetchedAt: null,
  templatesFetchedAt: null,

  // Fetch tasks with current filters. Skips if cache is fresh (unless force=true).
  fetchTasks: async (force = false) => {
    const { tasksLoading, tasksFetchedAt, filters } = get();
    if (tasksLoading) return;
    if (!force && tasksFetchedAt && Date.now() - tasksFetchedAt < CACHE_TTL_MS) return;

    set({ tasksLoading: true, tasksError: null });
    try {
      const tasks = await bankApi.tasks({
        oge_task_number: filters.oge_task_number ?? undefined,
        difficulty: filters.difficulty ?? undefined,
      });
      set({ tasks, tasksFetchedAt: Date.now(), tasksLoading: false });
    } catch (e: unknown) {
      set({
        tasksError: e instanceof Error ? e.message : "Ошибка загрузки задач",
        tasksLoading: false,
      });
    }
  },

  // Fetch topics. Skips if cache is fresh.
  fetchTopics: async (force = false) => {
    const { topicsLoading, topicsFetchedAt } = get();
    if (topicsLoading) return;
    if (!force && topicsFetchedAt && Date.now() - topicsFetchedAt < CACHE_TTL_MS) return;

    set({ topicsLoading: true, topicsError: null });
    try {
      const topics = await bankApi.topics();
      set({ topics, topicsFetchedAt: Date.now(), topicsLoading: false });
    } catch (e: unknown) {
      set({
        topicsError: e instanceof Error ? e.message : "Ошибка загрузки тем",
        topicsLoading: false,
      });
    }
  },

  // Fetch templates. Skips if cache is fresh.
  fetchTemplates: async (force = false) => {
    const { templatesLoading, templatesFetchedAt } = get();
    if (templatesLoading) return;
    if (!force && templatesFetchedAt && Date.now() - templatesFetchedAt < CACHE_TTL_MS) return;

    set({ templatesLoading: true, templatesError: null });
    try {
      const templates = await templateApi.list();
      set({ templates, templatesFetchedAt: Date.now(), templatesLoading: false });
    } catch (e: unknown) {
      set({
        templatesError: e instanceof Error ? e.message : "Ошибка загрузки шаблонов",
        templatesLoading: false,
      });
    }
  },

  // Update filters and re-fetch tasks with new filters.
  setFilters: (f) => {
    const { filters } = get();
    const newFilters = { ...filters, ...f };
    set({ filters: newFilters });
    // Re-fetch tasks with new filters (bypass cache since filters changed).
    get().fetchTasks(true);
  },

  // Cache staleness checks
  isTasksStale: () => {
    const { tasksFetchedAt } = get();
    return !tasksFetchedAt || Date.now() - tasksFetchedAt >= CACHE_TTL_MS;
  },

  isTopicsStale: () => {
    const { topicsFetchedAt } = get();
    return !topicsFetchedAt || Date.now() - topicsFetchedAt >= CACHE_TTL_MS;
  },

  isTemplatesStale: () => {
    const { templatesFetchedAt } = get();
    return !templatesFetchedAt || Date.now() - templatesFetchedAt >= CACHE_TTL_MS;
  },

  // Manual cache invalidation
  invalidateTasks: () => set({ tasksFetchedAt: null }),
  invalidateTopics: () => set({ topicsFetchedAt: null }),
  invalidateTemplates: () => set({ templatesFetchedAt: null }),
}));
