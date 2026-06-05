import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AuthState, StudentSession } from "../types";

type SessionStore = {
  // Auth — who is logged in (teacher or a specific roster student) and their bearer token.
  auth: AuthState | null;
  setAuth: (a: AuthState) => void;
  clearAuth: () => void;

  student: StudentSession | null;
  setStudent: (s: StudentSession) => void;
  clearStudent: () => void;

  teacherRunId: number | null;
  setTeacherRunId: (id: number | null) => void;
};

export const useSessionStore = create<SessionStore>()(
  persist(
    (set) => ({
      auth: null,
      setAuth: (a) => set({ auth: a }),
      // Full logout — drop the token and any live-lesson/run state tied to the identity.
      clearAuth: () => set({ auth: null, student: null, teacherRunId: null }),

      student: null,
      setStudent: (s) => set({ student: s }),
      clearStudent: () => set({ student: null }),

      teacherRunId: null,
      setTeacherRunId: (id) => set({ teacherRunId: id }),
    }),
    { name: "teacheye-session" },
  ),
);
