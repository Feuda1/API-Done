import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { createIikoClient, type Organization, type OrganizationOverview } from "../../lib/iiko/client";

export const organizationKeys = {
  all: ["organizations"] as const,
  list: (apiLogin?: string) => [...organizationKeys.all, apiLogin ?? "anonymous"] as const,
  overview: (apiLogin: string, organizationId: string, scope: string = "default") =>
    [...organizationKeys.list(apiLogin), "overview", scope, organizationId] as const,
};

export const useOrganizationsQuery = (apiLogin?: string) => {
  return useQuery({
    queryKey: organizationKeys.list(apiLogin),
    enabled: Boolean(apiLogin),
    queryFn: async (): Promise<Organization[]> => {
      if (!apiLogin) return [];
      const client = createIikoClient(apiLogin);
      return client.listOrganizations({ includeDisabled: false });
    },
    staleTime: 5 * 60 * 1000,
  });
};

export const useOrganizationOverviewQuery = (params: {
  apiLogin?: string;
  organization?: Organization;
  enabled?: boolean;
  scope?: string;
}) => {
  const { apiLogin, organization, enabled = true, scope = "default" } = params;

  return useQuery({
    queryKey:
      apiLogin && organization
        ? organizationKeys.overview(apiLogin, organization.id, scope)
        : organizationKeys.overview("anonymous", "unknown", scope),
    enabled: Boolean(apiLogin && organization?.id && enabled),
    queryFn: async (): Promise<OrganizationOverview> => {
      if (!apiLogin || !organization) {
        throw new Error("Нет организации для обзора");
      }

      const client = createIikoClient(apiLogin);
      return client.getOrganizationOverview(organization);
    },
  });
};

export const useOrganizationSearch = (
  organizations: Organization[] = [],
  query: string,
) => {
  const normalized = query.trim().toLowerCase();
  return useMemo(() => {
    if (!normalized) return organizations;
    return organizations.filter(
      (org) =>
        org.name?.toLowerCase().includes(normalized) ||
        org.id.toLowerCase().includes(normalized) ||
        org.code?.toLowerCase().includes(normalized),
    );
  }, [organizations, normalized]);
};
