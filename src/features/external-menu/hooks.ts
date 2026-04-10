import { useMutation, useQuery } from "@tanstack/react-query";
import {
  createIikoClient,
  type ExternalMenuResponse,
  type MenuSummary,
  type NomenclatureResponse,
  type PriceCategorySummary,
} from "../../lib/iiko/client";

export const externalMenuKeys = {
  all: ["external-menu"] as const,
  menus: (apiLogin?: string) => [...externalMenuKeys.all, "menus", apiLogin ?? "anonymous"] as const,
  priceCategories: (apiLogin?: string) =>
    [...externalMenuKeys.all, "price-categories", apiLogin ?? "anonymous"] as const,
};

export const useExternalMenusQuery = (apiLogin?: string) => {
  return useQuery({
    queryKey: externalMenuKeys.menus(apiLogin),
    enabled: Boolean(apiLogin),
    queryFn: async (): Promise<MenuSummary[]> => {
      if (!apiLogin) return [];
      const client = createIikoClient(apiLogin);
      return client.listExternalMenus();
    },
    staleTime: 5 * 60 * 1000,
  });
};

export const usePriceCategoriesQuery = (apiLogin?: string) => {
  return useQuery({
    queryKey: externalMenuKeys.priceCategories(apiLogin),
    enabled: Boolean(apiLogin),
    queryFn: async (): Promise<PriceCategorySummary[]> => {
      if (!apiLogin) return [];
      const client = createIikoClient(apiLogin);
      return client.listPriceCategories();
    },
    staleTime: 5 * 60 * 1000,
  });
};

type NomenclatureMutationArgs = {
  organizationId: string;
  startRevision?: number;
};

export const useNomenclatureMutation = (apiLogin?: string) => {
  return useMutation({
    mutationFn: async (params: NomenclatureMutationArgs): Promise<NomenclatureResponse> => {
      if (!apiLogin) {
        throw new Error("Нет активного API ключа");
      }
      const client = createIikoClient(apiLogin);
      return client.getNomenclature(params);
    },
  });
};

type ExternalMenuMutationArgs = {
  organizationId: string;
  externalMenuId: string;
  priceCategoryId?: string;
  version?: number;
};

export const useExternalMenuMutation = (apiLogin?: string) => {
  return useMutation({
    mutationFn: async (params: ExternalMenuMutationArgs): Promise<ExternalMenuResponse> => {
      if (!apiLogin) {
        throw new Error("Нет активного API ключа");
      }
      const client = createIikoClient(apiLogin);
      return client.getExternalMenuById(params);
    },
  });
};
