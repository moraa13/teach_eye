import { create } from "zustand";
import { bankApi, templateApi } from "../api";
import type { BankTask, BankTopic } from "../types";
import type { TaskTemplate } from "../api";

const CACHE_TTL_MS = 60_000;

type BankFilters = {
  oge_task_number: number | null;
  exam_task_number: number | null;
  task_source: string | null;
  difficulty: string | null;
  q: string;
};

type BankStore = {
  tasks: BankTask[];
  topics: BankTopic[];
  templates: TaskTemplate[];
  filters: BankFilters;

  tasksLoading: boolean;
  topicsLoading: boolean;
  templatesLoading: boolean;
  tasksError: string | null;
  topicsError: string | null;
  templatesError: string | null;

  tasksFetchedAt: number | null;
  topicsFetchedAt: number | null;
  templatesFetchedAt: number | null;

  fetchTasks: (force?: boolean) => Promise<void>;
  fetchTopics: (force?: boolean) => Promise<void>;
  fetchTemplates: (force?: boolean) => Promise<void>;
  setFilters: (f: Partial<BankFilters>) => void;
  deleteTask: (id: number) => Promise<void>;

  isTasksStale: () => boolean;
  isTopicsStale: () => boolean;
  isTemplatesStale: () => boolean;
  invalidateTasks: () => void;
  invalidateTopics: () => void;
  invalidateTemplates: () => void;
};

export const useBankStore = create<BankStore>((set, get) => ({
  tasks: [],
  topics: [],
  templates: [],
  filters: { oge_task_number: null, exam_task_number: null, task_source: null, difficulty: null, q: "" },

  tasksLoading: false,
  topicsLoading: false,
  templatesLoading: false,
  tasksError: null,
  topicsError: null,
  templatesError: null,

  tasksFetchedAt: null,
  topicsFetchedAt: null,
  templatesFetchedAt: null,

  fetchTasks: async (force = false) => {
    const { tasksLoading, tasksFetchedAt, filters } = get();
    if (tasksLoading) return;
    if (!force && tasksFetchedAt && Date.now() - tasksFetchedAt < CACHE_TTL_MS) return;

    set({ tasksLoading: true, tasksError: null });
    try {
      const tasks = await bankApi.tasks({
        oge_task_number: filters.oge_task_number ?? undefined,
        exam_task_number: filters.exam_task_number ?? undefined,
        task_source: filters.task_source ?? undefined,
        difficulty: filters.difficulty ?? undefined,
        q: filters.q || undefined,
      });
      set({ tasks, tasksFetchedAt: Date.now(), tasksLoading: false });
    } catch (e: unknown) {
      set({
        tasksError: e instanceof Error ? e.message : "Ошибка загрузки задач",
        tasksLoading: false,
      });
    }
  },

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

  setFilters: (f) => {
    const { filters } = get();
    const newFilters = { ...filters, ...f };
    set({ filters: newFilters });
    get().fetchTasks(true);
  },

  deleteTask: async (id) => {
    await bankApi.deleteTask(id);
    set((state) => ({
      tasks: state.tasks.filter((t) => t.id !== id),
    }));
  },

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

  invalidateTasks: () => set({ tasksFetchedAt: null }),
  invalidateTopics: () => set({ topicsFetchedAt: null }),
  invalidateTemplates: () => set({ templatesFetchedAt: null }),
}));
