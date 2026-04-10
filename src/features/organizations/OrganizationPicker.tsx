import { useMemo, useState } from "react";
import { Building2, Loader2, RefreshCw, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Card } from "../../components/ui/Card";
import { SearchInput } from "../../components/ui/SearchInput";
import { Button } from "../../components/ui/Button";
import { cn } from "../../lib/utils";
import { useOrganizationsQuery } from "./hooks";
import { useActiveApiKey } from "../api-keys/hooks";
import { useOrganizationStore } from "../../state/organization";

type PickerMode = "full" | "compact" | "panel";

type OrganizationPickerProps = {
  mode?: PickerMode;
};

export const OrganizationPicker = ({ mode = "full" }: OrganizationPickerProps) => {
  const activeKey = useActiveApiKey();
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState(mode === "compact");
  const { setOrganizationId, selectedOrganizationId } = useOrganizationStore();
  const { data, isLoading, refetch, isFetching, error } = useOrganizationsQuery(activeKey?.apiLogin);

  const organizations = useMemo(() => data ?? [], [data]);
  const filtered = useMemo(() => {
    if (!query.trim()) return organizations;
    const q = query.toLowerCase();
    return organizations.filter(
      (org) =>
        org.name?.toLowerCase().includes(q) ||
        org.id.toLowerCase().includes(q) ||
        org.code?.toLowerCase().includes(q),
    );
  }, [organizations, query]);

  const handleRefresh = async () => {
    const result = await refetch();
    if (result.error) {
      toast.error("Не удалось обновить организации");
    } else {
      toast.success("Список организаций обновлён");
    }
  };

  const selectedOrganization = organizations.find((org) => org.id === selectedOrganizationId);

  const listMarkup = (
    <>
      <SearchInput
        placeholder="Поиск по названию или ID..."
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        disabled={isLoading}
      />

      {error && (
        <p className="rounded-xl border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger">
          {String(error)}
        </p>
      )}

      <div className="grid gap-4">
        {isLoading && (
          <div className="flex items-center gap-3 text-sm text-text-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Загружаем список организаций...
          </div>
        )}

        {!isLoading && filtered.length === 0 && (
          <p className="text-sm text-text-muted">
            {query ? "По вашему запросу ничего не найдено" : "Организации не найдены"}
          </p>
        )}

        {filtered.map((organization) => {
          const isActive = selectedOrganizationId === organization.id;
          return (
            <button
              key={organization.id}
              type="button"
              className={cn(
                "flex items-center justify-between rounded-2xl border px-4 py-3 text-left transition hover:border-accent/50",
                isActive ? "border-accent/60 bg-accent/10" : "border-border bg-surface-muted",
              )}
              onClick={() => setOrganizationId(organization.id)}
            >
              <div>
                <p className="text-base font-semibold text-text">{organization.name}</p>
                <p className="mt-1 text-xs font-mono text-text-muted">{organization.id}</p>
              </div>
              <Building2 className="h-5 w-5 text-accent" />
            </button>
          );
        })}
      </div>
    </>
  );

  if (!activeKey) {
    return (
      <section className="space-y-6">
        <header className="space-y-3">
          <p className="text-sm uppercase tracking-[0.3em] text-text-muted">Организации</p>
          <h2 className="mt-2 text-2xl font-semibold">Выберите API ключ</h2>
          <p className="text-sm text-text-muted leading-relaxed">
            После выбора активного API ключа мы автоматически подтянем список доступных организаций.
          </p>
        </header>
        <Card className="text-sm text-text-muted">
          Сначала активируйте ключ доступа. Затем появится список организаций из облака iiko.
        </Card>
      </section>
    );
  }

  if (mode === "compact") {
    return (
      <Card className="space-y-4 p-5">
        <button
          type="button"
          className="flex w-full items-center justify-between rounded-2xl border border-border/60 bg-surface-muted px-4 py-3 text-left"
          onClick={() => setCollapsed((prev) => !prev)}
        >
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-text-muted">Рабочая организация</p>
            <p className="mt-2 text-base font-semibold text-text">{selectedOrganization?.name ?? "Не выбрана"}</p>
          </div>
          <ChevronDown className={cn("h-4 w-4 transition", !collapsed && "rotate-180")} />
        </button>

        {!collapsed && (
          <div className="space-y-4 pt-2">
            <div className="flex justify-end">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="inline-flex items-center gap-2"
                onClick={handleRefresh}
                disabled={isFetching}
              >
                {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Обновить
              </Button>
            </div>
            {listMarkup}
          </div>
        )}
      </Card>
    );
  }

  if (mode === "panel") {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-text-muted">Рабочая организация</p>
            <p className="mt-1 text-base font-semibold text-text">{selectedOrganization?.name ?? "Не выбрана"}</p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="inline-flex items-center gap-2"
            onClick={handleRefresh}
            disabled={isFetching}
          >
            {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Обновить
          </Button>
        </div>
        {listMarkup}
      </div>
    );
  }

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div className="space-y-3">
          <p className="text-sm uppercase tracking-[0.3em] text-text-muted">Организации</p>
          <h2 className="mt-2 text-2xl font-semibold">Рабочая организация</h2>
          <p className="text-sm text-text-muted leading-relaxed">
            Выберите организацию для дальнейшей работы с API. Все запросы будут выполняться на неё.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          className="inline-flex items-center gap-2"
          onClick={handleRefresh}
          disabled={isFetching}
        >
          {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Обновить
        </Button>
      </header>

      <Card className="space-y-5 p-6">{listMarkup}</Card>
    </section>
  );
};
