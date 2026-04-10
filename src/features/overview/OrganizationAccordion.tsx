import { useCallback, useEffect, useState, type JSX, type ReactNode } from "react";
import {
  AlertTriangle,
  BadgePercent,
  ChevronDown,
  CreditCard,
  Download,
  ListChecks,
  Loader2,
  Monitor,
  RefreshCcw,
  Tags,
  UtensilsCrossed,
} from "lucide-react";
import type {
  DiscountSummary,
  MenuSummary,
  OrderType,
  Organization,
  TerminalGroup,
  PaymentType,
  PriceCategorySummary,
} from "../../lib/iiko/client";
import { cn } from "../../lib/utils";
import { useOrganizationOverviewQuery } from "../organizations/hooks";
import { CopyButton } from "../../components/ui/CopyButton";
import { SearchInput } from "../../components/ui/SearchInput";
import { Button } from "../../components/ui/Button";

type Props = {
  organization: Organization;
  apiLogin: string;
  onRefreshRef?: (handler: () => void) => void;
};

export const OrganizationAccordion = ({ organization, apiLogin, onRefreshRef }: Props) => {
  const [open, setOpen] = useState(false);
  const [hasRequested, setHasRequested] = useState(false);
  const { data, isLoading, refetch, isFetching, error } = useOrganizationOverviewQuery({
    apiLogin,
    organization,
    enabled: hasRequested,
    scope: "overview-tab",
  });

  useEffect(() => {
    setHasRequested(false);
  }, [organization.id]);

  const overview = data ?? {
    organization,
    terminals: [] as TerminalGroup[],
    paymentTypes: [] as PaymentType[],
    menus: [] as MenuSummary[],
    priceCategories: [] as PriceCategorySummary[],
    orderTypes: [] as OrderType[],
    discounts: [] as DiscountSummary[],
  };

  const stats = [
    { label: "Терминалы", value: overview.terminals.length, icon: Monitor },
    { label: "Типы оплат", value: overview.paymentTypes.length, icon: CreditCard },
    { label: "Меню", value: overview.menus.length, icon: UtensilsCrossed },
    { label: "Цены", value: overview.priceCategories.length, icon: Tags },
    { label: "Типы заказов", value: overview.orderTypes.length, icon: ListChecks },
    { label: "Скидки", value: overview.discounts.length, icon: BadgePercent },
  ];
  const isRateLimited = error instanceof Error && error.message.includes("(429)");
  const makeFileName = (suffix: string) =>
    `${(organization.name ?? "organization").toLowerCase().replace(/\s+/g, "-")}-${suffix}.json`;

  const downloadOverview = () => {
    exportJson({ fetchedAt: new Date().toISOString(), ...overview }, makeFileName("overview"));
  };

  const handleRefresh = useCallback(() => {
    if (!hasRequested) {
      setHasRequested(true);
    }
    refetch();
  }, [hasRequested, refetch]);

  useEffect(() => {
    onRefreshRef?.(handleRefresh);
  }, [handleRefresh, onRefreshRef]);

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "flex w-full items-center justify-between rounded-2xl border border-border/80 bg-surface-muted px-4 py-3 text-left transition-colors duration-200 hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
          open && "border-accent/60 bg-surface-highlight/80",
        )}
      >
        <div className="flex flex-wrap items-center gap-3 text-sm text-text">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <span
                key={stat.label}
                className="inline-flex items-center gap-2 rounded-full border border-accent/20 bg-accent/5 px-3 py-1 text-xs text-text"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/20 text-white">
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span className="text-text-subtle">{stat.label}:</span>
                <span className="font-semibold text-text">{stat.value}</span>
              </span>
            );
          })}
        </div>
        <ChevronDown
          className={cn(
            "h-5 w-5 text-text-muted transition duration-300",
            open && "rotate-180 text-accent",
          )}
        />
      </button>
      {isRateLimited && (
        <p className="flex items-center gap-2 rounded-2xl border border-danger/60 bg-danger/10 px-3 py-2 text-xs text-danger">
          <AlertTriangle className="h-4 w-4" />
          Превышен лимит запросов для этой организации. Попробуйте позже.
        </p>
      )}

      {open && (
        <div className="space-y-4 rounded-2xl border border-accent/20 bg-surface-muted/60 p-4 transition-colors duration-200">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-1 items-center gap-2 text-sm text-text-muted">
                {isFetching || isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Загружаем данные по организации...
                  </>
                ) : (
                  <>
                    {hasRequested
                      ? "Данные загружены. При необходимости обновите вручную."
                      : "Нажмите «Обновить», чтобы загрузить данные по этой организации."}
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="inline-flex items-center gap-2 border border-accent/30 text-accent hover:bg-accent/10"
                onClick={downloadOverview}
                disabled={!hasRequested || isFetching || isLoading}
              >
                <Download className="h-4 w-4" />
                JSON
              </Button>
            </div>
          </div>

          {!hasRequested && !isFetching && !isLoading ? (
            <div className="rounded-xl border border-border/60 bg-surface px-4 py-3 text-sm text-text-muted">
              Данные еще не загружены. Нажмите «Обновить», чтобы получить сведения по этой организации.
            </div>
          ) : (
            <div className="space-y-3">
              <SearchableSection<TerminalGroup>
                title="Терминалы"
                icon={<Monitor className="h-4 w-4 text-accent" />}
                searchPlaceholder="Найдите терминал..."
                items={overview.terminals}
                downloadData={overview.terminals}
                downloadFileName={makeFileName("terminals")}
                filter={(item, query) =>
                  (item.name?.toLowerCase().includes(query) ?? false) ||
                  item.id.toLowerCase().includes(query)
                }
                renderItem={(terminal) => (
                  <ListRow
                    key={terminal.id}
                    title={terminal.name}
                    subtitle={`ID: ${terminal.id}`}
                    actions={<CopyButton value={terminal.id} accent />}
                  />
                )}
              />

              <SearchableSection<PaymentType>
                title="Типы оплат"
                icon={<CreditCard className="h-4 w-4 text-accent" />}
                searchPlaceholder="Найдите тип оплаты..."
                items={overview.paymentTypes}
                downloadData={overview.paymentTypes}
                downloadFileName={makeFileName("payments")}
                filter={(item, query) =>
                  (item.name?.toLowerCase().includes(query) ?? false) ||
                  (item.id?.toLowerCase().includes(query) ?? false) ||
                  (item.code?.toLowerCase().includes(query) ?? false)
                }
                renderItem={(payment) => (
                  <ListRow
                    key={payment.id ?? `payment-${payment.code ?? payment.name ?? "unknown"}`}
                    title={payment.name}
                    subtitle={`ID: ${payment.id ?? "нет данных"}${
                      payment.code ? ` · Код: ${payment.code}` : ""
                    }`}
                    actions={<CopyButton value={payment.id ?? payment.code ?? ""} accent />}
                  />
                )}
              />

              <MenuAndPricesSection
                menus={overview.menus}
                priceCategories={overview.priceCategories}
                fileName={makeFileName("menus")}
              />

              <SearchableSection<OrderType>
                title="Типы заказов"
                icon={<ListChecks className="h-4 w-4 text-accent" />}
                searchPlaceholder="Поиск по типу заказа..."
                items={overview.orderTypes}
                downloadData={overview.orderTypes}
                downloadFileName={makeFileName("order-types")}
                filter={(item, query) =>
                  (item.name?.toLowerCase().includes(query) ?? false) ||
                  item.id.toLowerCase().includes(query) ||
                  ((item as { orderServiceType?: string }).orderServiceType ?? item.serviceType ?? "")
                    .toLowerCase()
                    .includes(query)
                }
                renderItem={(orderType) => {
                  const serviceType =
                    (orderType as { orderServiceType?: string }).orderServiceType ?? orderType.serviceType;
                  return (
                    <ListRow
                      key={orderType.id}
                      title={orderType.name}
                      subtitle={`ID: ${orderType.id} · Тип: ${mapOrderType(serviceType)}`}
                      actions={<CopyButton value={orderType.id} accent />}
                    />
                  );
                }}
              />

              <SearchableSection<DiscountSummary>
                title="Скидки"
                icon={<BadgePercent className="h-4 w-4 text-accent" />}
                searchPlaceholder="Найдите скидку..."
                items={overview.discounts}
                downloadData={overview.discounts}
                downloadFileName={makeFileName("discounts")}
                filter={(item, query) =>
                  (item.name?.toLowerCase().includes(query) ?? false) ||
                  item.id.toLowerCase().includes(query)
                }
                renderItem={(discount) => (
                  <ListRow
                    key={discount.id}
                    title={discount.name}
                    subtitle={`ID: ${discount.id}${formatDiscountLabel(discount.percent)}`}
                    actions={<CopyButton value={discount.id} accent />}
                  />
                )}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const mapOrderType = (value?: string) => {
  const normalized = value?.toLowerCase();
  switch (normalized) {
    case "common":
      return "В зале";
    case "deliverybycourier":
      return "Доставка";
    case "deliverypickup":
      return "Самовывоз";
    default:
      return value ?? "Неизвестно";
  }
};

const formatDiscountLabel = (percent?: number) => {
  if (!Number.isFinite(percent)) return "";
  if ((percent ?? 0) < 0) {
    return ` · Надбавка ${Math.abs(percent ?? 0)}%`;
  }
  return ` · ${percent}%`;
};

type SearchableSectionProps<T> = {
  title: string;
  icon?: ReactNode;
  searchPlaceholder: string;
  items: T[];
  renderItem: (item: T) => JSX.Element;
  filter: (item: T, normalizedQuery: string) => boolean;
  downloadData?: unknown;
  downloadFileName?: string;
};

const SearchableSection = <T,>({
  title,
  icon,
  searchPlaceholder,
  items,
  renderItem,
  filter,
  downloadData,
  downloadFileName,
}: SearchableSectionProps<T>) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");

  const normalized = query.trim().toLowerCase();
  const filtered = items.filter((item) =>
    normalized ? filter(item, normalized) : true,
  );


  return (
    <div
      className={cn(
        "rounded-2xl border border-border/60 bg-surface-muted/80 transition-colors duration-200 hover:border-accent/30",
        isOpen && "border-accent/40",
      )}
    >
      <button
        type="button"
        className={cn(
          "flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-text transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
          isOpen && "text-accent",
        )}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <span className="inline-flex items-center gap-2">
          {icon ?? <span className="h-4 w-4" />}
          <span>
            {title}{" "}
            <span
              className={cn(
                "text-xs font-normal text-text-muted transition",
                isOpen && "text-accent",
              )}
            >
              ({items.length})
            </span>
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-text-muted transition",
            isOpen && "rotate-180 text-accent",
          )}
        />
      </button>

      {isOpen && (
        <div className="space-y-3 border-t border-accent/25 px-4 py-4">
          <div className="flex flex-wrap gap-2">
            <SearchInput
              className="flex-1 min-w-[160px]"
              placeholder={searchPlaceholder}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {downloadData ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="inline-flex items-center gap-2 border border-accent/30 text-accent hover:bg-accent/10"
                onClick={() =>
                  exportJson(
                    downloadData,
                    downloadFileName ?? `${title.replace(/\s+/g, "-").toLowerCase()}.json`,
                  )
                }
              >
                <Download className="h-4 w-4" />
                JSON
              </Button>
            ) : null}
          </div>

          <div className="space-y-2">
            {filtered.length === 0 ? (
              <p className="text-sm text-text-muted">Нет данных или не найдено.</p>
            ) : (
              filtered.map((item) => renderItem(item))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

type ListRowProps = {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
};

const ListRow = ({ title, subtitle, actions }: ListRowProps) => (
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/40 bg-surface px-4 py-3 transition duration-200 hover:border-accent/40">
    <div>
      <p className="text-sm font-semibold text-text">{title}</p>
      {subtitle && <p className="text-xs text-text-muted">{subtitle}</p>}
    </div>
    {actions}
  </div>
);

const MenuAndPricesSection = ({
  menus,
  priceCategories,
  fileName,
}: {
  menus: MenuSummary[];
  priceCategories: PriceCategorySummary[];
  fileName: string;
}) => {
  type MenuRow = {
    id: string;
    title: string;
    subtitle: string;
    copyValue: string;
  };

  const rows: MenuRow[] = [
    ...menus.map((menu) => ({
      id: `menu-${menu.id}`,
      title: menu.name,
      subtitle: `Номер веб-меню: ${menu.id}`,
      copyValue: menu.id,
    })),
    ...priceCategories.map((category) => ({
      id: `category-${category.id}`,
      title: category.name,
      subtitle: `ID ценовой категории: ${category.id}`,
      copyValue: category.id,
    })),
  ];

  return (
    <SearchableSection<MenuRow>
      title="Меню и цены"
      icon={<UtensilsCrossed className="h-4 w-4 text-accent" />}
      searchPlaceholder="Поиск по веб-меню или ценовой категории..."
      items={rows}
      downloadData={{ menus, priceCategories }}
      downloadFileName={fileName}
      filter={(item, query) =>
        item.title.toLowerCase().includes(query) || item.subtitle.toLowerCase().includes(query)
      }
      renderItem={(item) => (
        <ListRow
          key={item.id}
          title={item.title}
          subtitle={item.subtitle}
          actions={<CopyButton value={item.copyValue} accent />}
        />
      )}
    />
  );
};

const exportJson = (payload: unknown, filename: string) => {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};
