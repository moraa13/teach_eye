import { create } from "zustand";
import { bankApi } from "../api";

type StarStore = {
  taskId: number | null;
  claimed: boolean;
  scoreEarned: number | null;
  show: (taskId: number) => void;
  claim: () => Promise<void>;
  dismiss: () => void;
};

export const useStarStore = create<StarStore>((set, get) => ({
  taskId: null,
  claimed: false,
  scoreEarned: null,

  show: (taskId) => set({ taskId, claimed: false }),

  claim: async () => {
    const { taskId, claimed } = get();
    if (!taskId || claimed) return;
    try {
      const result = await bankApi.claimStar(taskId);
      set({ claimed: true, scoreEarned: result.score_earned, taskId: null });
    } catch {
      set({ taskId: null });
    }
  },

  dismiss: () => set({ taskId: null }),
}));
