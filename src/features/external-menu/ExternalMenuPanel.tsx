import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import {
  ChevronRight,
  Globe,
  Image as ImageIcon,
  X,
  Loader2,
  Server,
  ListFilter,
  BadgeRussianRuble,
  Utensils,
  Barcode,
  FolderTree,
  Fingerprint,
  ListOrdered,
  Database,
} from "lucide-react";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { SearchInput } from "../../components/ui/SearchInput";
import { CopyButton } from "../../components/ui/CopyButton";
import { Select } from "../../components/ui/Select";
import { downloadJson } from "../../lib/download";
import { useActiveApiKey } from "../api-keys/hooks";
import { useOrganizationStore } from "../../state/organization";
import { useOrganizationsQuery } from "../organizations/hooks";
import {
  useExternalMenuMutation,
  useExternalMenusQuery,
  useNomenclatureMutation,
  usePriceCategoriesQuery,
} from "./hooks";
import {
  MENU_FILTERS,
  collectAllExpanded,
  countProducts,
  filterMenuTree,
  flattenMenuTree,
  normalizeExternalMenu,
  normalizeNomenclature,
  type FlattenedMenuNode,
  type MenuClassification,
  type MenuTreeNode,
} from "./menu-utils";
import { cn } from "../../lib/utils";
import { showErrorToast } from "../../lib/toastStyles";
import type { MenuSummary, PriceCategorySummary } from "../../lib/iiko/client";

const MAX_PREFETCH_IMAGES = 40;

const currencySymbols: Record<string, string> = {
  RUB: "₽",
  RUR: "₽",
  USD: "$",
  EUR: "€",
  KZT: "₸",
  UAH: "₴",
  BYN: "Br",
  GBP: "£",
  CNY: "¥",
};

const resolveCurrencySymbol = (code?: string | null) => {
  if (!code) return "₽";
  return currencySymbols[code.toUpperCase()] ?? code.toUpperCase();
};

const formatPrice = (value?: number | null, currency?: string) => {
  if (value === null || value === undefined) return "—";
  const formatted = new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
  return `${formatted}\u00A0${currency ?? "₽"}`;
};

const sourceLabels: Record<"v1" | "v2", string> = {
  v1: "iikoOffice v1",
  v2: "iikoWeb v2",
};

const extractPriceCategoryFromCompositeId = (value?: string | null) => {
  if (!value || !value.includes("#")) return "";
  const [, ...rest] = value.split("#");
  const candidate = rest.join("#").trim();
  return candidate;
};

const resolveMenuPriceCategory = (
  menu: MenuSummary | undefined,
  categories: PriceCategorySummary[],
) => {
  if (!menu) return "";
  const knownIds = new Set(categories.map((category) => category.id));
  if (menu.priceCategoryId) {
    if (knownIds.has(menu.priceCategoryId)) {
      return menu.priceCategoryId;
    }
    return menu.priceCategoryId;
  }
  const composite = extractPriceCategoryFromCompositeId(menu.id);
  if (composite) {
    if (knownIds.has(composite)) {
      return composite;
    }
    return composite;
  }
  if (categories.length === 1) {
    return categories[0].id;
  }
  return "";
};

const isFilterMatch = (node: MenuTreeNode, filters: Set<MenuClassification>) => {
  if (!filters.size) return true;
  if (filters.has("modifier") && (node.kind === "modifier" || node.classification === "modifier")) {
    return true;
  }
  if (node.kind !== "product") return false;
  return filters.has(node.classification as MenuClassification);
};

const matchesQuery = (node: MenuTreeNode, query: string) => {
  if (!query) return true;
  const target = query.toLowerCase();
  const fields = [
    node.name,
    node.article ?? "",
    node.entityId ?? "",
    node.groupName ?? "",
    ...(node.groupPath ?? []),
  ];
  return fields.some((field) => field?.toLowerCase().includes(target));
};

