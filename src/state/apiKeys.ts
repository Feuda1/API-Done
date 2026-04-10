import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

type ApiKeySelectionStore = {
  activeKeyId?: string;
  selectKey: (id: string | undefined) => void;
};

export const useApiKeySelectionStore = create<ApiKeySelectionStore>()(
  persist(
    (set) => ({
      activeKeyId: undefined,
      selectKey: (id) => set({ activeKeyId: id }),
    }),
    {
      name: "iiko-claude.active-key",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
