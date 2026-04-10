import { useIsFetching } from "@tanstack/react-query";
import { useRef } from "react";
import { Loader2, Fingerprint, RefreshCw } from "lucide-react";
import { Card } from "../../components/ui/Card";
import { CopyButton } from "../../components/ui/CopyButton";
import { Button } from "../../components/ui/Button";
import { useActiveApiKey } from "../api-keys/hooks";
import { useOrganizationsQuery } from "../organizations/hooks";
import { OrganizationAccordion } from "./OrganizationAccordion";

export const OverviewPanel = () => {
  const activeKey = useActiveApiKey();
  const apiLogin = activeKey?.apiLogin;
  const { data, isLoading, isFetching, refetch, error } = useOrganizationsQuery(apiLogin);
  const organizations = data ?? [];
  const overviewFetching = useIsFetching({
    predicate: (query) =>
      Array.isArray(query.queryKey) && query.queryKey[0] === "organizations" && query.queryKey.includes("overview"),
  });
  const isBusy = isLoading || isFetching || overviewFetching > 0;
  const refreshHandlers = useRef(new Map<string, () => void>());

  const handleRefresh = () => {
    if (!activeKey) return;
    refetch();
  };

  const handleOrgRefresh = (orgId: string) => {
    const handler = refreshHandlers.current.get(orgId);
    if (handler) {
      handler();
    }
  };

  if (!activeKey) {
    return (
      <section>
        <Card className="text-sm text-text-muted">
          Активируйте API ключ, чтобы увидеть организации.
        </Card>
      </section>
    );
  }

  return (
    <section className="space-y-8">
      {error ? (
        <div className="rounded-2xl border border-danger/60 bg-danger/10 px-4 py-3 text-sm text-danger">
          <p className="font-semibold">Не удалось подключиться по текущему API ключу.</p>
          <p className="text-xs text-danger/80">
            {error instanceof Error ? error.message : String(error)}
          </p>
        </div>
      ) : null}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Обзор</p>
            <h2 className="text-2xl font-semibold text-text">Организации</h2>
            <p className="text-sm text-text-muted">
              Подтяните список доступных организаций и их параметры для выбранного API ключа.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="inline-flex items-center gap-2"
              onClick={handleRefresh}
              disabled={!activeKey || isBusy}
            >
              {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Обновить
            </Button>
            <span className="rounded-full border border-accent/40 bg-accent/10 px-5 py-2 text-xs font-semibold uppercase tracking-[0.35em] text-accent">
              {activeKey.name}
            </span>
          </div>
        </div>
      </header>

      {isLoading && (
        <Card className="flex items-center gap-3 text-text-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Подготавливаем список организаций...
        </Card>
      )}

      {!isLoading && organizations.length === 0 && (
        <Card className="text-sm text-text-muted">Организации не найдены.</Card>
      )}

      <div className="space-y-6">
        {organizations.map((organization) => (
          <Card
            key={organization.id}
            className="space-y-6 border-accent/10 bg-gradient-to-br from-surface to-surface-highlight p-6 transition-colors duration-200 hover:border-accent/40"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xl font-semibold text-text">{organization.name}</p>
                <p className="flex items-center gap-2 text-xs font-mono text-text-muted">
                  <Fingerprint className="h-3.5 w-3.5" />
                  {organization.id}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="inline-flex items-center gap-2"
                  onClick={() => handleOrgRefresh(organization.id)}
                >
                  <RefreshCw className="h-4 w-4" />
                  Обновить
                </Button>
                <CopyButton value={organization.id} accent />
              </div>
            </div>

            <OrganizationAccordion
              organization={organization}
              apiLogin={activeKey.apiLogin}
              onRefreshRef={(fn) => refreshHandlers.current.set(organization.id, fn)}
            />
          </Card>
        ))}
      </div>
    </section>
  );
};
