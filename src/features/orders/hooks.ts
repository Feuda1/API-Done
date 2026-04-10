import { useMutation, useQuery } from "@tanstack/react-query";
import {
  createIikoClient,
  type CreateDeliveryOrderRequest,
  type CreateDeliveryOrderResponse,
  type DeliveryOrder,
  type DeliveryStatusForUpdate,
  type RestaurantSection,
} from "../../lib/iiko/client";
import { formatDateToApi } from "../../lib/iiko/delivery-utils";

export const orderKeys = {
  all: ["orders"] as const,
  restaurantSections: (apiLogin?: string, terminalGroupId?: string) =>
    [...orderKeys.all, "sections", apiLogin ?? "anonymous", terminalGroupId ?? "unknown"] as const,
  activeDeliveries: (apiLogin?: string, organizationId?: string) =>
    [...orderKeys.all, "active", apiLogin ?? "anonymous", organizationId ?? "unknown"] as const,
};

export const useRestaurantSectionsQuery = (params: {
  apiLogin?: string;
  terminalGroupId?: string;
}) => {
  const { apiLogin, terminalGroupId } = params;

  return useQuery({
    queryKey: orderKeys.restaurantSections(apiLogin, terminalGroupId),
    enabled: Boolean(apiLogin && terminalGroupId),
    staleTime: 60 * 1000,
    queryFn: async (): Promise<RestaurantSection[]> => {
      if (!apiLogin || !terminalGroupId) {
        return [];
      }
      const client = createIikoClient(apiLogin);
      return client.listRestaurantSections({
        terminalGroupIds: [terminalGroupId],
      });
    },
  });
};

export const useCreateOrderMutation = (apiLogin?: string) => {
  return useMutation({
    mutationFn: async (payload: CreateDeliveryOrderRequest): Promise<CreateDeliveryOrderResponse> => {
      if (!apiLogin) {
        throw new Error("Нет активного API ключа");
      }
      const client = createIikoClient(apiLogin);
      return client.createDeliveryOrder(payload);
    },
  });
};

export const useActiveDeliveriesQuery = (params: {
  apiLogin?: string;
  organizationId?: string;
  enabled?: boolean;
}) => {
  const { apiLogin, organizationId, enabled = true } = params;

  return useQuery({
    queryKey: orderKeys.activeDeliveries(apiLogin, organizationId),
    enabled: Boolean(apiLogin && organizationId && enabled),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: false,
    queryFn: async (): Promise<DeliveryOrder[]> => {
      if (!apiLogin || !organizationId) {
        return [];
      }
      const client = createIikoClient(apiLogin);
      const now = new Date();
      const fromDate = new Date(now.getTime() - 12 * 60 * 60 * 1000);
      const toDate = new Date(now.getTime() + 12 * 60 * 60 * 1000);
      return client.listDeliveriesByDateRange({
        organizationId,
        from: formatDateToApi(fromDate),
        to: formatDateToApi(toDate),
        statuses: [
          "WaitCooking",
          "ReadyForCooking",
          "CookingStarted",
          "CookingCompleted",
          "Waiting",
          "OnWay",
          "Delivered",
        ],
      });
    },
  });
};

export const useUpdateDeliveryStatusMutation = (apiLogin?: string) => {
  return useMutation({
    mutationFn: async (payload: {
      organizationId: string;
      orderId: string;
      deliveryStatus: DeliveryStatusForUpdate;
      deliveryDate?: string;
    }) => {
      if (!apiLogin) {
        throw new Error("Нет активного API ключа");
      }
      const client = createIikoClient(apiLogin);
      return client.updateDeliveryStatus(payload);
    },
  });
};

export const useCancelDeliveryMutation = (apiLogin?: string) => {
  return useMutation({
    mutationFn: async (payload: {
      organizationId: string;
      orderId: string;
      cancelComment?: string;
    }) => {
      if (!apiLogin) {
        throw new Error("Нет активного API ключа");
      }
      const client = createIikoClient(apiLogin);
      return client.cancelDeliveryOrder(payload);
    },
  });
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type CommandMonitorResult = "success" | "pending" | "skipped";

export const monitorCommandStatus = async (params: {
  apiLogin?: string;
  organizationId: string;
  correlationId?: string;
  timeoutMs?: number;
  intervalMs?: number;
}): Promise<CommandMonitorResult> => {
  const { apiLogin, organizationId, correlationId, timeoutMs = 20000, intervalMs = 1500 } = params;
  if (!apiLogin || !correlationId) return "skipped";
  const client = createIikoClient(apiLogin);
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const status = await client.getCommandStatus({ organizationId, correlationId });
    console.log("[CommandStatus]", correlationId, status.state, status);
    if (status.state === "Success") {
      return "success";
    }
    if (status.state === "Error") {
      const reason =
        status.errorReason ?? (status as { exception?: unknown }).exception ?? "Команда завершилась с ошибкой";
      throw new Error(String(reason));
    }
    await sleep(intervalMs);
  }
  return "pending";
};
