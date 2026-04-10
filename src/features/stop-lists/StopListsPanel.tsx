import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  Shield,
  ShieldOff,
  Sparkles,
  Store,
  Target,
  Wand2,
  XCircle,
} from "lucide-react";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { SearchInput } from "../../components/ui/SearchInput";
import { Select } from "../../components/ui/Select";
import { useActiveApiKey } from "../api-keys/hooks";
import { useOrganizationStore } from "../../state/organization";
import { useOrganizationsQuery } from "../organizations/hooks";
import { useTerminalGroupsQuery } from "../summary/hooks";
import { cn } from "../../lib/utils";
import { type NomenclatureProduct, type NomenclatureResponse, type StopListItem } from "../../lib/iiko/client";
import {
  useAddToStopListMutation,
  useCheckStopListMutation,
  useClearStopListMutation,
  useRemoveFromStopListMutation,
  useStopListsQuery,
} from "./hooks";
import { useNomenclatureMutation } from "../external-menu/hooks";
import { monitorCommandStatus } from "../orders/hooks";
import { showErrorToast, showInfoToast, showSuccessToast } from "../../lib/toastStyles";
import { downloadJson } from "../../lib/download";
import { formatIikoDateTime } from "../../lib/iiko/delivery-utils";

type CheckRow = {
  productId: string;
  sizeId?: string;
  amount: number;
  price: number;
};

const createDefaultCheckRow = (): CheckRow => ({
  productId: "",
  sizeId: "",
  amount: 1,
  price: 0,
});

const shortId = (value?: string) => {
  if (!value) return "—";
  if (value.length <= 12) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
};

const resolveTerminalLabel = (terminalId?: string, terminals: Array<{ id: string; name: string }> = []) => {
  if (!terminalId) return "Терминальная группа не указана";
  const found = terminals.find((terminal) => terminal.id === terminalId);
  return found ? `${found.name} (${terminalId})` : terminalId;
};

