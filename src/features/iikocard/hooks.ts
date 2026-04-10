import { useQuery } from "@tanstack/react-query";
import { createIikoClient, type LoyaltyProgram } from "../../lib/iiko/client";

export const iikoCardKeys = {
  all: ["iikoCard"] as const,
  programs: (apiLogin?: string, organizationId?: string) =>
    [...iikoCardKeys.all, "programs", apiLogin ?? "anonymous", organizationId ?? "unknown"] as const,
};

export const useLoyaltyProgramsQuery = (apiLogin?: string, organizationId?: string) => {
  return useQuery({
    queryKey: iikoCardKeys.programs(apiLogin, organizationId),
    enabled: Boolean(apiLogin && organizationId),
    queryFn: async (): Promise<LoyaltyProgram[]> => {
      if (!apiLogin || !organizationId) return [];
      const client = createIikoClient(apiLogin);
      return client.listLoyaltyPrograms(organizationId);
    },
    staleTime: 5 * 60 * 1000,
  });
};
