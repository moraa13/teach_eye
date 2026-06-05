import { create } from "zustand";
import { authApi, teacherApi, type RosterStudent } from "../api";

const CACHE_TTL_MS = 5 * 60_000; // 5 minutes — roster changes rarely

type RosterStore = {
  // Data
  classes: string[];
  students: RosterStudent[];
  selectedClass: string;

  // Loading state
  classesLoading: boolean;
  studentsLoading: boolean;
  classesError: string | null;
  studentsError: string | null;

  // Cache timestamps
  classesFetchedAt: number | null;
  studentsFetchedAt: number | null;

  // Actions
  fetchClasses: (force?: boolean) => Promise<void>;
  fetchStudents: (className?: string, force?: boolean) => Promise<void>;
  setSelectedClass: (cls: string) => void;

  // Mutations
  createStudent: (name: string, className: string) => Promise<void>;
  deleteStudent: (id: number) => Promise<void>;
  setPin: (id: number) => Promise<{ name: string; pin: string }>;
  importStudents: (students: { name: string; class_name: string }[]) => Promise<{ created: number; skipped: number }>;

  // Cache control
  isClassesStale: () => boolean;
  isStudentsStale: () => boolean;
  invalidateClasses: () => void;
  invalidateStudents: () => void;
};

export const useRosterStore = create<RosterStore>((set, get) => ({
  // Initial state
  classes: [],
  students: [],
  selectedClass: "",

  classesLoading: false,
  studentsLoading: false,
  classesError: null,
  studentsError: null,

  classesFetchedAt: null,
  studentsFetchedAt: null,

  // Fetch classes list. Skips if cache is fresh.
  fetchClasses: async (force = false) => {
    const { classesLoading, classesFetchedAt } = get();
    if (classesLoading) return;
    if (!force && classesFetchedAt && Date.now() - classesFetchedAt < CACHE_TTL_MS) return;

    set({ classesLoading: true, classesError: null });
    try {
      const r = await authApi.classes();
      set({ classes: r.classes, classesFetchedAt: Date.now(), classesLoading: false });
    } catch (e: unknown) {
      set({
        classesError: e instanceof Error ? e.message : "Ошибка загрузки классов",
        classesLoading: false,
      });
    }
  },

  // Fetch students, optionally filtered by class. Skips if cache is fresh.
  fetchStudents: async (className, force = false) => {
    const { studentsLoading, studentsFetchedAt, selectedClass } = get();
    if (studentsLoading) return;
    // If same class and cache is fresh, skip.
    if (!force && studentsFetchedAt && Date.now() - studentsFetchedAt < CACHE_TTL_MS && (className ?? selectedClass) === selectedClass) {
      return;
    }

    set({ studentsLoading: true, studentsError: null });
    try {
      const students = await teacherApi.students(className || selectedClass || undefined);
      set({
        students,
        selectedClass: className ?? selectedClass,
        studentsFetchedAt: Date.now(),
        studentsLoading: false,
      });
    } catch (e: unknown) {
      set({
        studentsError: e instanceof Error ? e.message : "Ошибка загрузки учеников",
        studentsLoading: false,
      });
    }
  },

  // Set selected class and re-fetch students.
  setSelectedClass: (cls) => {
    set({ selectedClass: cls });
    get().fetchStudents(cls, true);
  },

  // Create a new student and refresh the list.
  createStudent: async (name, className) => {
    await teacherApi.createStudent(name, className);
    await get().fetchStudents(undefined, true);
  },

  // Delete a student and refresh the list.
  deleteStudent: async (id) => {
    await teacherApi.deleteStudent(id);
    await get().fetchStudents(undefined, true);
  },

  // Issue a new PIN for a student.
  setPin: async (id) => {
    const r = await teacherApi.setPin(id);
    await get().fetchStudents(undefined, true);
    return r;
  },

  // Import students from text.
  importStudents: async (students) => {
    const r = await teacherApi.importStudents(students);
    await get().fetchStudents(undefined, true);
    return r;
  },

  // Cache staleness checks
  isClassesStale: () => {
    const { classesFetchedAt } = get();
    return !classesFetchedAt || Date.now() - classesFetchedAt >= CACHE_TTL_MS;
  },

  isStudentsStale: () => {
    const { studentsFetchedAt } = get();
    return !studentsFetchedAt || Date.now() - studentsFetchedAt >= CACHE_TTL_MS;
  },

  // Manual cache invalidation
  invalidateClasses: () => set({ classesFetchedAt: null }),
  invalidateStudents: () => set({ studentsFetchedAt: null }),
}));