export const StopListsPanel = () => {
  const activeKey = useActiveApiKey();
  const { selectedOrganizationId } = useOrganizationStore();
  const { data: organizations = [], isLoading: orgLoading } = useOrganizationsQuery(activeKey?.apiLogin);
  const organization = useMemo(
    () => organizations.find((org) => org.id === selectedOrganizationId),
    [organizations, selectedOrganizationId],
  );

  const {
    data: terminals = [],
    isLoading: terminalsLoading,
    isFetching: terminalsFetching,
  } = useTerminalGroupsQuery(activeKey?.apiLogin, organization?.id);

  const [selectedTerminalGroupId, setSelectedTerminalGroupId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [nomenclature, setNomenclature] = useState<NomenclatureResponse | null>(null);
  const nomenclatureCacheRef = useState<Map<string, NomenclatureResponse>>(() => new Map())[0];
  const nomenclatureMutation = useNomenclatureMutation(activeKey?.apiLogin);

  useEffect(() => {
    setSelectedTerminalGroupId("");
    setSearchQuery("");
    setNomenclature(null);
    setAddForm((prev) => ({ ...prev, productId: "", sizeId: "" }));
    setRemoveForm((prev) => ({ ...prev, productId: "", sizeId: "" }));
    setCheckTerminalGroupId("");
    setCheckItems([createDefaultCheckRow()]);
  }, [organization?.id]);

  const stopListsQuery = useStopListsQuery({
    apiLogin: activeKey?.apiLogin,
    organizationId: organization?.id,
    terminalGroupIds: selectedTerminalGroupId ? [selectedTerminalGroupId] : undefined,
    returnSize: true,
    enabled: Boolean(organization?.id),
  });

  const stopListGroups = stopListsQuery.data ?? [];
  const flattenedStopListItems = useMemo(() => {
    return stopListGroups.flatMap((group) =>
      (group.items ?? []).map((item) => ({
        ...item,
        terminalGroupId: group.terminalGroupId,
        organizationId: group.organizationId,
      })),
    );
  }, [stopListGroups]);

  const productMap = useMemo(() => {
    const map = new Map<string, NomenclatureProduct>();
    (nomenclature?.products ?? []).forEach((product) => {
      if (product.id) {
        map.set(product.id, product);
      }
    });
    return map;
  }, [nomenclature]);

  const sizeMap = useMemo(() => {
    const map = new Map<string, string>();
    (nomenclature?.sizes ?? []).forEach((size) => {
      if (size.id && size.name) {
        map.set(size.id, size.name);
      }
    });
    return map;
  }, [nomenclature]);

  const groupNameMap = useMemo(() => {
    const map = new Map<string, string>();
    (nomenclature?.groups ?? []).forEach((group) => {
      if (group.id && group.name) {
        map.set(group.id, group.name);
      }
    });
    return map;
  }, [nomenclature]);

  const terminalNameMap = useMemo(() => {
    const map = new Map<string, string>();
    terminals.forEach((terminal) => {
      if (terminal.id && terminal.name) {
        map.set(terminal.id, terminal.name);
      }
    });
    return map;
  }, [terminals]);

  const filteredItems = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    if (!normalizedQuery) return flattenedStopListItems;
    return flattenedStopListItems.filter((item) => {
      const product = productMap.get(item.productId);
      const sizeName = item.sizeId ? sizeMap.get(item.sizeId) : undefined;
      return (
        item.productId.toLowerCase().includes(normalizedQuery) ||
        (item.sku ?? "").toLowerCase().includes(normalizedQuery) ||
        (product?.name ?? "").toLowerCase().includes(normalizedQuery) ||
        (product?.code ?? "").toLowerCase().includes(normalizedQuery) ||
        (sizeName ?? "").toLowerCase().includes(normalizedQuery)
      );
    });
  }, [flattenedStopListItems, productMap, searchQuery, sizeMap]);

  const sortedItems = useMemo(() => {
    const clone = [...filteredItems];
    clone.sort((a, b) => {
      const termA = terminalNameMap.get(a.terminalGroupId ?? "") ?? a.terminalGroupId ?? "";
      const termB = terminalNameMap.get(b.terminalGroupId ?? "") ?? b.terminalGroupId ?? "";
      if (termA !== termB) return termA.localeCompare(termB);
      const nameA = productMap.get(a.productId)?.name ?? a.productId;
      const nameB = productMap.get(b.productId)?.name ?? b.productId;
      return nameA.localeCompare(nameB);
    });
    return clone;
  }, [filteredItems, productMap, terminalNameMap]);

  const [addForm, setAddForm] = useState({
    terminalGroupId: "",
    productId: "",
    sizeId: "",
    balance: "0",
  });

  const [removeForm, setRemoveForm] = useState({
    terminalGroupId: "",
    productId: "",
    sizeId: "",
  });

  const [checkTerminalGroupId, setCheckTerminalGroupId] = useState<string>("");
  const [checkItems, setCheckItems] = useState<CheckRow[]>([createDefaultCheckRow()]);
  const [lastCheck, setLastCheck] = useState<StopListItem[] | null>(null);

  useEffect(() => {
    if (!selectedTerminalGroupId) return;
    setAddForm((prev) => ({ ...prev, terminalGroupId: selectedTerminalGroupId }));
    setRemoveForm((prev) => ({ ...prev, terminalGroupId: selectedTerminalGroupId }));
    setCheckTerminalGroupId((prev) => prev || selectedTerminalGroupId);
  }, [selectedTerminalGroupId]);

  const handleApplyProduct = (productId: string, sizeId?: string) => {
    setAddForm((prev) => ({ ...prev, productId, sizeId: sizeId ?? "" }));
    setRemoveForm((prev) => ({ ...prev, productId, sizeId: sizeId ?? "" }));
    setCheckItems((prev) => {
      if (!prev.length) return [{ ...createDefaultCheckRow(), productId, sizeId }];
      const [first, ...rest] = prev;
      return [{ ...first, productId, sizeId }, ...rest];
    });
  };

  const loadNomenclature = (options?: { silent?: boolean }) => {
    if (!organization) {
      showErrorToast("Выберите организацию в левой панели");
      return;
    }
    const cached = nomenclatureCacheRef.get(organization.id);
    if (cached) {
      setNomenclature(cached);
      return;
    }
    if (nomenclatureMutation.isPending) return;

    nomenclatureMutation.mutate(
      { organizationId: organization.id },
      {
        onSuccess: (data) => {
          nomenclatureCacheRef.set(organization.id, data);
          setNomenclature(data);
          if (!options?.silent) {
            showSuccessToast("Номенклатура загружена", "Теперь отображаем названия блюд и размеры");
          }
        },
        onError: (error) => {
          const reason = error instanceof Error ? error.message : undefined;
          const isRateLimit = typeof reason === "string" && reason.toLowerCase().includes("too many");
          showErrorToast(
            isRateLimit ? "Превышен лимит запросов" : "Не удалось загрузить номенклатуру",
            isRateLimit ? "Подождите 10-15 секунд и попробуйте снова" : reason,
          );
        },
      },
    );
  };

  const addToStopList = useAddToStopListMutation(activeKey?.apiLogin);
  const removeFromStopList = useRemoveFromStopListMutation(activeKey?.apiLogin);
  const clearStopList = useClearStopListMutation(activeKey?.apiLogin);
  const checkStopList = useCheckStopListMutation(activeKey?.apiLogin);

  const isBusy =
    stopListsQuery.isFetching ||
    stopListsQuery.isLoading ||
    addToStopList.isPending ||
    removeFromStopList.isPending ||
    clearStopList.isPending;

  const resolveTargetTerminal = (value?: string) => {
    if (value) return value;
    if (selectedTerminalGroupId) return selectedTerminalGroupId;
    return terminals[0]?.id ?? "";
  };

  const handleCommandFollowUp = async (correlationId?: string) => {
    if (!organization || !correlationId) return;
    const status = await monitorCommandStatus({
      apiLogin: activeKey?.apiLogin,
      organizationId: organization.id,
      correlationId,
      timeoutMs: 15000,
      intervalMs: 1200,
    });
    if (status === "success") {
      showSuccessToast("Команда применена", "Стоп-лист обновился на фронтах");
      await stopListsQuery.refetch();
      return;
    }
    if (status === "pending") {
      showInfoToast("Команда обрабатывается", "Проверьте стоп-лист через пару секунд");
    }
  };

  const handleAdd = async () => {
    if (!organization) {
      showErrorToast("Выберите организацию в левой панели");
      return;
    }
    const terminalGroupId = resolveTargetTerminal(addForm.terminalGroupId);
    if (!terminalGroupId) {
      showErrorToast("Укажите терминальную группу для стоп-листа");
      return;
    }
    if (!addForm.productId.trim()) {
      showErrorToast("Укажите продукт, который нужно ограничить");
      return;
    }
    const balance = Number(addForm.balance);
    if (Number.isNaN(balance)) {
      showErrorToast("Остаток должен быть числом");
      return;
    }

    try {
      const response = await addToStopList.mutateAsync({
        organizationId: organization.id,
        terminalGroupId,
        items: [
          {
            productId: addForm.productId.trim(),
            sizeId: addForm.sizeId ? addForm.sizeId.trim() : undefined,
            balance,
          },
        ],
      });
      showSuccessToast("Отправили команду на обновление стоп-листа", response.correlationId);
      await handleCommandFollowUp(response.correlationId);
    } catch (error) {
      showErrorToast("Не удалось обновить стоп-лист", error instanceof Error ? error.message : undefined);
    }
  };

  const handleRemove = async () => {
    if (!organization) {
      showErrorToast("Выберите организацию в левой панели");
      return;
    }
    const terminalGroupId = resolveTargetTerminal(removeForm.terminalGroupId);
    if (!terminalGroupId) {
      showErrorToast("Укажите терминальную группу для удаления");
      return;
    }
    if (!removeForm.productId.trim()) {
      showErrorToast("Укажите продукт, который нужно вернуть в продажу");
      return;
    }
    try {
      const response = await removeFromStopList.mutateAsync({
        organizationId: organization.id,
        terminalGroupId,
        items: [
          {
            productId: removeForm.productId.trim(),
            sizeId: removeForm.sizeId ? removeForm.sizeId.trim() : undefined,
          },
        ],
      });
      showSuccessToast("Отправили команду на удаление из стоп-листа", response.correlationId);
      await handleCommandFollowUp(response.correlationId);
    } catch (error) {
      showErrorToast("Не удалось удалить позицию", error instanceof Error ? error.message : undefined);
    }
  };

  const handleClear = async () => {
    if (!organization) {
      showErrorToast("Выберите организацию в левой панели");
      return;
    }
    const terminalGroupId = resolveTargetTerminal(removeForm.terminalGroupId || addForm.terminalGroupId);
    if (!terminalGroupId) {
      showErrorToast("Укажите терминальную группу для очистки");
      return;
    }
    try {
      const response = await clearStopList.mutateAsync({
        organizationId: organization.id,
        terminalGroupId,
      });
      showSuccessToast("Команда на очистку отправлена", response.correlationId);
      await handleCommandFollowUp(response.correlationId);
    } catch (error) {
      showErrorToast("Не удалось очистить стоп-лист", error instanceof Error ? error.message : undefined);
    }
  };

  const handleCheck = async () => {
    if (!organization) {
      showErrorToast("Выберите организацию в левой панели");
      return;
    }
    const terminalGroupId = resolveTargetTerminal(checkTerminalGroupId);
    if (!terminalGroupId) {
      showErrorToast("Укажите терминальную группу для проверки");
      return;
    }

    const itemsPayload = checkItems
      .filter((item) => item.productId.trim())
      .map((item) => ({
        type: "Product" as const,
        productId: item.productId.trim(),
        amount: item.amount || 1,
        price: Number.isNaN(item.price) ? 0 : item.price,
        productSizeId: item.sizeId?.trim() || undefined,
      }));

    if (!itemsPayload.length) {
      showErrorToast("Добавьте хотя бы одну позицию для проверки");
      return;
    }

    try {
      const response = await checkStopList.mutateAsync({
        organizationId: organization.id,
        terminalGroupId,
        items: itemsPayload,
      });
      setLastCheck(response.rejectedItems ?? []);
      if (!response.rejectedItems?.length) {
        showSuccessToast("Все позиции доступны", "Стоп-лист не блокирует заказ");
      } else {
        showInfoToast("Есть позиции в стоп-листе", "Смотрите ниже детальный список");
      }
    } catch (error) {
      showErrorToast("Не удалось проверить стоп-лист", error instanceof Error ? error.message : undefined);
    }
  };

  const productSuggestions = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    if (!normalized || !nomenclature) return [];
    return (nomenclature.products ?? [])
      .filter((product) => (product.name ?? "").toLowerCase().includes(normalized) || (product.code ?? "").includes(normalized))
      .slice(0, 15);
  }, [nomenclature, searchQuery]);

  const renderItemTitle = (item: StopListItem) => {
    const product = productMap.get(item.productId);
    const sizeName = item.sizeId ? sizeMap.get(item.sizeId) : undefined;
    const groupName = product?.groupId ? groupNameMap.get(product.groupId) : undefined;
    const parts = [product?.name ?? `Без названия (${shortId(item.productId)})`];
    if (sizeName) parts.push(`(${sizeName})`);
    return (
      <div className="space-y-1">
        <p className="text-base font-semibold text-text">{parts.join(" ")}</p>
        <p className="text-xs text-text-muted">
          ID: {item.productId}
          {item.sizeId ? ` · size: ${item.sizeId}` : ""} {product?.code ? `· код: ${product.code}` : ""}
          {item.sku ? ` · SKU: ${item.sku}` : ""}
        </p>
        {groupName && <p className="text-xs text-text-subtle">Группа: {groupName}</p>}
      </div>
    );
  };

  const handleDownload = () => {
    if (!stopListGroups.length) {
      showInfoToast("Нет данных для выгрузки");
      return;
    }
    downloadJson(stopListGroups, `stop-lists-${organization?.id ?? "unknown"}.json`);
  };

  useEffect(() => {
    if (organization?.id && !nomenclature && !nomenclatureMutation.isPending) {
      const cached = nomenclatureCacheRef.get(organization.id);
      if (cached) {
        setNomenclature(cached);
      } else {
        loadNomenclature({ silent: true });
      }
    }
  }, [organization?.id, nomenclature, nomenclatureCacheRef, nomenclatureMutation.isPending]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-[0.25em] text-text-muted">Работа со стоп-листами</p>
          <h1 className="text-2xl font-semibold text-text">Стоп-листы</h1>
          <p className="max-w-3xl text-sm text-text-muted">
            Быстро посмотрите остатки на фронтах, добавьте или уберите блюда из стоп-листа и проверьте заказ на
            доступность. Всё работает по методам <code className="font-mono">/api/1/stop_lists</code> из документации.
          </p>
        </div>
        <Button
          variant="secondary"
          className="inline-flex items-center gap-2"
          size="sm"
          onClick={() => window.open("https://api-ru.iiko.services/docs#/stop_lists", "_blank")}
        >
          <BookOpen className="h-4 w-4" />
          Открыть документацию
        </Button>
      </header>
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-xl bg-surface-muted px-3 py-2 text-sm">
            <Shield className="h-4 w-4 text-accent" />
            <div>
              <p className="text-xs text-text-muted">API ключ</p>
              <p className="font-semibold text-text">{activeKey?.name ?? "Не выбран"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-surface-muted px-3 py-2 text-sm">
            <Store className="h-4 w-4 text-accent" />
            <div>
              <p className="text-xs text-text-muted">Организация</p>
              <p className="font-semibold text-text">{organization?.name ?? "Не выбрана"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-surface-muted px-3 py-2 text-sm">
            <Target className="h-4 w-4 text-accent" />
            <div>
              <p className="text-xs text-text-muted">Терминальные группы</p>
              <p className="font-semibold text-text">
                {terminalsLoading ? "Загрузка..." : terminals.length ? `${terminals.length} шт.` : "Нет данных"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-surface-muted px-3 py-2 text-sm">
            <Sparkles className={cn("h-4 w-4", nomenclature ? "text-accent" : "text-text-muted")} />
            <div>
              <p className="text-xs text-text-muted">Названия и размеры</p>
              <p className="font-semibold text-text">{nomenclature ? "Загружены" : "По ID"}</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-sm text-text-subtle">
          <div className="inline-flex items-center gap-2 rounded-xl bg-surface-muted px-3 py-2">
            <CheckCircle2 className="h-4 w-4 text-green-500" />
            <span>Добавляйте/удаляйте единичные позиции или очищайте стоп-лист целиком</span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl bg-surface-muted px-3 py-2">
            <ShieldOff className="h-4 w-4 text-amber-500" />
            <span>
              Проверяйте запросы перед отправкой в доставку — API <code className="font-mono">/stop_lists/check</code> покажет,
              что заблокировано
            </span>
          </div>
        </div>
      </Card>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Select
            label="Терминал"
            placeholder="Все терминальные группы"
            options={[
              { label: "Все терминалы", value: "" },
              ...terminals.map((terminal) => ({ label: terminal.name ?? terminal.id, value: terminal.id })),
            ]}
            value={selectedTerminalGroupId}
            onChange={(value) => setSelectedTerminalGroupId(value)}
            helper="Фильтр и отправка команд выполняются по выбранной группе"
            className="min-w-[220px]"
          />
          <SearchInput
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="min-w-[220px] flex-1"
            placeholder="Поиск по названию, ID или SKU"
          />
          {!nomenclature && (
            <div className="flex items-center gap-2 rounded-xl border border-dashed border-border/60 px-3 py-2 text-xs text-text-subtle">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Названия пока не загружены</span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => loadNomenclature()}
                disabled={nomenclatureMutation.isPending || !organization}
                className="h-8 px-3 text-xs"
              >
                Подгрузить
              </Button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => stopListsQuery.refetch()}
              disabled={stopListsQuery.isFetching}
              className="inline-flex items-center gap-2"
            >
              <RefreshCw className={cn("h-4 w-4", stopListsQuery.isFetching && "animate-spin")} />
              Обновить
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleDownload}
              disabled={stopListsQuery.isFetching || stopListGroups.length === 0}
              className="inline-flex items-center gap-2"
            >
              <Download className="h-4 w-4" />
              Выгрузить JSON
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => loadNomenclature()}
              disabled={nomenclatureMutation.isPending || !organization}
              className="inline-flex items-center gap-2"
            >
              {nomenclatureMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              {nomenclature ? "Обновить номенклатуру" : "Подгрузить названия"}
            </Button>
          </div>
        </div>

        {stopListsQuery.isLoading || stopListsQuery.isFetching || terminalsFetching ? (
          <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-surface-muted px-4 py-3 text-sm">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            <span>Получаем актуальный стоп-лист...</span>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-sm text-text-subtle">
              <p>
                Найдено позиций: <span className="font-semibold text-text">{filteredItems.length}</span>
              </p>
              <p className="text-xs">
                Нажмите на позицию, чтобы подставить её в формы добавления/удаления или проверки
              </p>
            </div>

            {filteredItems.length === 0 ? (
              <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-surface-muted px-4 py-3 text-sm text-text-subtle">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                <span>Стоп-лист пуст или ничего не подходит под фильтр.</span>
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {sortedItems.map((item) => (
                  <button
                    key={`${item.terminalGroupId}-${item.productId}-${item.sizeId ?? "default"}`}
                    type="button"
                    onClick={() => handleApplyProduct(item.productId, item.sizeId ?? undefined)}
                    className="rounded-2xl border border-border/60 bg-surface-muted px-4 py-3 text-left transition hover:border-accent/60 hover:shadow-lg"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">{renderItemTitle(item)}</div>
                      <div className="text-right text-sm text-text-muted">
                        <p className="font-semibold text-text">
                          Остаток: <span className="text-lg text-accent">{item.balance}</span>
                        </p>
                        <p className="text-xs text-text-subtle">
                          {resolveTerminalLabel(item.terminalGroupId, terminals)}
                        </p>
                        <p className="text-xs text-text-subtle">
                          Добавлено: {formatIikoDateTime(item.dateAdd ?? undefined)}
                        </p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-text">Управление стоп-листом</h3>
            {isBusy && <Loader2 className="h-4 w-4 animate-spin text-accent" />}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Терминал"
              placeholder="Выберите терминал"
              options={terminals.map((terminal) => ({ label: terminal.name ?? terminal.id, value: terminal.id }))}
              value={addForm.terminalGroupId || selectedTerminalGroupId}
              onChange={(value) => {
                setAddForm((prev) => ({ ...prev, terminalGroupId: value }));
                setRemoveForm((prev) => ({ ...prev, terminalGroupId: value }));
                setCheckTerminalGroupId((prev) => prev || value);
              }}
            />
            <Input
              label="ID продукта"
              placeholder="Введите или выберите из списка выше"
              value={addForm.productId}
              onChange={(event) => {
                const value = event.target.value ?? "";
                setAddForm((prev) => ({ ...prev, productId: value }));
                setRemoveForm((prev) => ({ ...prev, productId: value }));
              }}
              hint="Можно кликнуть по карточке из списка, чтобы подставить ID"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="ID размера (необязательно)"
              placeholder="sizeId"
              value={addForm.sizeId}
              onChange={(event) => {
                const value = event.target.value ?? "";
                setAddForm((prev) => ({ ...prev, sizeId: value }));
                setRemoveForm((prev) => ({ ...prev, sizeId: value }));
              }}
            />
            <Input
              label="Остаток"
              type="number"
              value={addForm.balance}
              onChange={(event) => setAddForm((prev) => ({ ...prev, balance: event.target.value ?? "0" }))}
              hint="0 — полностью заблокировать, число — сколько оставить в продаже"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={handleAdd} disabled={addToStopList.isPending || !organization}>
              {addToStopList.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Добавить/обновить позицию
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={handleRemove}
              disabled={removeFromStopList.isPending || !organization}
              className="inline-flex items-center gap-2"
            >
              {removeFromStopList.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
              Убрать из стоп-листа
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={handleClear}
              disabled={clearStopList.isPending || !organization}
              className="inline-flex items-center gap-2 text-amber-600 hover:text-amber-700"
            >
              {clearStopList.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldOff className="h-4 w-4" />}
              Очистить стоп-лист терминала
            </Button>
          </div>

          {productSuggestions.length > 0 && (
            <div className="rounded-xl border border-border/60 bg-surface-muted px-4 py-3 text-sm">
              <p className="mb-2 font-semibold text-text">Подходящие позиции из номенклатуры</p>
              <div className="space-y-2">
                {productSuggestions.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => handleApplyProduct(product.id ?? "", product.sizePrices?.[0]?.sizeId ?? undefined)}
                    className="flex w-full items-center justify-between rounded-lg bg-surface px-3 py-2 text-left transition hover:border-accent/40 hover:bg-surface-highlight"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-text">{product.name ?? product.id}</p>
                      <p className="text-xs text-text-muted">
                        {product.id} {product.code ? `· код: ${product.code}` : ""}{" "}
                        {product.sizePrices?.[0]?.sizeId ? `· size: ${product.sizePrices?.[0]?.sizeId}` : ""}
                      </p>
                    </div>
                    <span className="text-xs text-accent">Подставить</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-text">Проверка заказа перед отправкой</h3>
            {checkStopList.isPending && <Loader2 className="h-4 w-4 animate-spin text-accent" />}
          </div>

          <Select
            label="Терминал, куда пойдёт заказ"
            placeholder="Выберите терминал"
            options={terminals.map((terminal) => ({ label: terminal.name ?? terminal.id, value: terminal.id }))}
            value={checkTerminalGroupId || selectedTerminalGroupId}
            onChange={(value) => setCheckTerminalGroupId(value)}
          />

          <div className="space-y-3">
            {checkItems.map((row, index) => (
              <div key={index} className="rounded-xl border border-border/60 bg-surface-muted px-3 py-3">
                <div className="mb-2 flex items-center justify-between text-xs text-text-subtle">
                  <span>Позиция #{index + 1}</span>
                  {checkItems.length > 1 && (
                    <button
                      type="button"
                      className="text-amber-600 transition hover:text-amber-700"
                      onClick={() => setCheckItems((prev) => prev.filter((_, idx) => idx !== index))}
                    >
                      Удалить
                    </button>
                  )}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    label="ID продукта"
                    value={row.productId}
                    onChange={(event) =>
                      setCheckItems((prev) =>
                        prev.map((item, idx) => (idx === index ? { ...item, productId: event.target.value } : item)),
                      )
                    }
                  />
                  <Input
                    label="ID размера (опционально)"
                    value={row.sizeId}
                    onChange={(event) =>
                      setCheckItems((prev) =>
                        prev.map((item, idx) => (idx === index ? { ...item, sizeId: event.target.value } : item)),
                      )
                    }
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    label="Количество"
                    type="number"
                    value={row.amount}
                    onChange={(event) =>
                      setCheckItems((prev) =>
                        prev.map((item, idx) => (idx === index ? { ...item, amount: Number(event.target.value) } : item)),
                      )
                    }
                  />
                  <Input
                    label="Цена (любая, для проверки)"
                    type="number"
                    value={row.price}
                    onChange={(event) =>
                      setCheckItems((prev) =>
                        prev.map((item, idx) => (idx === index ? { ...item, price: Number(event.target.value) } : item)),
                      )
                    }
                  />
                </div>
              </div>
            ))}
            <div className="flex justify-start">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setCheckItems((prev) => [...prev, createDefaultCheckRow()])}
              >
                Добавить ещё позицию
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={handleCheck} disabled={checkStopList.isPending || !organization}>
              {checkStopList.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />}
              Проверить через /stop_lists/check
            </Button>
            <p className="text-xs text-text-subtle">
              API вернёт позиции, которые уходят в стоп — проверяйте до отправки заказа в доставку.
            </p>
          </div>

          {lastCheck && (
            <div className="space-y-2 rounded-xl border border-border/60 bg-surface-muted px-4 py-3">
              <p className="text-sm font-semibold text-text">
                Результат проверки:{" "}
                {lastCheck.length ? (
                  <span className="text-amber-600">{lastCheck.length} поз. в стоп-листе</span>
                ) : (
                  <span className="text-green-600">ограничений нет</span>
                )}
              </p>
              {lastCheck.length > 0 && (
                <div className="space-y-2">
                  {lastCheck.map((item) => (
                    <div
                      key={`${item.productId}-${item.sizeId ?? "default"}`}
                      className="rounded-lg bg-surface px-3 py-2 text-sm text-text"
                    >
                      {renderItemTitle(item)}
                      <p className="text-xs text-text-muted">
                        Остаток: {item.balance} · {item.sizeId ? `Размер ${item.sizeId}` : "Без размера"}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
      {!activeKey && (
        <div className="flex items-center gap-3 rounded-2xl border border-border/60 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="h-5 w-5" />
          <div>
            <p className="font-semibold">Сначала добавьте API ключ</p>
            <p className="text-xs text-amber-700">В левой панели выберите или создайте ключ, чтобы обращаться к iiko API.</p>
          </div>
        </div>
      )}
      {!organization && !orgLoading && (
        <div className="flex items-center gap-3 rounded-2xl border border-border/60 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Store className="h-5 w-5" />
          <div>
            <p className="font-semibold">Выберите организацию</p>
            <p className="text-xs text-amber-700">Стоп-листы привязаны к организации и терминальным группам.</p>
          </div>
        </div>
      )}
    </div>
  );
};
