import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

type OrganizationState = {
  selectedOrganizationId?: string;
  setOrganizationId: (id?: string) => void;
};

export const useOrganizationStore = create<OrganizationState>()(
  persist(
    (set) => ({
      selectedOrganizationId: undefined,
      setOrganizationId: (id) => set({ selectedOrganizationId: id }),
    }),
    {
      name: "iiko-claude.organization",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
