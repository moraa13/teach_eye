import { create } from "zustand";
import { meApi, teacherApi } from "../api";
import type { StudentStats, TeacherOverview } from "../types";

const CACHE_TTL_MS = 5 * 60_000; // 5 minutes — stats change after lessons

type StatsStore = {
  // Teacher overview (class-wide stats)
  teacherOverview: TeacherOverview | null;
  teacherOverviewLoading: boolean;
  teacherOverviewError: string | null;
  teacherOverviewFetchedAt: number | null;
  teacherOverviewClass: string | null;

  // Student stats (own stats or drill-down)
  studentStats: StudentStats | null;
  studentStatsLoading: boolean;
  studentStatsError: string | null;
  studentStatsFetchedAt: number | null;

  // Drill-down: specific student stats (teacher view)
  drillDownStats: StudentStats | null;
  drillDownStudentId: number | null;
  drillDownLoading: boolean;
  drillDownError: string | null;

  // Actions
  fetchTeacherOverview: (className?: string, force?: boolean) => Promise<void>;
  fetchStudentStats: (force?: boolean) => Promise<void>;
  fetchDrillDownStats: (studentId: number, force?: boolean) => Promise<void>;

  // Cache control
  isTeacherOverviewStale: () => boolean;
  isStudentStatsStale: () => boolean;
  invalidateTeacherOverview: () => void;
  invalidateStudentStats: () => void;
};

export const useStatsStore = create<StatsStore>((set, get) => ({
  // Initial state
  teacherOverview: null,
  teacherOverviewLoading: false,
  teacherOverviewError: null,
  teacherOverviewFetchedAt: null,
  teacherOverviewClass: null,

  studentStats: null,
  studentStatsLoading: false,
  studentStatsError: null,
  studentStatsFetchedAt: null,

  drillDownStats: null,
  drillDownStudentId: null,
  drillDownLoading: false,
  drillDownError: null,

  // Fetch teacher overview for a class. Skips if cache is fresh.
  fetchTeacherOverview: async (className, force = false) => {
    const { teacherOverviewLoading, teacherOverviewFetchedAt, teacherOverviewClass } = get();
    if (teacherOverviewLoading) return;
    // If same class and cache is fresh, skip.
    if (!force && teacherOverviewFetchedAt && Date.now() - teacherOverviewFetchedAt < CACHE_TTL_MS && className === teacherOverviewClass) {
      return;
    }

    set({ teacherOverviewLoading: true, teacherOverviewError: null });
    try {
      const overview = await teacherApi.overview(className || undefined);
      set({
        teacherOverview: overview,
        teacherOverviewClass: className ?? null,
        teacherOverviewFetchedAt: Date.now(),
        teacherOverviewLoading: false,
      });
    } catch (e: unknown) {
      set({
        teacherOverviewError: e instanceof Error ? e.message : "Ошибка загрузки статистики",
        teacherOverviewLoading: false,
      });
    }
  },

  // Fetch current student's own stats. Skips if cache is fresh.
  fetchStudentStats: async (force = false) => {
    const { studentStatsLoading, studentStatsFetchedAt } = get();
    if (studentStatsLoading) return;
    if (!force && studentStatsFetchedAt && Date.now() - studentStatsFetchedAt < CACHE_TTL_MS) return;

    set({ studentStatsLoading: true, studentStatsError: null });
    try {
      const stats = await meApi.stats();
      set({ studentStats: stats, studentStatsFetchedAt: Date.now(), studentStatsLoading: false });
    } catch (e: unknown) {
      set({
        studentStatsError: e instanceof Error ? e.message : "Ошибка загрузки статистики",
        studentStatsLoading: false,
      });
    }
  },

  // Fetch specific student's stats (teacher drill-down).
  fetchDrillDownStats: async (studentId, force = false) => {
    const { drillDownLoading, drillDownStudentId } = get();
    if (drillDownLoading) return;
    // If same student and we have data, skip (no TTL for drill-down).
    if (!force && drillDownStudentId === studentId && get().drillDownStats) return;

    set({ drillDownLoading: true, drillDownError: null });
    try {
      const stats = await teacherApi.studentStats(studentId);
      set({
        drillDownStats: stats,
        drillDownStudentId: studentId,
        drillDownLoading: false,
      });
    } catch (e: unknown) {
      set({
        drillDownError: e instanceof Error ? e.message : "Ошибка загрузки статистики ученика",
        drillDownLoading: false,
      });
    }
  },

  // Cache staleness checks
  isTeacherOverviewStale: () => {
    const { teacherOverviewFetchedAt } = get();
    return !teacherOverviewFetchedAt || Date.now() - teacherOverviewFetchedAt >= CACHE_TTL_MS;
  },

  isStudentStatsStale: () => {
    const { studentStatsFetchedAt } = get();
    return !studentStatsFetchedAt || Date.now() - studentStatsFetchedAt >= CACHE_TTL_MS;
  },

  // Manual cache invalidation
  invalidateTeacherOverview: () => set({ teacherOverviewFetchedAt: null }),
  invalidateStudentStats: () => set({ studentStatsFetchedAt: null }),
}));
