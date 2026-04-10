import { useQuery } from "@tanstack/react-query";
import {
  createIikoClient,
  type DeliveryOrder,
  type PaymentType,
  type DeliveryStatus,
  type TerminalGroup,
} from "../../lib/iiko/client";

export const summaryKeys = {
  all: ["summary"] as const,
  analytics: (
    apiLogin?: string,
    organizationId?: string,
    rangeKey?: string,
    statusesKey?: string,
    version?: number,
  ) =>
    [
      ...summaryKeys.all,
      "analytics",
      apiLogin ?? "anonymous",
      organizationId ?? "unknown",
      rangeKey ?? "none",
      statusesKey ?? "all-statuses",
      version ?? 0,
    ] as const,
  paymentTypes: (apiLogin?: string, organizationId?: string) =>
    [...summaryKeys.all, "payment-types", apiLogin ?? "anonymous", organizationId ?? "unknown"] as const,
  terminalGroups: (apiLogin?: string, organizationId?: string) =>
    [...summaryKeys.all, "terminal-groups", apiLogin ?? "anonymous", organizationId ?? "unknown"] as const,
};

type DeliveryAnalyticsParams = {
  apiLogin?: string;
  organizationId?: string;
  from?: string;
  to?: string;
  version?: number;
  statuses?: DeliveryStatus[];
};

export const useDeliveryAnalyticsQuery = (params: DeliveryAnalyticsParams) => {
  const { apiLogin, organizationId, from, to, version, statuses } = params;
  const rangeKey = `${from ?? "none"}-${to ?? "open"}`;
  const statusesKey = statuses?.length ? statuses.join("|") : "all";

  return useQuery({
    queryKey: summaryKeys.analytics(apiLogin, organizationId, rangeKey, statusesKey, version),
    enabled: Boolean(apiLogin && organizationId && from),
    queryFn: async (): Promise<DeliveryOrder[]> => {
      if (!apiLogin || !organizationId || !from) {
        return [];
      }
      const client = createIikoClient(apiLogin);
      return client.listDeliveriesByDateRange({
        organizationId,
        from,
        to,
        statuses,
      });
    },
    refetchOnWindowFocus: false,
    staleTime: 0,
  });
};

export const usePaymentTypesQuery = (apiLogin?: string, organizationId?: string) => {
  return useQuery({
    queryKey: summaryKeys.paymentTypes(apiLogin, organizationId),
    enabled: Boolean(apiLogin && organizationId),
    queryFn: async (): Promise<PaymentType[]> => {
      if (!apiLogin || !organizationId) return [];
      const client = createIikoClient(apiLogin);
      return client.listPaymentTypes(organizationId);
    },
    staleTime: 5 * 60 * 1000,
  });
};

export const useTerminalGroupsQuery = (apiLogin?: string, organizationId?: string) => {
  return useQuery({
    queryKey: summaryKeys.terminalGroups(apiLogin, organizationId),
    enabled: Boolean(apiLogin && organizationId),
    queryFn: async (): Promise<TerminalGroup[]> => {
      if (!apiLogin || !organizationId) return [];
      const client = createIikoClient(apiLogin);
      return client.listTerminalGroups(organizationId);
    },
    staleTime: 5 * 60 * 1000,
  });
};