export const ExternalMenuPanel = () => {
  const activeKey = useActiveApiKey();
  const { selectedOrganizationId } = useOrganizationStore();
  const { data: organizations = [] } = useOrganizationsQuery(activeKey?.apiLogin);
  const organization = organizations.find((org) => org.id === selectedOrganizationId);
  const currencySymbol = resolveCurrencySymbol(organization?.currencyIsoName);

  const nomenclatureMutation = useNomenclatureMutation(activeKey?.apiLogin);
  const externalMenuMutation = useExternalMenuMutation(activeKey?.apiLogin);
  const { data: externalMenus = [], isLoading: isMenusLoading } = useExternalMenusQuery(activeKey?.apiLogin);
  const { data: priceCategories = [] } = usePriceCategoriesQuery(activeKey?.apiLogin);

  const [menuTree, setMenuTree] = useState<MenuTreeNode[]>([]);
  const [datasetSource, setDatasetSource] = useState<"v1" | "v2" | null>(null);
  const [datasetLabel, setDatasetLabel] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [searchValue, setSearchValue] = useState("");
  const [filterIds, setFilterIds] = useState<Set<MenuClassification>>(new Set());
  const [selectedExternalMenuId, setSelectedExternalMenuId] = useState("");
  const [selectedPriceCategoryId, setSelectedPriceCategoryId] = useState("");
  const [autoAppliedMenuId, setAutoAppliedMenuId] = useState<string | null>(null);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const isFetching = nomenclatureMutation.isPending || externalMenuMutation.isPending;

  const selectedExternalMenu = useMemo(
    () => externalMenus.find((menu) => menu.id === selectedExternalMenuId),
    [externalMenus, selectedExternalMenuId],
  );

  useEffect(() => {
    if (!selectedExternalMenuId && externalMenus.length) {
      setSelectedExternalMenuId(externalMenus[0].id);
      setAutoAppliedMenuId(null);
      return;
    }
    if (!selectedExternalMenuId) {
      setAutoAppliedMenuId(null);
      setSelectedPriceCategoryId("");
      return;
    }
    if (autoAppliedMenuId === selectedExternalMenuId && selectedPriceCategoryId) {
      return;
    }
    const autoId = resolveMenuPriceCategory(selectedExternalMenu, priceCategories);
    if (autoId !== selectedPriceCategoryId) {
      setSelectedPriceCategoryId(autoId);
    }
    setAutoAppliedMenuId(selectedExternalMenuId);
  }, [
    autoAppliedMenuId,
    externalMenus,
    priceCategories,
    selectedExternalMenu,
    selectedExternalMenuId,
    selectedPriceCategoryId,
  ]);

  const handleTreeUpdate = (nodes: MenuTreeNode[], source: "v1" | "v2", label: string | null) => {
    setMenuTree(nodes);
    setDatasetSource(source);
    setDatasetLabel(label);
    setExpandedIds(new Set());
    setSearchValue("");
    setFilterIds(new Set());
  };

  const createScrollRestorer = (anchor?: HTMLElement | null) => {
    if (!anchor) return undefined;
    const container = tableContainerRef.current;
    const initialRect = anchor.getBoundingClientRect();
    return () => {
      const nextRect = anchor.getBoundingClientRect();
      const delta = nextRect.top - initialRect.top;
      if (Math.abs(delta) < 1) return;
      const canScrollContainer =
        container && container.scrollHeight > container.clientHeight && container.clientHeight > 0;
      if (canScrollContainer) {
        container.scrollTop += delta;
      } else {
        window.scrollBy({ top: delta, left: 0, behavior: "auto" });
      }
    };
  };

  const handleFilterClick = (id: (typeof MENU_FILTERS)[number]["id"]) => {
    if (id === "all") {
      setFilterIds(new Set());
      return;
    }
    setFilterIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleExpandAll = () => {
    const expanded = collectAllExpanded(filteredTree);
    setExpandedIds(expanded);
  };

  const handleCollapseAll = () => {
    setExpandedIds(new Set());
  };

  const handleLoadV1 = () => {
    if (!selectedOrganizationId) {
      showErrorToast("Сначала выберите организацию");
      return;
    }
    nomenclatureMutation.mutate(
      { organizationId: selectedOrganizationId, startRevision: 0 },
      {
        onSuccess: (response) => {
          const tree = normalizeNomenclature(response);
          handleTreeUpdate(tree, "v1", organization?.name ?? null);
        },
        onError: (error) => {
          showErrorToast("Не удалось получить меню v1", error instanceof Error ? error.message : undefined);
        },
      },
    );
  };

  const handleLoadV2 = () => {
    if (!selectedOrganizationId) {
      showErrorToast("Сначала выберите организацию");
      return;
    }
    if (!selectedExternalMenuId) {
      showErrorToast("Выберите внешнее меню для выгрузки");
      return;
    }
    externalMenuMutation.mutate(
      {
        organizationId: selectedOrganizationId,
        externalMenuId: selectedExternalMenuId,
        priceCategoryId: selectedPriceCategoryId || undefined,
        version: 2,
      },
      {
        onSuccess: (menu) => {
          const tree = normalizeExternalMenu(menu);
          handleTreeUpdate(tree, "v2", menu.name ?? selectedExternalMenu?.name ?? null);
        },
        onError: (error) => {
          showErrorToast("Не удалось получить меню v2", error instanceof Error ? error.message : undefined);
        },
      },
    );
  };

  const searchQuery = searchValue.trim().toLowerCase();

  const filteredTree = useMemo(() => {
    if (!menuTree.length) return [];
    return filterMenuTree(menuTree, (node) => isFilterMatch(node, filterIds) && matchesQuery(node, searchQuery));
  }, [menuTree, filterIds, searchQuery]);

  const searchActive = Boolean(searchQuery);
  const effectiveExpanded = useMemo(
    () => (searchActive ? collectAllExpanded(filteredTree) : expandedIds),
    [searchActive, filteredTree, expandedIds],
  );

  const rows: FlattenedMenuNode[] = useMemo(
    () => flattenMenuTree(filteredTree, effectiveExpanded),
    [filteredTree, effectiveExpanded],
  );

  const imageUrls = useMemo(() => {
    const urls = new Set<string>();
    const walk = (nodes: MenuTreeNode[]) => {
      nodes.forEach((node) => {
        if (node.image) {
          urls.add(node.image);
        }
        if (node.children?.length) {
          walk(node.children);
        }
      });
    };
    walk(menuTree);
    return Array.from(urls).slice(0, MAX_PREFETCH_IMAGES);
  }, [menuTree]);

  useEffect(() => {
    if (!imageUrls.length) return undefined;
    let cancelled = false;
    let current: HTMLImageElement | null = null;
    const queue = [...imageUrls];

    const schedule = (fn: () => void) => {
      if (typeof window !== "undefined") {
        const win = window as Window & { requestIdleCallback?: (cb: IdleRequestCallback) => number };
        if (typeof win.requestIdleCallback === "function") {
          win.requestIdleCallback(() => fn());
          return;
        }
      }
      setTimeout(fn, 0);
    };

    const loadNext = () => {
      if (cancelled || !queue.length) return;
      const url = queue.shift();
      if (!url) return;
      current = new Image();
      current.decoding = "async";
      current.loading = "eager";
      const finalize = () => schedule(loadNext);
      current.onload = finalize;
      current.onerror = finalize;
      current.src = url;
    };

    schedule(loadNext);

    return () => {
      cancelled = true;
      current = null;
    };
  }, [imageUrls]);

  const totalProducts = countProducts(menuTree);
  const visibleProducts = countProducts(filteredTree);

  if (!activeKey) {
    return (
      <Card className="text-sm text-text-muted">
        Добавьте и активируйте API ключ слева, чтобы работать с внешним меню.
      </Card>
    );
  }

  if (!selectedOrganizationId) {
    return (
      <Card className="text-sm text-text-muted">
        Выберите организацию в левой колонке. После этого появится возможность выгружать меню.
      </Card>
    );
  }

  const handleToggleNode = (nodeId: string, anchor?: HTMLElement | null) => {
    const restore = createScrollRestorer(anchor);
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
    if (restore) {
      requestAnimationFrame(() => restore());
    }
  };

  const renderImageCell = (row: FlattenedMenuNode) => {
    const handleToggle = (event: ReactMouseEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();
      handleToggleNode(row.treeId, event.currentTarget);
    };

    if (row.kind === "group") {
      const clickable = row.hasChildren;
      return (
        <div
          className={cn(
            "flex min-h-10 min-w-[160px] items-center gap-2 rounded-xl border border-border/60 bg-surface-highlight px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-text",
            clickable && "cursor-pointer transition hover:border-accent/60",
          )}
          onClick={clickable ? handleToggle : undefined}
        >
          <div
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-full border border-border/70 text-text-muted transition",
              row.isExpanded ? "border-accent/60 bg-accent/10 text-accent" : "bg-surface-muted",
            )}
          >
            {row.hasChildren ? (
              <ChevronRight
                className={cn(
                  "h-4 w-4 transition-transform",
                  row.isExpanded && "rotate-90",
                )}
              />
            ) : (
              <ImageIcon className="h-4 w-4" />
            )}
          </div>
          <span className="line-clamp-2 flex-1 text-center leading-tight">{row.name}</span>
        </div>
      );
    }

    const placeholder = (
      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border/60 bg-surface-muted text-text-muted">
        <ImageIcon className="h-4 w-4" />
      </div>
    );

    if (row.image) {
      return (
        <button
          type="button"
          className="group block rounded-xl border border-transparent p-0 transition hover:border-accent/50"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setPreviewImage(row.image ?? null);
          }}
        >
          <img
            src={row.image}
            alt={row.name}
            className="h-10 w-10 rounded-xl border border-border/60 object-cover"
            loading="lazy"
          />
        </button>
      );
    }

    return placeholder;
  };

  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Внешнее меню</p>
        <h2 className="text-2xl font-semibold text-text">{organization?.name ?? "Организация"}</h2>
        <p className="text-sm text-text-muted">
          Выгружайте номенклатуру по API v1 (iikoOffice) или внешние меню по API v2 (iikoWeb). После загрузки данные можно
          фильтровать, искать и копировать идентификаторы.
        </p>
      </header>

      <Card className="space-y-6 p-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent/10 text-accent">
                <Server className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-text">iikoOffice (v1)</p>
                <p className="text-xs text-text-muted">Номенклатура RMS через /api/1/nomenclature</p>
              </div>
            </div>
            <p className="text-sm text-text-muted">
              Вгружает иерархию групп, позиций, модификаторов и размеров из RMS.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent/10 text-accent">
                <Globe className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-text">iikoWeb (v2)</p>
                <p className="text-xs text-text-muted">Внешние меню через /api/2/menu/by_id</p>
              </div>
            </div>

            <Select
              label="Внешнее меню"
              placeholder={isMenusLoading ? "Загрузка..." : "Не выбрано"}
              options={externalMenus.map((menu) => ({
                label: menu.name,
                value: menu.id,
              }))}
              value={selectedExternalMenuId}
              disabled={isMenusLoading || isFetching}
              onChange={(val) => setSelectedExternalMenuId(val)}
            />
          </div>
        </div>

          <div className="grid gap-3 md:grid-cols-2">
            <Button
              type="button"
              variant="primary"
              className="inline-flex items-center justify-center gap-2"
              onClick={handleLoadV1}
            disabled={isFetching}
          >
            {nomenclatureMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Загрузка...
              </>
            ) : (
              <>
                <ListFilter className="h-4 w-4" />
                Выгрузить iikoOffice (v1)
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="primary"
            className="inline-flex items-center justify-center gap-2 bg-accent text-white hover:bg-accent/90"
            onClick={handleLoadV2}
            disabled={!selectedExternalMenuId || isFetching}
          >
            {externalMenuMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Загрузка...
              </>
            ) : (
              <>
                <Globe className="h-4 w-4" />
                Выгрузить iikoWeb (v2)
              </>
            )}
          </Button>
        </div>
      </Card>

      {menuTree.length === 0 ? (
        <Card className="p-6 text-sm text-text-muted">
          Здесь появится структура меню после выгрузки. Выберите источник выше и нажмите кнопку «Выгрузить».
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-4 border-b border-border/60 px-6 py-4 text-xs text-text-muted">
            <span className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-surface-muted px-3 py-1 text-text">
              Источник:{" "}
              <span className="font-semibold text-accent">
                {datasetSource ? sourceLabels[datasetSource] : "—"}
              </span>
            </span>
            {datasetLabel && (
              <span className="inline-flex items-center gap-2 rounded-full border border-border/70 px-3 py-1">
                Меню: <span className="font-semibold text-text">{datasetLabel}</span>
              </span>
            )}
            <span>Позиции: {visibleProducts} из {totalProducts}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto inline-flex items-center gap-2 border border-border/60 px-3 py-1 text-xs font-semibold text-text"
              onClick={() => {
                const payload = {
                  exportedAt: new Date().toISOString(),
                  source: datasetSource,
                  menuName: datasetLabel,
                  organization,
                  filters: {
                    search: searchValue,
                    types: Array.from(filterIds),
                  },
                  tree: menuTree,
                };
                const slug =
                  organization?.name
                    ?.trim()
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/gi, "-")
                    .replace(/(^-|-$)/g, "") ?? "organization";
                downloadJson(payload, `external-menu-${slug}.json`);
              }}
            >
              JSON
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-4 px-6 py-4">
            <div className="w-full flex-1 min-w-[220px]">
              <SearchInput
                placeholder="Поиск по названию, ID или артикулу"
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
              />
            </div>
          <div className="flex flex-1 flex-wrap items-center gap-2 text-xs font-semibold text-text-muted">
            {MENU_FILTERS.map((filter) => {
              const isAll = filter.id === "all";
              const isActive = isAll ? filterIds.size === 0 : filterIds.has(filter.id as MenuClassification);
              return (
                <button
                    key={filter.id}
                    type="button"
                    className={cn(
                      "rounded-full border border-border/80 px-3 py-1 transition",
                      isActive ? "bg-accent text-white shadow-glow" : "bg-surface-muted text-text-muted hover:text-text",
                    )}
                    onClick={() => handleFilterClick(filter.id)}
                  >
                    {filter.label}
                  </button>
                );
              })}
            <div className="ml-auto flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="border border-border/60 px-3 py-1 text-xs font-semibold text-text"
                onClick={handleCollapseAll}
              >
                Свернуть всё
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="border border-border/60 px-3 py-1 text-xs font-semibold text-text"
                onClick={handleExpandAll}
              >
                Раскрыть всё
              </Button>
            </div>
          </div>
        </div>

          <div className="overflow-auto" ref={tableContainerRef}>
            <table className="min-w-full border-t border-border/60 text-sm">
              <thead className="bg-surface-muted/60 text-left text-xs uppercase tracking-[0.2em] text-text-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <ImageIcon className="h-3.5 w-3.5" />
                      Изображения
                    </span>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <Utensils className="h-3.5 w-3.5" />
                      Название
                    </span>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <Barcode className="h-3.5 w-3.5" />
                      Артикул
                    </span>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <FolderTree className="h-3.5 w-3.5" />
                      Группа
                    </span>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <Fingerprint className="h-3.5 w-3.5" />
                      ID
                    </span>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <BadgeRussianRuble className="h-3.5 w-3.5" />
                      Цена
                    </span>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <ListOrdered className="h-3.5 w-3.5" />
                      Модификаторы
                    </span>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <Database className="h-3.5 w-3.5" />
                      Источник
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-sm text-text-muted">
                      По выбранным критериям ничего не найдено.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr
                      key={row.treeId}
                      className={cn(
                        "align-top transition-colors",
                        row.kind === "group" && row.isExpanded && "bg-accent/5",
                      )}
                    >
                      <td className="px-4 py-3 align-middle">{renderImageCell(row)}</td>
                      <td
                        className={cn(
                          "px-4 py-3",
                          row.hasChildren && (row.kind === "group" || row.kind === "product") && "cursor-pointer",
                        )}
                        onClick={
                          row.hasChildren && (row.kind === "group" || row.kind === "product")
                            ? (event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                handleToggleNode(row.treeId, event.currentTarget as HTMLElement);
                              }
                            : undefined
                        }
                      >
                        {row.kind === "group" ? (
                          <div className="text-xs uppercase tracking-[0.25em] text-text-muted">Группа меню</div>
                        ) : (
                          <div
                            className="flex items-start gap-2"
                            style={{ paddingLeft: `${Math.max(row.depth - 1, 0) * 18}px` }}
                          >
                            {row.hasChildren ? (
                              <div
                                className={cn(
                                  "mt-1 flex h-7 w-7 items-center justify-center rounded-full border border-border/70 text-text-muted transition",
                                  row.isExpanded ? "border-accent/60 bg-accent/10 text-accent" : "bg-surface-muted",
                                )}
                              >
                                <ChevronRight
                                  className={cn(
                                    "h-4 w-4 transition-transform",
                                    row.isExpanded && "rotate-90",
                                  )}
                                />
                              </div>
                            ) : (
                              <span className="mt-1 h-4 w-4" />
                            )}
                            <div>
                              <p className="font-semibold text-text">{row.name}</p>
                              <p className="text-xs capitalize text-text-muted">
                                {row.kind === "product"
                                  ? row.classification === "unknown"
                                    ? "Позиция"
                                    : row.classification === "product"
                                      ? "Товар"
                                      : row.classification === "dish"
                                        ? "Блюдо"
                                        : row.classification === "semiFinished"
                                          ? "Заготовка"
                                          : row.classification === "service"
                                            ? "Сервис"
                                            : "Позиция"
                                  : row.kind === "modifier"
                                    ? "Модификатор"
                                    : "Размер"}
                              </p>
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-text-muted">{row.article ?? "—"}</td>
                      <td className="px-4 py-3 text-text-muted">
                        {row.kind === "group" ? (
                          row.nestedProducts !== null && row.nestedProducts !== undefined ? (
                            <span className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface-muted px-2 py-1 text-xs text-text">
                              {row.nestedProducts} позиций
                            </span>
                          ) : (
                            <span>—</span>
                          )
                        ) : (
                          row.groupPath?.join(" / ") ?? "—"
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {row.entityId ? (
                          <div className="flex flex-col gap-2">
                            <span className="font-mono text-xs text-text-muted break-all">{row.entityId}</span>
                            <CopyButton value={row.entityId} hideLabel />
                          </div>
                        ) : (
                          <span className="text-text-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">{formatPrice(row.price, currencySymbol)}</td>
                      <td className="px-4 py-3 text-center">
                        {row.kind === "group" && row.nestedModifiers !== null && row.nestedModifiers !== undefined
                          ? row.nestedModifiers
                          : row.kind === "product" && row.modifiersCount !== null && row.modifiersCount !== undefined
                          ? row.modifiersCount
                          : row.kind === "modifier"
                            ? "—"
                            : row.kind === "size"
                              ? "—"
                              : row.modifiersCount ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-text-muted">{sourceLabels[row.source]}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {previewImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/95 backdrop-blur-sm"
            onClick={() => setPreviewImage(null)}
          />
          <div className="relative z-10 max-h-full max-w-5xl p-6" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="absolute right-6 top-6 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/80 text-white transition hover:bg-black"
              onClick={() => setPreviewImage(null)}
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={previewImage}
              alt="Предпросмотр"
              className="max-h-[85vh] rounded-3xl border border-border/80 shadow-2xl"
            />
          </div>
        </div>
      )}
    </section>
  );
};

