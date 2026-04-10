import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createIikoClient,
  type AddStopListItemPayload,
  type ClearStopListPayload,
  type CommandResponse,
  type OrderItemPayload,
  type RemoveStopListItemPayload,
  type StopListCheckResponse,
  type StopListGroup,
} from "../../lib/iiko/client";

const normalizeTerminalKey = (ids?: string[]) => (ids && ids.length ? ids.slice().sort().join("|") : "all");

export const stopListKeys = {
  all: ["stop-lists"] as const,
  list: (
    apiLogin?: string,
    organizationId?: string,
    terminalIdsKey: string = "all",
    withSizes: boolean = true,
  ) => [...stopListKeys.all, "list", apiLogin ?? "anonymous", organizationId ?? "unknown", terminalIdsKey, withSizes] as const,
};

type StopListsQueryParams = {
  apiLogin?: string;
  organizationId?: string;
  terminalGroupIds?: string[];
  returnSize?: boolean;
  enabled?: boolean;
};

export const useStopListsQuery = (params: StopListsQueryParams) => {
  const { apiLogin, organizationId, terminalGroupIds, returnSize = true, enabled = true } = params;
  const terminalKey = normalizeTerminalKey(terminalGroupIds);

  return useQuery({
    queryKey: stopListKeys.list(apiLogin, organizationId, terminalKey, returnSize),
    enabled: Boolean(apiLogin && organizationId && enabled),
    queryFn: async (): Promise<StopListGroup[]> => {
      if (!apiLogin || !organizationId) return [];
      const client = createIikoClient(apiLogin);
      return client.getStopLists({
        organizationIds: [organizationId],
        terminalGroupIds,
        returnSize,
      });
    },
    refetchOnWindowFocus: false,
    staleTime: 15 * 1000,
  });
};

export const useCheckStopListMutation = (apiLogin?: string) => {
  return useMutation({
    mutationFn: async (payload: {
      organizationId: string;
      terminalGroupId: string;
      items: OrderItemPayload[];
    }): Promise<StopListCheckResponse> => {
      if (!apiLogin) {
        throw new Error("Нет активного API ключа");
      }
      const client = createIikoClient(apiLogin);
      return client.checkStopList(payload);
    },
  });
};

export const useAddToStopListMutation = (apiLogin?: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: AddStopListItemPayload): Promise<CommandResponse> => {
      if (!apiLogin) {
        throw new Error("Нет активного API ключа");
      }
      const client = createIikoClient(apiLogin);
      return client.addProductsToStopList(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: stopListKeys.all });
    },
  });
};

export const useRemoveFromStopListMutation = (apiLogin?: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: RemoveStopListItemPayload): Promise<CommandResponse> => {
      if (!apiLogin) {
        throw new Error("Нет активного API ключа");
      }
      const client = createIikoClient(apiLogin);
      return client.removeProductsFromStopList(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: stopListKeys.all });
    },
  });
};

export const useClearStopListMutation = (apiLogin?: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: ClearStopListPayload): Promise<CommandResponse> => {
      if (!apiLogin) {
        throw new Error("Нет активного API ключа");
      }
      const client = createIikoClient(apiLogin);
      return client.clearStopList(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: stopListKeys.all });
    },
  });
};
