import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { useQueries } from "@tanstack/react-query";
import {
  Loader2,
  RefreshCw,
  Banknote,
  ListOrdered,
  CheckCircle2,
  XCircle,
  ChefHat,
  Clock4,
  Download,
  Truck,
  Fingerprint,
  Hash,
  BadgeDollarSign,
  CalendarClock,
  CreditCard,
  ListChecks,
  Globe2,
  ChevronRight,
  Building2,
  Store,
  Phone,
  Mail,
  User,
  ShieldAlert,
} from "lucide-react";
import { Card } from "../../components/ui/Card";
import { CopyButton } from "../../components/ui/CopyButton";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { Select } from "../../components/ui/Select";
import { SearchInput } from "../../components/ui/SearchInput";
import { cn } from "../../lib/utils";
import { useActiveApiKey } from "../api-keys/hooks";
import { useOrganizationStore } from "../../state/organization";
import { useOrganizationsQuery } from "../organizations/hooks";
import { useDeliveryAnalyticsQuery, usePaymentTypesQuery, useTerminalGroupsQuery } from "./hooks";
import type {
  DeliveryOrder,
  DeliveryOrderItem,
  DeliveryOrderItemModifier,
  DeliveryOrderPayment,
  DeliveryStatus,
  PaymentType,
  CommandStatusResponse,
} from "../../lib/iiko/client";
import { createIikoClient } from "../../lib/iiko/client";
import { downloadJson } from "../../lib/download";
import {
  deliveryStatusLabels as statusLabels,
  deliveryStatusOrder as statusOrder,
  toDateTimeLocalInput,
  toApiDateTime,
  parseIikoDate,
  formatIikoDateTime,
} from "../../lib/iiko/delivery-utils";

type FiltersState = {
  from: string;
  to: string;
  paymentTypeId: string;
};

const MANUAL_SOURCE_VALUE = "__manual__";

type ActiveRequestState = {
  fromInput: string;
  toInput: string;
  from: string;
  to?: string;
  paymentTypeId: string;
  organizationId: string;
  version: number;
};

const PAYMENT_ALL = "all";

const createDefaultFilters = (): FiltersState => {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(now);
  end.setHours(23, 59, 0, 0);
  return {
    from: toDateTimeLocalInput(start),
    to: toDateTimeLocalInput(end),
    paymentTypeId: PAYMENT_ALL,
  };
};

const loadStoredOperations = (): OperationEntry[] => {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(OPERATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => ({
        correlationId: String(item?.correlationId ?? "").trim(),
        organizationId: String(item?.organizationId ?? "").trim(),
        addedAt: item?.addedAt ?? new Date().toISOString(),
      }))
      .filter((item) => item.correlationId && item.organizationId);
  } catch {
    return [];
  }
};

const persistOperations = (entries: OperationEntry[]) => {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(OPERATIONS_STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_OPERATION_HISTORY)));
  } catch {
    // ignore write errors
  }
};

const formatDuration = (minutes: number | null) => {
  if (minutes === null) return "—";
  const total = Math.round(minutes);
  if (total <= 0) return "< 1 мин";
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours && rest) return `${hours} ч ${rest} мин`;
  if (hours) return `${hours} ч`;
  return `${rest} мин`;
};

const computeAverage = (values: number[]) => {
  if (!values.length) return null;
  const sum = values.reduce((acc, value) => acc + value, 0);
  return sum / values.length;
};

const normalizeModifiers = (modifiers?: DeliveryOrderItemModifier[] | null) => {
  return (modifiers ?? []).filter(
    (modifier): modifier is DeliveryOrderItemModifier => Boolean(modifier) && !modifier.deleted,
  );
};

const normalizeSearchToken = (value?: string | number | null) => {
  if (value === undefined || value === null) return "";
  if (typeof value === "number" && !Number.isFinite(value)) return "";
  return String(value).trim().toLowerCase().replace(/\s+/g, " ");
};

const appendToken = (tokens: string[], value?: string | number | null) => {
  const token = normalizeSearchToken(value);
  if (token) tokens.push(token);
};

const buildOrderSearchIndex = (order: DeliveryOrder) => {
  const tokens: string[] = [];
  appendToken(tokens, order.id);
  appendToken(tokens, order.number);
  appendToken(tokens, order.organizationId);
  appendToken(tokens, order.terminalGroupId);
  appendToken(tokens, order.status);
  appendToken(tokens, statusLabels[order.status]);
  appendToken(tokens, order.sum?.toFixed(2));
  appendToken(tokens, order.whenCreated);
  appendToken(tokens, order.whenClosed);
  appendToken(tokens, order.whenDelivered);
  appendToken(tokens, order.whenCookingCompleted);
  appendToken(tokens, order.cookingStartTime);
  appendToken(tokens, order.cancelInfo?.whenCancelled);
  appendToken(tokens, order.phone);
  appendToken(tokens, order.phoneExtension);

  (order.payments ?? []).forEach((payment) => {
    appendToken(tokens, payment.paymentType?.id);
    appendToken(tokens, payment.paymentType?.name);
    appendToken(tokens, payment.paymentType?.code);
    appendToken(tokens, payment.paymentType?.kind);
    appendToken(tokens, payment.sum);
  });

  if (order.customer) {
    appendToken(tokens, order.customer.id);
    appendToken(tokens, order.customer.name);
    appendToken(tokens, order.customer.surname);
    appendToken(tokens, order.customer.comment);
    appendToken(tokens, order.customer.gender);
    appendToken(tokens, order.customer.birthdate);
    appendToken(tokens, order.customer.phone);
    appendToken(tokens, order.customer.email);
    appendToken(tokens, order.customer.blacklistReason);
  }

  (order.items ?? []).forEach((item) => {
    appendToken(tokens, item.product?.name);
    appendToken(tokens, item.product?.code);
    appendToken(tokens, item.product?.id);
    appendToken(tokens, item.status);
    appendToken(tokens, translateOrderItemStatus(item.status));
    appendToken(tokens, translateOrderItemType(item.type));
    appendToken(tokens, item.size?.name);
    appendToken(tokens, item.comment);
    appendToken(tokens, item.template?.name);
    appendToken(tokens, item.comboInformation?.groupName);
    appendToken(tokens, item.comboInformation?.groupId);

    const components = [item.primaryComponent, item.secondaryComponent].filter(Boolean);
    components.forEach((component) => {
      appendToken(tokens, component?.product?.name);
      appendToken(tokens, component?.product?.code);
      appendToken(tokens, component?.product?.id);
    });

    normalizeModifiers([...(item.modifiers ?? []), ...(item.commonModifiers ?? [])]).forEach((modifier) => {
      appendToken(tokens, modifier.product?.name);
      appendToken(tokens, modifier.product?.code);
      appendToken(tokens, modifier.product?.id);
    });
  });

  return tokens.join(" ");
};

const filterOrdersByPayment = (orders: DeliveryOrder[], paymentTypeId: string) => {
  if (paymentTypeId === PAYMENT_ALL) return orders;
  return orders.filter((order) =>
    (order.payments ?? []).some((payment) => payment.paymentType?.id === paymentTypeId),
  );
};

const paymentTypeKindLabels: Record<string, string> = {
  Cash: "Наличные",
  Card: "Карта",
  Writeoff: "Списание",
  Voucher: "Сертификат",
  Credit: "В долг",
  Unknown: "Неизвестно",
  External: "Внешний тип",
};

const orderItemTypeLabels: Record<string, string> = {
  Product: "Блюдо",
  Compound: "Комбо",
  Service: "Услуга",
  Modifier: "Модификатор",
  Unknown: "Другое",
};

const orderItemStatusLabels: Record<string, string> = {
  Printed: "Напечатан",
  CookingStarted: "Готовится",
  CookingCompleted: "Готов",
  Served: "Выдан",
  Rejected: "Отклонён",
  Added: "Добавлен",
};

const statusColors: Record<DeliveryStatus, string> = {
  Unconfirmed: "#22c55e",
  WaitCooking: "#f97316",
  ReadyForCooking: "#10b981",
  CookingStarted: "#0ea5e9",
  CookingCompleted: "#6366f1",
  Waiting: "#06b6d4",
  OnWay: "#f59e0b",
  Delivered: "#22c55e",
  Closed: "#8b5cf6",
  Cancelled: "#ef4444",
};

const topItemsPalette = ["#6366f1", "#22c55e", "#f59e0b", "#ec4899", "#0ea5e9"];

type OrderItemTypeFilter = Exclude<DeliveryOrderItem["type"], undefined | null> | "Modifier" | "Unknown";

const TOP_ITEMS_DEFAULT_TYPES: OrderItemTypeFilter[] = ["Product", "Compound"];

const operationStateLabels: Record<CommandStatusResponse["state"] | "Unknown", string> = {
  InProgress: "В процессе",
  Success: "Успешно",
  Error: "Ошибка",
  Unknown: "Неизвестно",
};

type OperationEntry = {
  correlationId: string;
  organizationId: string;
  addedAt: string;
};

const OPERATIONS_STORAGE_KEY = "summary-operations-history";
const MAX_OPERATION_HISTORY = 50;

const customerGenderLabels: Record<string, string> = {
  Male: "Мужской",
  Female: "Женский",
  NotSpecified: "Не указан",
};

const translatePaymentKind = (kind?: string | null) => {
  if (!kind) return "—";
  return paymentTypeKindLabels[kind] ?? kind;
};

const translateOrderItemType = (type?: string | null) => {
  if (!type) return null;
  return orderItemTypeLabels[type] ?? type;
};

const translateOrderItemStatus = (status?: string | null) => {
  if (!status) return null;
  return orderItemStatusLabels[status] ?? status;
};

const translateCustomerGender = (gender?: string | null) => {
  if (!gender) return "—";
  return customerGenderLabels[gender] ?? gender;
};

const resolvePaymentName = (payment: DeliveryOrderPayment, index: Map<string, PaymentType>) => {
  if (payment.paymentType?.name) return payment.paymentType.name;
  const id = payment.paymentType?.id;
  if (id) {
    const fallback = index.get(id);
    if (fallback?.name) {
      return fallback.name;
    }
    if (fallback?.code) {
      return fallback.code;
    }
    return id;
  }
  return "—";
};

type TimelineEntry = {
  key: string;
  label: string;
  value: string;
  icon: ComponentType<{ className?: string }>;
};

const buildDeliveryTimeline = (order: DeliveryOrder): TimelineEntry[] => {
  const entries: TimelineEntry[] = [
    { key: "created", label: "Создан", value: formatIikoDateTime(order.whenCreated), icon: CalendarClock },
    {
      key: "cooking-start",
      label: "Начало готовки",
      value: formatIikoDateTime(order.cookingStartTime),
      icon: Clock4,
    },
    {
      key: "cooking-end",
      label: "Окончание готовки",
      value: formatIikoDateTime(order.whenCookingCompleted),
      icon: ChefHat,
    },
    { key: "delivered", label: "Доставлен", value: formatIikoDateTime(order.whenDelivered), icon: Truck },
    { key: "closed", label: "Закрыт", value: formatIikoDateTime(order.whenClosed), icon: CheckCircle2 },
  ];

  if (order.cancelInfo?.whenCancelled) {
    entries.push({
      key: "cancelled",
      label: "Отменён",
      value: formatIikoDateTime(order.cancelInfo.whenCancelled),
      icon: XCircle,
    });
  }

  return entries;
};

const resolvePaymentFlags = (payment: DeliveryOrderPayment) => {
  const flags: string[] = [];
  if (payment.isPreliminary) flags.push("Предварительно");
  if (payment.isPrepay) flags.push("Предоплата");
  if (payment.isExternal) flags.push("Внешний тип");
  if (payment.isProcessedExternally) flags.push("Обработка вне iiko");
  if (payment.isFiscalizedExternally) flags.push("Внешняя фискализация");
  return flags;
};

const buildTopItems = (orders: DeliveryOrder[], allowedTypes: Set<OrderItemTypeFilter>) => {
  const counts = new Map<
    string,
    {
      id: string;
      name: string;
      amount: number;
      type: OrderItemTypeFilter;
    }
  >();

  const shouldIncludeType = (type: OrderItemTypeFilter) => allowedTypes.size === 0 || allowedTypes.has(type);

  const upsertItem = (id?: string, name?: string | null, amount?: number, type?: OrderItemTypeFilter) => {
    if (!id) return;
    const normalizedType = type ?? "Unknown";
    if (!shouldIncludeType(normalizedType)) return;
    const value = amount ?? 0;
    if (!Number.isFinite(value) || value <= 0) return;
    const current =
      counts.get(id) ?? {
        id,
        name: name ?? "Без названия",
        amount: 0,
        type: normalizedType,
      };
    current.amount += value;
    counts.set(id, current);
  };

  for (const order of orders) {
    for (const item of order.items ?? []) {
      if (!item || item.deleted) continue;
      const itemType = (item.type as OrderItemTypeFilter | undefined) ?? "Unknown";
      upsertItem(item.product?.id, item.product?.name, item.amount, itemType);

      const modifiers = [
        ...normalizeModifiers(item.modifiers),
        ...normalizeModifiers(item.commonModifiers),
        ...normalizeModifiers(item.primaryComponent?.modifiers),
        ...normalizeModifiers(item.secondaryComponent?.modifiers),
      ];

      if (shouldIncludeType("Modifier")) {
        for (const modifier of modifiers) {
          upsertItem(modifier.product?.id, modifier.product?.name, modifier.amount, "Modifier");
        }
      }
    }
  }

  const totalAmount = Array.from(counts.values()).reduce((acc, item) => acc + item.amount, 0) || 1;

  return Array.from(counts.values())
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5)
    .map((item) => ({
      ...item,
      share: (item.amount / totalAmount) * 100,
    }));
};

const getVisibleOrderItems = (items?: DeliveryOrderItem[]) => {
  return (items ?? []).filter((item): item is DeliveryOrderItem => Boolean(item) && !item.deleted);
};

const getItemsTotalAmount = (items: DeliveryOrderItem[]) => {
  return items.reduce((acc, item) => acc + (item.amount ?? 0), 0);
};

const computeStatusCounts = (orders: DeliveryOrder[]) => {
  const base = Object.fromEntries(statusOrder.map((status) => [status, 0])) as Record<DeliveryStatus, number>;
  for (const order of orders) {
    base[order.status] = (base[order.status] ?? 0) + 1;
  }
  return base;
};

const computeAverageCookingTime = (orders: DeliveryOrder[]) => {
  const durations: number[] = [];
  for (const order of orders) {
    const start = parseIikoDate(order.cookingStartTime);
    const end = parseIikoDate(order.whenCookingCompleted);
    if (!start || !end) continue;
    durations.push((end.getTime() - start.getTime()) / 60000);
  }
  return computeAverage(durations);
};

const computeAverageLifetime = (orders: DeliveryOrder[]) => {
  const durations: number[] = [];
  for (const order of orders) {
    const start = parseIikoDate(order.whenCreated);
    const end = parseIikoDate(order.whenClosed);
    if (!start || !end) continue;
    durations.push((end.getTime() - start.getTime()) / 60000);
  }
  return computeAverage(durations);
};

export const SummaryPanel = () => {
  const activeKey = useActiveApiKey();
  const { selectedOrganizationId } = useOrganizationStore();
  const { data: organizations } = useOrganizationsQuery(activeKey?.apiLogin);
  const organization = organizations?.find((org) => org.id === selectedOrganizationId);
  const currencyCode = organization?.currencyIsoName ?? "RUB";

  const [filters, setFilters] = useState<FiltersState>(() => createDefaultFilters());
  const [requestState, setRequestState] = useState<ActiveRequestState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deliverySearch, setDeliverySearch] = useState("");
  const [deliveryStatusFilters, setDeliveryStatusFilters] = useState<Set<DeliveryStatus>>(new Set());
  const [deliveryPaymentFilters, setDeliveryPaymentFilters] = useState<Set<string>>(new Set());
  const [deliverySourceFilters, setDeliverySourceFilters] = useState<Set<string>>(new Set());
  const [deliveryTerminalFilters, setDeliveryTerminalFilters] = useState<Set<string>>(new Set());
  const [expandedDeliveries, setExpandedDeliveries] = useState<Set<string>>(new Set());
  const [expandedItemModifiers, setExpandedItemModifiers] = useState<Record<string, Set<string>>>({});
  const [expandedCustomerDetails, setExpandedCustomerDetails] = useState<Set<string>>(new Set());
  const [topItemsTypeFilters, setTopItemsTypeFilters] = useState<Set<OrderItemTypeFilter>>(
    new Set(TOP_ITEMS_DEFAULT_TYPES),
  );
  const [operations, setOperations] = useState<OperationEntry[]>(() => loadStoredOperations());
  const [operationCorrelationInput, setOperationCorrelationInput] = useState("");

  useEffect(() => {
    setFilters(createDefaultFilters());
    setRequestState(null);
    setFormError(null);
    setTopItemsTypeFilters(new Set(TOP_ITEMS_DEFAULT_TYPES));
    setOperationCorrelationInput("");
  }, [selectedOrganizationId]);

  useEffect(() => {
    persistOperations(operations);
  }, [operations]);

  const { data: paymentTypes, isLoading: isPaymentTypesLoading } = usePaymentTypesQuery(
    activeKey?.apiLogin,
    selectedOrganizationId,
  );

  const { data: terminalGroups = [] } = useTerminalGroupsQuery(
    activeKey?.apiLogin,
    selectedOrganizationId,
  );

  const paymentTypesMap = useMemo(() => {
    const map = new Map<string, PaymentType>();
    (paymentTypes ?? []).forEach((paymentType) => {
      if (paymentType.id) {
        map.set(paymentType.id, paymentType);
      }
    });
    return map;
  }, [paymentTypes]);

  const { data: orders = [], isFetching, error } = useDeliveryAnalyticsQuery({
    apiLogin: activeKey?.apiLogin,
    organizationId: requestState?.organizationId,
    from: requestState?.from,
    to: requestState?.to,
    version: requestState?.version,
  });

  const filteredOrders = useMemo(() => {
    if (!requestState) return [];
    return filterOrdersByPayment(orders, requestState.paymentTypeId);
  }, [orders, requestState]);

  const orderSearchIndex = useMemo(() => {
    const index = new Map<string, string>();
    filteredOrders.forEach((order) => {
      index.set(order.id, buildOrderSearchIndex(order));
    });
    return index;
  }, [filteredOrders]);

  const deliverySearchValue = deliverySearch.trim().toLowerCase();
  const deliverySourceOptions = useMemo(() => {
    const unique = new Set<string>();
    filteredOrders.forEach((order) => {
      if (order.sourceKey) unique.add(order.sourceKey);
    });
    return Array.from(unique);
  }, [filteredOrders]);

  const terminalGroupLabels = useMemo(() => {
    const labels = new Map<string, string>();
    terminalGroups.forEach((terminal) => {
      if (!terminal?.id) return;
      const idLower = terminal.id.toLowerCase();
      const name = terminal.name?.trim() || terminal.id;
      labels.set(terminal.id, `${name} (${idLower})`);
    });
    return labels;
  }, [terminalGroups]);

  const formatTerminalGroupLabel = (terminalId: string) => {
    const normalizedId = terminalId.toLowerCase();
    return terminalGroupLabels.get(terminalId) ?? `${terminalId} (${normalizedId})`;
  };

  const deliveryTerminalOptions = useMemo(() => {
    const unique = new Set<string>();
    filteredOrders.forEach((order) => {
      if (order.terminalGroupId) unique.add(order.terminalGroupId);
    });
    return Array.from(unique);
  }, [filteredOrders]);

  const operationsForOrg = useMemo(
    () => operations.filter((operation) => operation.organizationId === selectedOrganizationId),
    [operations, selectedOrganizationId],
  );

  const sortedOperations = useMemo(
    () => [...operationsForOrg].sort((a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime()),
    [operationsForOrg],
  );

  const operationStatusQueries = useQueries({
    queries: sortedOperations.map((operation) => ({
      queryKey: ["commandStatus", activeKey?.apiLogin ?? "anonymous", operation.organizationId, operation.correlationId],
      enabled: false,
      refetchOnMount: false,
      refetchOnReconnect: false,
      refetchOnWindowFocus: false,
      retry: 0,
      staleTime: 0,
      refetchInterval: false,
      queryFn: async (): Promise<CommandStatusResponse> => {
        if (!activeKey?.apiLogin) {
          throw new Error("Нет активного API ключа");
        }
        const client = createIikoClient(activeKey.apiLogin);
        return client.getCommandStatus({
          organizationId: operation.organizationId,
          correlationId: operation.correlationId,
        });
      },
    })),
  });

  const operationStatusMap = useMemo(() => {
    const map = new Map<
      string,
      {
        state?: CommandStatusResponse["state"];
        error?: string;
        isLoading: boolean;
        updatedAt?: number;
        raw?: CommandStatusResponse;
      }
    >();

    operationStatusQueries.forEach((query, index) => {
      const entry = sortedOperations[index];
      if (!entry) return;
      const data = query.data;
      const errorMessage =
        query.error instanceof Error ? query.error.message : query.error ? String(query.error) : undefined;
      const state = data?.state;
      map.set(entry.correlationId, {
        state,
        error: state === "Error" ? (data as { errorReason?: string })?.errorReason ?? errorMessage : errorMessage,
        isLoading: query.isFetching || query.isLoading,
        updatedAt: query.dataUpdatedAt || undefined,
        raw: data,
      });
    });

    return map;
  }, [operationStatusQueries, sortedOperations]);

  const filteredOperationEntries = useMemo(() => {
    return sortedOperations.filter((entry) => {
      const status = operationStatusMap.get(entry.correlationId);
      const state = status?.state ?? "Unknown";
      return true;
    });
  }, [operationStatusMap, sortedOperations]);

  const topItemsTypeOptions = useMemo(() => {
    const available = new Set<OrderItemTypeFilter>();

    filteredOrders.forEach((order) => {
      (order.items ?? []).forEach((item) => {
        if (!item || item.deleted) return;
        const itemType = (item.type as OrderItemTypeFilter | undefined) ?? "Unknown";
        available.add(itemType);

        const hasModifiers =
          normalizeModifiers(item.modifiers).length > 0 ||
          normalizeModifiers(item.commonModifiers).length > 0 ||
          normalizeModifiers(item.primaryComponent?.modifiers).length > 0 ||
          normalizeModifiers(item.secondaryComponent?.modifiers).length > 0;

        if (hasModifiers) {
          available.add("Modifier");
        }
      });
    });

    const preferredOrder: OrderItemTypeFilter[] = ["Product", "Compound", "Service", "Modifier", "Unknown"];
    const orderedKnown = preferredOrder.filter((type) => available.has(type));
    const rest = Array.from(available)
      .filter((type) => !preferredOrder.includes(type))
      .sort();

    return [...orderedKnown, ...rest].map((type) => ({
      value: type,
      label: orderItemTypeLabels[type] ?? type,
    }));
  }, [filteredOrders]);

  const filteredDeliveries = useMemo(() => {
    return filteredOrders
      .filter((order) => {
        if (deliveryStatusFilters.size && !deliveryStatusFilters.has(order.status)) {
          return false;
        }
        if (deliveryPaymentFilters.size) {
          const hasMatchedPayment = (order.payments ?? []).some(
            (payment) => payment.paymentType?.id && deliveryPaymentFilters.has(payment.paymentType.id),
          );
          if (!hasMatchedPayment) {
            return false;
          }
        }
        if (deliverySourceFilters.size) {
          const sourceValue = order.sourceKey ?? MANUAL_SOURCE_VALUE;
          if (!deliverySourceFilters.has(sourceValue)) {
            return false;
          }
        }
        if (deliveryTerminalFilters.size && (!order.terminalGroupId || !deliveryTerminalFilters.has(order.terminalGroupId))) {
          return false;
        }
        if (!deliverySearchValue) return true;
        const haystack = orderSearchIndex.get(order.id) ?? "";
        return haystack.includes(deliverySearchValue);
      })
      .sort((a, b) => {
        const aDate = parseIikoDate(a.whenCreated)?.getTime() ?? 0;
        const bDate = parseIikoDate(b.whenCreated)?.getTime() ?? 0;
        return bDate - aDate;
      });
  }, [
    filteredOrders,
    deliverySearchValue,
    deliveryStatusFilters,
    deliveryPaymentFilters,
    deliverySourceFilters,
    deliveryTerminalFilters,
    orderSearchIndex,
  ]);

  const handleDeliveryExpandToggle = (id: string) => {
    setExpandedDeliveries((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        setExpandedItemModifiers((prevModifiers) => {
          if (!prevModifiers[id]) return prevModifiers;
          const updated = { ...prevModifiers };
          delete updated[id];
          return updated;
        });
        setExpandedCustomerDetails((prevCustomers) => {
          if (!prevCustomers.has(id)) {
            return prevCustomers;
          }
          const updated = new Set(prevCustomers);
          updated.delete(id);
          return updated;
        });
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleItemModifiers = (orderId: string, itemKey: string) => {
    setExpandedItemModifiers((prev) => {
      const current = prev[orderId] ?? new Set<string>();
      const nextSet = new Set(current);
      if (nextSet.has(itemKey)) {
        nextSet.delete(itemKey);
      } else {
        nextSet.add(itemKey);
      }
      const nextState = { ...prev };
      if (nextSet.size) {
        nextState[orderId] = nextSet;
      } else {
        delete nextState[orderId];
      }
      return nextState;
    });
  };

  const toggleCustomerDetails = (orderId: string) => {
    setExpandedCustomerDetails((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  };

  const toggleFilterValue = <T,>(value: T, setter: React.Dispatch<React.SetStateAction<Set<T>>>) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(value)) {
        next.delete(value);
      } else {
        next.add(value);
      }
      return next;
    });
  };

  const handleDeliveryStatusToggle = (status: DeliveryStatus) => toggleFilterValue(status, setDeliveryStatusFilters);
  const handleDeliveryPaymentToggle = (paymentId: string) => toggleFilterValue(paymentId, setDeliveryPaymentFilters);
  const handleDeliverySourceToggle = (source: string) => toggleFilterValue(source, setDeliverySourceFilters);
  const handleDeliveryTerminalToggle = (terminal: string) => toggleFilterValue(terminal, setDeliveryTerminalFilters);
  const handleTopItemsTypeToggle = (type: OrderItemTypeFilter) => toggleFilterValue(type, setTopItemsTypeFilters);
  const handleAddOperation = () => {
    const correlationId = operationCorrelationInput.trim();
    if (!correlationId || !selectedOrganizationId) return;
    const now = new Date().toISOString();
    setOperations((prev) => {
      const filtered = prev.filter((item) => item.correlationId !== correlationId);
      const next = [{ correlationId, organizationId: selectedOrganizationId, addedAt: now }, ...filtered];
      return next.slice(0, MAX_OPERATION_HISTORY);
    });
    setOperationCorrelationInput("");
    // Одноразово подтягиваем статус для только что добавленной записи
    handleRefetchOperation(correlationId);
  };
  const handleRemoveOperation = (correlationId: string) =>
    setOperations((prev) => prev.filter((item) => item.correlationId !== correlationId));
  const handleRefetchOperation = (correlationId: string) => {
    const index = sortedOperations.findIndex((item) => item.correlationId === correlationId);
    if (index === -1) return;
    const query = operationStatusQueries[index];
    if (query && typeof query.refetch === "function") {
      query.refetch();
    }
  };
  const handleRefreshOperations = () => {
    operationStatusQueries.forEach((query) => {
      if (typeof query.refetch === "function") {
        query.refetch();
      }
    });
  };

  const resetDeliveryFilters = () => {
    setDeliveryStatusFilters(new Set());
    setDeliverySearch("");
    setDeliveryPaymentFilters(new Set());
    setDeliverySourceFilters(new Set());
    setDeliveryTerminalFilters(new Set());
    setExpandedDeliveries(new Set());
  };

  const totalRevenue = filteredOrders.reduce((acc, order) => acc + (order.sum ?? 0), 0);
  const totalOrders = filteredOrders.length;
  const deliveredCount = filteredOrders.filter((order) => order.status === "Delivered" || order.status === "Closed").length;
  const cancelledCount = filteredOrders.filter((order) => order.status === "Cancelled").length;
  const avgCookingTime = computeAverageCookingTime(filteredOrders);
  const avgLifetime = computeAverageLifetime(filteredOrders);
  const topItems = useMemo(() => buildTopItems(filteredOrders, topItemsTypeFilters), [filteredOrders, topItemsTypeFilters]);
  const statusCounts = useMemo(() => computeStatusCounts(filteredOrders), [filteredOrders]);
  const statusPieData = useMemo(() => {
    if (!totalOrders) return [];
    return statusOrder.reduce<PieSlice[]>((acc, status) => {
      const value = statusCounts[status] ?? 0;
      if (!value) return acc;
      acc.push({
        key: status,
        value,
        label: statusLabels[status],
        color: statusColors[status] ?? "#94a3b8",
        percent: (value / totalOrders) * 100,
      });
      return acc;
    }, []);
  }, [statusCounts, totalOrders]);

  const topItemsTotalAmount = useMemo(
    () => topItems.reduce((acc, item) => acc + item.amount, 0),
    [topItems],
  );

  const topItemsPieData = useMemo(() => {
    if (!topItemsTotalAmount) return [];
    return topItems.map((item, index) => ({
      key: item.id,
      label: item.name,
      value: item.amount,
      color: topItemsPalette[index % topItemsPalette.length],
      percent: (item.amount / topItemsTotalAmount) * 100,
    }));
  }, [topItems, topItemsTotalAmount]);

  const currencyFormatter = useMemo(
    () =>
      new Intl.NumberFormat("ru-RU", {
        style: "currency",
        currency: currencyCode,
        maximumFractionDigits: 0,
      }),
    [currencyCode],
  );

  const resolvePaymentLabel = (paymentTypeId: string) => {
    if (paymentTypeId === PAYMENT_ALL) return "Все типы оплаты";
    const payment = paymentTypes?.find((item) => item.id === paymentTypeId);
    return payment?.name ?? payment?.code ?? "Неизвестный тип";
  };

  const currentPeriodInputs = requestState
    ? { from: requestState.fromInput, to: requestState.toInput }
    : { from: filters.from, to: filters.to };

  const currentPaymentId = requestState ? requestState.paymentTypeId : filters.paymentTypeId;

  const handleRefresh = () => {
    if (!activeKey) {
      setFormError("Сначала активируйте API ключ.");
      return;
    }
    if (!selectedOrganizationId) {
      setFormError("Выберите организацию, чтобы построить сводку.");
      return;
    }
    const fromApi = toApiDateTime(filters.from);
    const toApi = toApiDateTime(filters.to);
    if (!fromApi) {
      setFormError("Укажите корректное время начала.");
      return;
    }
    if (filters.to && filters.from && new Date(filters.to) < new Date(filters.from)) {
      setFormError("Время окончания не может быть раньше начала.");
      return;
    }
    setFormError(null);
    setRequestState({
      fromInput: filters.from,
      toInput: filters.to,
      from: fromApi,
      to: toApi,
      paymentTypeId: filters.paymentTypeId,
      organizationId: selectedOrganizationId,
      version: Date.now(),
    });
  };

  const handleExport = () => {
    if (!filteredOrders.length) return;
    const paymentLabel = resolvePaymentLabel(currentPaymentId);
    const payload = {
      exportedAt: new Date().toISOString(),
      organization: {
        id: organization?.id,
        name: organization?.name,
      },
      period: currentPeriodInputs,
      paymentType: {
        id: currentPaymentId,
        label: paymentLabel,
      },
      metrics: {
        totalRevenue,
        totalOrders,
        deliveredCount,
        cancelledCount,
        averageCookingMinutes: avgCookingTime,
        averageLifetimeMinutes: avgLifetime,
      },
      orders: filteredOrders,
    };

    const slug =
      organization?.name
        ?.trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/(^-|-$)/g, "") ?? "organization";
    downloadJson(payload, `summary-${slug}.json`);
  };

  if (!activeKey) {
    return (
      <Card className="text-sm text-text-muted">
        Сначала выберите и активируйте API ключ. После этого появится возможность построить сводку.
      </Card>
    );
  }

  if (!selectedOrganizationId) {
    return (
      <Card className="text-sm text-text-muted">
        Выберите организацию слева, чтобы собрать сводку по заказам.
      </Card>
    );
  }

  const hasRequested = Boolean(requestState);

  return (
    <section className="space-y-8 pb-16">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Сводка</p>
            <h2 className="text-2xl font-semibold text-text">{organization?.name ?? "Организация"}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="inline-flex items-center gap-2"
              onClick={handleExport}
              disabled={filteredOrders.length === 0}
            >
              <Download className="h-4 w-4" />
              JSON
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="inline-flex items-center gap-2"
              onClick={handleRefresh}
              disabled={isFetching}
            >
              {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Обновить
            </Button>
          </div>
        </div>
        <p className="text-sm text-text-muted">
          Выберите период и тип оплаты, затем нажмите «Обновить», чтобы получить актуальную аналитику.
        </p>
      </header>

      <Card className="space-y-4 p-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Input
            type="datetime-local"
            label="Начало периода"
            value={filters.from}
            onChange={(event) => setFilters((prev) => ({ ...prev, from: event.target.value }))}
          />
          <Input
            type="datetime-local"
            label="Окончание периода"
            value={filters.to}
            onChange={(event) => setFilters((prev) => ({ ...prev, to: event.target.value }))}
          />
          <Select
            label="Тип оплаты"
            placeholder={isPaymentTypesLoading ? "Загрузка..." : "Все типы оплаты"}
            value={filters.paymentTypeId}
            disabled={isPaymentTypesLoading}
            options={[
              { label: "Все типы оплаты", value: PAYMENT_ALL },
              ...(paymentTypes ?? [])
                .filter((payment): payment is PaymentType & { id: string } => Boolean(payment.id))
                .map((payment) => ({
                  label: payment.name ?? payment.code ?? payment.id,
                  value: payment.id,
                })),
            ]}
            onChange={(value) => setFilters((prev) => ({ ...prev, paymentTypeId: value }))}
          />
        </div>
        {formError && <p className="text-sm text-danger">{formError}</p>}
      </Card>

      {!hasRequested && (
        <Card className="text-sm text-text-muted">
          Нажмите «Обновить», чтобы загрузить сводку по выбранным параметрам.
        </Card>
      )}

      {hasRequested && error && (
        <div className="rounded-2xl border border-danger/60 bg-danger/10 px-4 py-3 text-sm text-danger">
          Не удалось загрузить данные: {error instanceof Error ? error.message : String(error)}
        </div>
      )}

      {hasRequested && !error && (
        <>
          {isFetching && (
            <Card className="flex items-center gap-3 text-text-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Обновляем данные...
            </Card>
          )}

          {!isFetching && filteredOrders.length === 0 && (
            <Card className="text-sm text-text-muted">Нет заказов по заданным параметрам.</Card>
          )}

          {filteredOrders.length > 0 && (
            <>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <SummaryTile
                  title="Общая выручка"
                  value={currencyFormatter.format(totalRevenue)}
                  icon={Banknote}
                />
                <SummaryTile
                  title="Всего заказов"
                  value={totalOrders.toString()}
                  icon={ListOrdered}
                />
                <SummaryTile
                  title="Доставлено"
                  value={deliveredCount.toString()}
                  icon={CheckCircle2}
                />
                <SummaryTile
                  title="Отменено"
                  value={cancelledCount.toString()}
                  icon={XCircle}
                />
                <SummaryTile
                  title="Ср. время готовки"
                  value={formatDuration(avgCookingTime)}
                  icon={ChefHat}
                />
                <SummaryTile
                  title="Ср. время жизни заказа"
                  value={formatDuration(avgLifetime)}
                  icon={Clock4}
                />
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card className="space-y-4 p-6">
                  <header className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-text">Распределение заказов</p>
                      <p className="text-xs text-text-muted">Круговая диаграмма по статусам</p>
                    </div>
                  </header>
                  <PieChart
                    total={totalOrders}
                    slices={statusPieData}
                    centerLabel="Заказы"
                    emptyMessage="Недостаточно данных для построения диаграммы."
                    centerValueSuffix="шт."
                    valueSuffix="шт."
                  />
                </Card>

                <Card className="space-y-4 p-6">
                  <header className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-text">Топ-5 позиций</p>
                      <p className="text-xs text-text-muted">По количеству заказов</p>
                    </div>
                    <div className="min-w-[220px] max-w-sm">
                      <FilterDropdown
                        label="Тип позиций"
                        placeholder="Все типы"
                        options={topItemsTypeOptions}
                        selected={topItemsTypeFilters}
                        onToggle={(value) => handleTopItemsTypeToggle(value as OrderItemTypeFilter)}
                        onReset={() => setTopItemsTypeFilters(new Set(TOP_ITEMS_DEFAULT_TYPES))}
                      />
                    </div>
                  </header>
                  <PieChart
                    total={topItemsTotalAmount}
                    slices={topItemsPieData}
                    centerLabel="Топ-5"
                    emptyMessage="Недостаточно данных для построения диаграммы."
                    renderValue={(value) => (Number.isInteger(value) ? value.toString() : value.toFixed(2))}
                    centerValueSuffix="шт."
                    valueSuffix="шт."
                  />
                </Card>
              </div>

              <Card className="space-y-4 p-6">
                  <header className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-text">Последние операции</p>
                    </div>
                    <Button type="button" size="sm" variant="ghost" onClick={handleRefreshOperations}>
                      Обновить статусы
                    </Button>
                  </header>

                  <div className="grid gap-3 md:grid-cols-[1fr_auto_auto]">
                    <Input
                      label="Correlation ID"
                      placeholder="uuid операции"
                      value={operationCorrelationInput}
                      onChange={(event) => setOperationCorrelationInput(event.target.value)}
                      className="md:col-span-1"
                    />
                    <div className="flex items-end justify-end gap-2 md:col-span-2 md:justify-start lg:justify-end">
                      <Button
                        type="button"
                        variant="primary"
                        onClick={handleAddOperation}
                        disabled={!operationCorrelationInput.trim() || !selectedOrganizationId}
                      >
                        Добавить
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setOperations([]);
                        }}
                      >
                        Очистить
                      </Button>
                    </div>
                  </div>

                <div className="space-y-3">
                  {filteredOperationEntries.length === 0 ? (
                    <div className="rounded-2xl border border-border/60 bg-surface-muted px-4 py-3 text-sm text-text-muted">
                      Нет операций для отображения. Добавьте correlationId, чтобы отслеживать статус.
                    </div>
                  ) : (
                    filteredOperationEntries.map((operation) => {
                      const status = operationStatusMap.get(operation.correlationId);
                      const state = status?.state ?? "Unknown";
                      const stateLabel = operationStateLabels[state] ?? "Неизвестно";
                      const stateClass =
                        state === "Success"
                          ? "text-success border-success/60 bg-success/10"
                          : state === "Error"
                            ? "text-danger border-danger/60 bg-danger/10"
                            : "text-accent border-accent/60 bg-accent/10";
                      const addedAt = new Date(operation.addedAt);
                      const addedAtLabel = Number.isNaN(addedAt.getTime())
                        ? operation.addedAt
                        : addedAt.toLocaleString("ru-RU");
                      const updatedAtLabel = status?.updatedAt
                        ? new Date(status.updatedAt).toLocaleTimeString("ru-RU")
                        : null;

                      return (
                        <div
                          key={operation.correlationId}
                          className="rounded-2xl border border-border/60 bg-surface px-4 py-3 text-sm text-text"
                        >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-base font-semibold">
                            Операция{" "}
                            <span className="text-xs font-normal text-text-muted">(ID: {operation.correlationId})</span>
                          </p>
                          <p className="text-xs text-text-muted break-all">Организация: {operation.organizationId}</p>
                          <p className="text-xs text-text-muted">Добавлено: {addedAtLabel}</p>
                          {updatedAtLabel ? (
                            <p className="text-xs text-text-muted">Обновлено: {updatedAtLabel}</p>
                              ) : null}
                            </div>
                            <div className="flex flex-col items-end gap-2">
                              <span className={cn("rounded-full border px-3 py-1 text-xs font-semibold", stateClass)}>
                                {status?.isLoading ? "Проверяем..." : stateLabel}
                              </span>
                              <div className="flex gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleRefetchOperation(operation.correlationId)}
                                >
                                  Обновить
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="text-danger hover:text-danger"
                                  onClick={() => handleRemoveOperation(operation.correlationId)}
                                >
                                  Удалить
                                </Button>
                              </div>
                            </div>
                          </div>
                          {status?.error ? (
                            <div className="mt-2 rounded-xl border border-danger/60 bg-danger/10 px-3 py-2 text-xs text-danger">
                              {status.error}
                            </div>
                          ) : null}
                          <div className="mt-3 space-y-1">
                            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-text-muted">Запрос</p>
                            <pre className="max-h-60 overflow-auto rounded-xl bg-surface-muted px-3 py-2 text-xs text-text">
                              {JSON.stringify(
                                {
                                  url: "/api/1/commands/status",
                                  body: {
                                    organizationId: operation.organizationId,
                                    correlationId: operation.correlationId,
                                  },
                                },
                                null,
                                2,
                              )}
                            </pre>
                          </div>
                          {status?.raw ? (
                            <div className="mt-3">
                              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-text-muted">
                                Ответ
                              </p>
                              <pre className="mt-1 max-h-60 overflow-auto rounded-xl bg-surface-muted px-3 py-2 text-xs text-text">
                                {JSON.stringify(status.raw, null, 2)}
                              </pre>
                            </div>
                          ) : null}
                        </div>
                      );
                    })
                  )}
                </div>
              </Card>

              <Card className="space-y-4 p-6">
                <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-4">
                  <div>
                    <p className="flex items-center gap-2 text-sm font-semibold text-text">
                      <Truck className="h-4 w-4 text-accent" />
                      Все доставки за период
                    </p>
                    <p className="text-xs text-text-muted">
                      {filteredDeliveries.length} из {filteredOrders.length} заказов
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="border border-border/60 px-3 py-1 text-xs font-semibold text-text"
                      onClick={resetDeliveryFilters}
                    >
                      Сбросить
                    </Button>
                  </div>
                </header>

                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 items-start">
                  <SearchInput
                    placeholder="Поиск по номеру, статусу, оплате"
                    value={deliverySearch}
                    onChange={(event) => setDeliverySearch(event.target.value)}
                    className="w-full md:col-span-2 lg:col-span-4"
                  />
                  <FilterDropdown
                    label="Статусы"
                    placeholder="Все статусы"
                    options={statusOrder.map((status) => ({
                      value: status,
                      label: statusLabels[status],
                    }))}
                    selected={deliveryStatusFilters}
                    onToggle={(value) => handleDeliveryStatusToggle(value as DeliveryStatus)}
                    onReset={() => setDeliveryStatusFilters(new Set())}
                  />
                  <FilterDropdown
                    label="Тип оплаты"
                    placeholder="Все типы"
                    options={(paymentTypes ?? [])
                      .filter((payment): payment is PaymentType & { id: string } => Boolean(payment?.id))
                      .map((payment) => ({
                        value: payment.id,
                        label: payment.name ?? payment.code ?? payment.id,
                      }))}
                    selected={deliveryPaymentFilters}
                    onToggle={(value) => handleDeliveryPaymentToggle(value)}
                    onReset={() => setDeliveryPaymentFilters(new Set())}
                  />
                  <FilterDropdown
                    label="Источник"
                    placeholder="Все источники"
                    options={[
                      { value: MANUAL_SOURCE_VALUE, label: "Вручную" },
                      ...deliverySourceOptions.map((source) => ({ value: source, label: source })),
                    ]}
                    selected={deliverySourceFilters}
                    onToggle={(value) => handleDeliverySourceToggle(value as string)}
                    onReset={() => setDeliverySourceFilters(new Set())}
                  />
                  <FilterDropdown
                    label="Терминальная группа"
                    placeholder="Все группы"
                    options={deliveryTerminalOptions.map((terminal) => ({
                      value: terminal,
                      label: formatTerminalGroupLabel(terminal),
                    }))}
                    selected={deliveryTerminalFilters}
                    onToggle={(value) => handleDeliveryTerminalToggle(value as string)}
                    onReset={() => setDeliveryTerminalFilters(new Set())}
                  />
                </div>

                <div className="space-y-2">
                  {filteredDeliveries.length === 0 && (
                    <div className="rounded-2xl border border-border/60 bg-surface-muted px-4 py-3 text-sm text-text-muted">
                      Нет доставок по выбранным фильтрам.
                    </div>
                  )}
                  {filteredDeliveries.map((order) => {
                    const isExpanded = expandedDeliveries.has(order.id);
                  const statusLabel = statusLabels[order.status] ?? order.status;
                  const sumFormatted = currencyFormatter.format(order.sum ?? 0);
                  const sourceLabel = order.sourceKey ?? "Вручную";
                    const created = formatIikoDateTime(order.whenCreated);
                    const visibleItems = getVisibleOrderItems(order.items);
                    const itemsTotalAmount = getItemsTotalAmount(visibleItems);
                  const paymentSummary =
                    order.payments
                      ?.map((payment) => resolvePaymentName(payment, paymentTypesMap))
                      .filter((label) => Boolean(label && label !== "—"))
                      .join(", ") || "—";
                  const timeline = buildDeliveryTimeline(order);
                  const cancelInfoDate = order.cancelInfo?.whenCancelled
                    ? formatIikoDateTime(order.cancelInfo.whenCancelled)
                    : null;
                  const customerNameParts = [
                    order.customer?.name?.trim(),
                    order.customer?.surname?.trim(),
                  ].filter((part): part is string => Boolean(part));
                  const resolvedCustomerName =
                    customerNameParts.join(" ").trim() || order.customer?.name || "—";
                  const customerPhone = order.customer?.phone ?? order.phone ?? "";
                  const phoneDisplay = customerPhone || "—";
                  const customerEmail = order.customer?.email ?? "";
                  const customerComment = order.customer?.comment ?? "";
                  const customerBirthdate = order.customer?.birthdate
                    ? formatIikoDateTime(order.customer.birthdate)
                    : "—";
                  const customerBlacklistLabel =
                    typeof order.customer?.inBlacklist === "boolean"
                      ? order.customer.inBlacklist
                        ? "Да"
                        : "Нет"
                      : "—";
                  const customerBlacklistReason = order.customer?.blacklistReason ?? "—";
                  const customerId = order.customer?.id ?? "";
                  const showCustomerSection = Boolean(
                    order.customer || order.phone || order.phoneExtension || customerComment,
                  );
                  const isCustomerDetailsExpanded = expandedCustomerDetails.has(order.id);
                    return (
                      <div
                        key={order.id}
                        className={cn(
                          "rounded-2xl border border-border/60 bg-surface-muted p-4 transition",
                          isExpanded && "border-accent/70 bg-surface shadow-lg shadow-accent/10 ring-1 ring-accent/20",
                        )}
                      >
                        <button
                          type="button"
                          className="w-full text-left"
                          onClick={() => handleDeliveryExpandToggle(order.id)}
                        >
                          <div className="flex flex-col gap-3">
                              <div className="flex flex-wrap items-center justify-between gap-4">
                                <div className="space-y-1">
                                  <p className="text-base font-semibold text-text">
                                    Заказ {order.number ?? "без номера"}
                                  </p>
                                  <p className="text-xs text-text-muted">ID: {order.id}</p>
                                </div>
                                <div className="grid auto-cols-min grid-flow-col items-center gap-3 justify-end text-sm font-semibold text-text">
                                  <span
                                    className={cn(
                                      "flex-shrink-0 rounded-full border px-3 py-1 text-sm text-center whitespace-nowrap",
                                      deliveryStatusFilters.size && deliveryStatusFilters.has(order.status)
                                        ? "border-accent bg-accent/10 text-accent"
                                        : "border-border bg-surface text-text",
                                    )}
                                    style={{ width: "clamp(120px, 18vw, 140px)" }}
                                  >
                                    {statusLabel}
                                  </span>
                                  <span
                                    className="inline-flex flex-shrink-0 items-center gap-1 text-lg tabular-nums"
                                    style={{ width: "clamp(110px, 12vw, 130px)" }}
                                  >
                                    <BadgeDollarSign className="h-4 w-4 text-accent" />
                                    {sumFormatted}
                                  </span>
                                  <ChevronRight
                                    className={cn("h-4 w-4 text-accent transition-transform", isExpanded && "rotate-90")}
                                  />
                                </div>
                              </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-text-muted">
                              <span className="inline-flex min-w-[180px] items-center gap-2">
                                <CalendarClock className="h-4 w-4 text-accent" />
                                {created}
                              </span>
                              <span className="inline-flex min-w-[180px] items-center gap-2">
                                <ListOrdered className="h-4 w-4 text-accent" />
                                {visibleItems.length} позиций · {itemsTotalAmount} шт
                              </span>
                              <span className="inline-flex min-w-0 items-center gap-2">
                                <CreditCard className="h-4 w-4 text-accent" />
                                <span className="truncate">{paymentSummary}</span>
                              </span>
                            </div>
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="mt-4 space-y-5 text-sm text-text">
                            <div className="rounded-2xl border border-border/60 bg-surface p-4">
                              <p className="text-sm font-semibold text-text">Хронология заказа</p>
                              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                {timeline.map((entry) => (
                                  <div
                                    key={`${order.id}-${entry.key}`}
                                    className="flex items-start gap-3 rounded-xl border border-border/60 bg-surface-muted/60 px-3 py-2"
                                  >
                                    <entry.icon className="mt-0.5 h-4 w-4 text-accent" />
                                    <div>
                                      <p className="text-xs font-medium text-text-muted">{entry.label}</p>
                                      <p className="text-sm font-semibold text-text">{entry.value}</p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                              <DetailField label="ID заказа" value={order.id} icon={Fingerprint} />
                              <DetailField label="Номер заказа" value={order.number ?? "—"} icon={Hash} />
                              <DetailField label="Организация" value={order.organizationId ?? "—"} icon={Building2} />
                              <DetailField label="Терминальная группа" value={order.terminalGroupId ?? "—"} icon={Store} />
                              <DetailField label="Источник" value={sourceLabel} icon={Globe2} />
                              <DetailField label="Статус" value={statusLabel} icon={ListChecks} />
                              <DetailField label="Сумма" value={sumFormatted} icon={BadgeDollarSign} />
                              {cancelInfoDate ? (
                              <DetailField label="Отменён" value={cancelInfoDate} icon={XCircle} />
                              ) : null}
                            </div>

                            {showCustomerSection ? (
                              <div className="rounded-2xl border border-border/60 bg-surface">
                                <button
                                  type="button"
                                  className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-text"
                                  onClick={() => toggleCustomerDetails(order.id)}
                                >
                                  <div>
                                    <p>Клиент</p>
                                    {resolvedCustomerName && resolvedCustomerName !== "—" ? (
                                      <p className="text-xs font-normal text-text-muted">{resolvedCustomerName}</p>
                                    ) : null}
                                  </div>
                                  <ChevronRight
                                    className={cn(
                                      "h-4 w-4 text-accent transition-transform",
                                      isCustomerDetailsExpanded && "rotate-90",
                                    )}
                                  />
                                </button>
                                {isCustomerDetailsExpanded ? (
                                  <div className="border-t border-border/60 px-4 py-3">
                                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                      <DetailField label="Имя" value={resolvedCustomerName} icon={User} />
                                      <DetailField
                                        label="Телефон"
                                        value={phoneDisplay}
                                        icon={Phone}
                                        copyValue={customerPhone || undefined}
                                      />
                                      {order.phoneExtension ? (
                                        <DetailField label="Добавочный" value={order.phoneExtension} icon={Phone} />
                                      ) : null}
                                      <DetailField
                                        label="Email"
                                        value={customerEmail || "—"}
                                        icon={Mail}
                                        copyValue={customerEmail || undefined}
                                      />
                                      <DetailField
                                        label="Пол"
                                        value={translateCustomerGender(order.customer?.gender)}
                                        icon={User}
                                      />
                                      <DetailField label="Дата рождения" value={customerBirthdate} icon={CalendarClock} />
                                      <DetailField
                                        label="Чёрный список"
                                        value={customerBlacklistLabel}
                                        icon={ShieldAlert}
                                      />
                                      <DetailField
                                        label="Причина ЧС"
                                        value={customerBlacklistReason}
                                        icon={ShieldAlert}
                                      />
                                      <DetailField
                                        label="ID клиента"
                                        value={customerId || "—"}
                                        icon={Fingerprint}
                                        copyValue={customerId || undefined}
                                      />
                                    </div>
                                    {customerComment ? (
                                      <div className="mt-3 rounded-xl border border-border/60 bg-surface-muted/60 px-3 py-2 text-sm text-text">
                                        Комментарий: {customerComment}
                                      </div>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                            ) : null}

                            {order.payments?.length ? (
                              <div className="space-y-3">
                                <p className="text-sm font-semibold text-text">Оплаты</p>
                                <div className="space-y-3">
                                  {order.payments.map((payment, index) => {
                                    const flags = resolvePaymentFlags(payment);
                                    const fallbackPayment =
                                      payment.paymentType?.id && paymentTypesMap.get(payment.paymentType.id);
                                    const paymentName =
                                      payment.paymentType?.name ??
                                      fallbackPayment?.name ??
                                      fallbackPayment?.code ??
                                      payment.paymentType?.id ??
                                      "Тип оплаты";
                                    const paymentCode =
                                      payment.paymentType?.code ?? fallbackPayment?.code ?? "—";
                                    const paymentKind = translatePaymentKind(
                                      payment.paymentType?.kind ?? fallbackPayment?.paymentTypeKind ?? null,
                                    );
                                    return (
                                      <div
                                        key={`${order.id}-payment-${index}`}
                                        className="rounded-2xl border border-border/60 bg-surface px-4 py-3 text-sm"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                          <div>
                                            <p className="font-semibold">{paymentName}</p>
                                            <p className="text-xs text-text-muted">Код: {paymentCode}</p>
                                            <p className="text-xs text-text-muted">Тип: {paymentKind}</p>
                                          </div>
                                          <p className="text-base font-semibold">
                                            {currencyFormatter.format(payment.sum ?? 0)}
                                          </p>
                                        </div>
                                        {flags.length ? (
                                          <div className="mt-2 flex flex-wrap gap-2">
                                            {flags.map((flag) => (
                                              <span
                                                key={`${order.id}-payment-${index}-${flag}`}
                                                className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-text"
                                              >
                                                {flag}
                                              </span>
                                            ))}
                                          </div>
                                        ) : null}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}

                            {visibleItems.length ? (
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <p className="text-sm font-semibold text-text">Позиции</p>
                                  <span className="text-xs text-text-muted">
                                    {visibleItems.length} позиций · {itemsTotalAmount} шт
                                  </span>
                                </div>
                                <div className="space-y-3">
                                  {visibleItems.map((item, index) => {
                                    type CompoundComponent = NonNullable<DeliveryOrderItem["primaryComponent"]>;
                                    const isCompoundItem = item.type === "Compound";
                                    const primaryComponent = item.primaryComponent;
                                    const secondaryComponent = item.secondaryComponent;
                                    const compoundComponents: Array<{
                                      key: string;
                                      label: string;
                                      component: CompoundComponent;
                                    }> = isCompoundItem
                                      ? ([
                                          primaryComponent
                                            ? { key: "primary", label: "Основной компонент", component: primaryComponent }
                                            : null,
                                          secondaryComponent
                                            ? {
                                                key: "secondary",
                                                label: "Дополнительный компонент",
                                                component: secondaryComponent,
                                              }
                                            : null,
                                        ].filter(Boolean) as Array<{
                                          key: string;
                                          label: string;
                                          component: CompoundComponent;
                                        }>)
                                      : [];
                                    const modifiers = isCompoundItem
                                      ? [
                                          ...normalizeModifiers(item.commonModifiers),
                                          ...normalizeModifiers(primaryComponent?.modifiers),
                                          ...normalizeModifiers(secondaryComponent?.modifiers),
                                          ...normalizeModifiers(item.modifiers),
                                        ]
                                      : normalizeModifiers(item.modifiers);
                                    const hasModifiers = modifiers.length > 0;
                                    const itemKey = item.positionId ?? `${index}`;
                                    const isModifiersExpanded =
                                      (expandedItemModifiers[order.id]?.has(itemKey) ?? false) && hasModifiers;
                                    const componentNames = compoundComponents
                                      .map(({ component }) => component.product?.name)
                                      .filter((name): name is string => Boolean(name));
                                    const itemDisplayName = isCompoundItem
                                      ? `Комбо${
                                          componentNames.length
                                            ? ` · ${componentNames.join(" + ")}`
                                            : item.template?.name
                                              ? ` · ${item.template.name}`
                                              : ""
                                        }`
                                      : item.product?.name ?? `Позиция ${index + 1}`;
                                    const itemIdValue = isCompoundItem
                                      ? item.template?.id ??
                                        primaryComponent?.product?.id ??
                                        secondaryComponent?.product?.id ??
                                        item.positionId
                                      : item.product?.id ?? item.positionId;
                                    const unitPrice = isCompoundItem
                                      ? item.price ?? (primaryComponent?.price ?? 0) + (secondaryComponent?.price ?? 0)
                                      : item.price ?? 0;
                                    const totalPrice = isCompoundItem
                                      ? item.resultSum ??
                                        (primaryComponent?.cost ?? 0) + (secondaryComponent?.cost ?? 0)
                                      : item.resultSum ?? 0;

                                    return (
                                      <div
                                        key={`${order.id}-item-${index}`}
                                        className="space-y-3 rounded-2xl border border-border/60 bg-surface px-4 py-3 text-sm"
                                      >
                                        <div className="space-y-2">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <p className="text-base font-semibold">{itemDisplayName}</p>
                                            <span className="text-base font-semibold text-text">
                                              {currencyFormatter.format(totalPrice ?? 0)}
                                            </span>
                                          </div>
                                          <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
                                            {item.size?.name ? (
                                              <span className="rounded-full bg-surface-muted px-2 py-0.5">
                                                Размер: {item.size.name}
                                              </span>
                                              ) : null}
                                              {item.product?.code ? (
                                                <span className="rounded-full bg-surface-muted px-2 py-0.5">
                                                  Арт: {item.product.code}
                                                </span>
                                              ) : null}
                                              {translateOrderItemStatus(item.status) ? (
                                                <span className="rounded-full bg-surface-muted px-2 py-0.5">
                                                  Статус: {translateOrderItemStatus(item.status)}
                                                </span>
                                              ) : null}
                                              {translateOrderItemType(item.type) ? (
                                                <span className="rounded-full bg-surface-muted px-2 py-0.5">
                                                  Тип: {translateOrderItemType(item.type)}
                                                </span>
                                              ) : null}
                                            </div>
                                          {itemIdValue ? (
                                            <div className="flex items-center gap-2 text-xs text-text-muted">
                                              <span>ID: {itemIdValue}</span>
                                              <CopyButton
                                                value={itemIdValue}
                                                hideLabel
                                                className="h-7 w-7 rounded-full border border-border/60 bg-surface-muted text-xs font-semibold text-text"
                                              />
                                            </div>
                                          ) : null}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-4 text-sm text-text-muted">
                                          <span>Кол-во: {item.amount ?? 0}</span>
                                          <span>Цена: {currencyFormatter.format(unitPrice)}</span>
                                        </div>
                                        {isCompoundItem && compoundComponents.length ? (
                                          <div className="space-y-3 rounded-2xl bg-surface-muted/60 p-3">
                                            <p className="text-xs font-semibold text-text-muted">Состав комбо</p>
                                            {compoundComponents.map(({ key, label, component }, componentIndex) => {
                                              const componentId = component.product?.id;
                                              return (
                                                <div
                                                  key={`${order.id}-item-${index}-component-${key}-${componentIndex}`}
                                                  className="space-y-2 rounded-xl border border-border/60 bg-surface px-3 py-2"
                                                >
                                                  <div className="flex flex-wrap items-start justify-between gap-3">
                                                    <div>
                                                      <p className="font-semibold">
                                                        {component.product?.name ?? label}
                                                      </p>
                                                      <p className="text-xs text-text-muted">{label}</p>
                                                    </div>
                                                    <div className="text-right text-sm font-semibold">
                                                      {currencyFormatter.format(component.cost ?? 0)}
                                                      <p className="text-xs font-normal text-text-muted">
                                                        Цена: {currencyFormatter.format(component.price ?? 0)}
                                                      </p>
                                                    </div>
                                                  </div>
                                                  {componentId || component.product?.code ? (
                                                    <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
                                                      {componentId ? (
                                                        <>
                                                          <span>ID: {componentId}</span>
                                                          <CopyButton
                                                            value={componentId}
                                                            hideLabel
                                                            className="h-6 w-6 rounded-full border border-border/60 bg-surface-muted text-[10px] font-semibold text-text"
                                                          />
                                                        </>
                                                      ) : null}
                                                      {component.product?.code ? (
                                                        <span>Арт: {component.product.code}</span>
                                                      ) : null}
                                                    </div>
                                                  ) : null}
                                                </div>
                                              );
                                            })}
                                          </div>
                                        ) : null}
                                        {item.comment ? (
                                          <div className="rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-2 text-sm text-amber-900/90">
                                            Комментарий: {item.comment}
                                          </div>
                                        ) : null}
                                        {hasModifiers ? (
                                          <div className="rounded-2xl bg-surface-muted/60">
                                            <button
                                              type="button"
                                              className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-semibold text-text"
                                              onClick={() => toggleItemModifiers(order.id, itemKey)}
                                            >
                                              <span>Модификаторы ({modifiers.length})</span>
                                              <ChevronRight
                                                className={cn(
                                                  "h-4 w-4 text-accent transition-transform",
                                                  isModifiersExpanded && "rotate-90",
                                                )}
                                              />
                                            </button>
                                            {isModifiersExpanded ? (
                                              <ul className="space-y-2 border-t border-border/60 px-3 py-2">
                                                {modifiers.map((modifier, modifierIndex) => (
                                                  <li
                                                    key={`${order.id}-item-${index}-modifier-${
                                                      modifier.positionId ?? modifierIndex
                                                    }`}
                                                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface px-3 py-2 text-xs"
                                                  >
                                                    <div className="space-y-1">
                                                      <p className="font-medium">
                                                        {modifier.product?.name ?? `Модификатор ${modifierIndex + 1}`}
                                                      </p>
                                                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-text-muted">
                                                        <span>Кол-во: {modifier.amount ?? 0}</span>
                                                        {modifier.product?.code ? (
                                                          <span>Арт: {modifier.product.code}</span>
                                                        ) : null}
                                                      </div>
                                                      {modifier.product?.id || modifier.positionId ? (
                                                        <div className="flex items-center gap-2 text-[11px] text-text-muted">
                                                          <span>ID: {modifier.product?.id ?? modifier.positionId}</span>
                                                          <CopyButton
                                                            value={modifier.product?.id ?? modifier.positionId ?? ""}
                                                            hideLabel
                                                            className="h-6 w-6 rounded-full border border-border/60 bg-surface-muted text-[10px] font-semibold text-text"
                                                          />
                                                        </div>
                                                      ) : null}
                                                    </div>
                                                    <div className="text-right text-sm font-semibold">
                                                      {currencyFormatter.format(modifier.resultSum ?? 0)}
                                                      <p className="text-[11px] font-normal text-text-muted">
                                                        Цена: {currencyFormatter.format(modifier.price ?? 0)}
                                                      </p>
                                                    </div>
                                                  </li>
                                                ))}
                                              </ul>
                                            ) : null}
                                          </div>
                                        ) : null}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            </>
          )}
        </>
      )}
    </section>
  );
};

type PieSlice = {
  key: string;
  value: number;
  label: string;
  color: string;
  percent: number;
};

const PieChart = ({
  total,
  slices,
  centerLabel,
  emptyMessage,
  renderValue = (value: number) => value.toString(),
  valueSuffix,
  centerValueSuffix,
}: {
  total: number;
  slices: PieSlice[];
  centerLabel: string;
  emptyMessage: string;
  renderValue?: (value: number) => string;
  valueSuffix?: string;
  centerValueSuffix?: string;
}) => {
  const size = 220;
  const stroke = 18;
  const radius = size / 2 - stroke;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<{ slice: PieSlice; x: number; y: number } | null>(null);

  const handleHover = (slice: PieSlice | null, event?: React.MouseEvent) => {
    if (!slice || !event) {
      setHovered(null);
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setHovered({
      slice,
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  };

  return (
    <div
      ref={containerRef}
      className="grid gap-6 lg:grid-cols-[240px_1fr] lg:items-center"
      onMouseLeave={() => setHovered(null)}
    >
      <div className="relative mx-auto h-[240px] w-[240px]">
        <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#e5e7eb"
            strokeWidth={stroke}
          />
          {slices.map((slice) => {
            const dash = (slice.value / total) * circumference;
            const dashOffset = -cumulative;
            cumulative += dash;

            return (
              <circle
                key={slice.key}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={stroke}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
                pointerEvents="stroke"
                onMouseMove={(event) => handleHover(slice, event)}
                onMouseEnter={(event) => handleHover(slice, event)}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <p className="text-[11px] uppercase tracking-[0.35em] text-text-muted">{centerLabel}</p>
          <p className="text-3xl font-semibold text-text">
            {renderValue(total)}
            {centerValueSuffix ? ` ${centerValueSuffix}` : ""}
          </p>
        </div>
        {hovered && (
          <div
            className="pointer-events-none absolute z-10 rounded-xl border border-border/60 bg-surface px-3 py-2 text-xs shadow-xl whitespace-nowrap"
            style={{ left: hovered.x + 12, top: hovered.y - 8 }}
          >
            <p className="font-semibold text-text">{hovered.slice.label}</p>
            <p className="text-text-muted">
              {renderValue(hovered.slice.value)}
              {valueSuffix ? ` ${valueSuffix}` : ""} · {hovered.slice.percent.toFixed(1)}%
            </p>
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {slices.map((slice) => (
          <div
            key={slice.key}
            className="flex items-start gap-3 rounded-2xl border border-border/60 bg-surface-muted px-4 py-3"
          >
            <span
              className="mt-1 inline-block h-3 w-3 rounded-full"
              style={{ backgroundColor: slice.color }}
              aria-hidden
            />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-text">{slice.label}</p>
              <p className="text-xs text-text-muted">
                {renderValue(slice.value)}
                {valueSuffix ? ` ${valueSuffix}` : ""} · {slice.percent.toFixed(1)}%
              </p>
            </div>
          </div>
        ))}
        {!slices.length && <p className="text-sm text-text-muted">{emptyMessage}</p>}
      </div>
    </div>
  );
};

const SummaryTile = ({
  title,
  value,
  icon: Icon,
}: {
  title: string;
  value: string;
  icon?: ComponentType<{ className?: string }>;
}) => (
  <Card className="space-y-2 p-5">
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        {Icon && <Icon className="h-4 w-4 text-accent" aria-hidden="true" />}
        <p className="text-xs uppercase tracking-[0.35em] text-text-muted">{title}</p>
      </div>
    </div>
    <p className="text-3xl font-semibold text-text">{value}</p>
  </Card>
);

const DetailField = ({
  label,
  value,
  icon: Icon,
  copyValue,
}: {
  label: string;
  value: string;
  icon?: ComponentType<{ className?: string }>;
  copyValue?: string;
}) => (
  <div className="rounded-xl border border-border/60 bg-surface px-4 py-2">
    <p className="flex items-center gap-2 text-xs font-medium text-text-muted">
      {Icon && <Icon className="h-3.5 w-3.5 text-accent" />}
      <span>{label}</span>
    </p>
    <div className="mt-1 flex items-center gap-2">
      <p className="break-words text-base font-semibold text-text">{value || "—"}</p>
      {copyValue ? (
        <CopyButton
          value={copyValue}
          hideLabel
          className="h-6 w-6 rounded-full border border-border/60 bg-surface-muted text-[10px] font-semibold text-text"
        />
      ) : null}
    </div>
  </div>
);

const FilterDropdown = ({
  label,
  placeholder,
  options,
  selected,
  onToggle,
  onReset,
}: {
  label: string;
  placeholder: string;
  options: { value: string; label: string }[];
  selected: Set<string>;
  onToggle: (value: string) => void;
  onReset?: () => void;
}) => {
  const [open, setOpen] = useState(false);
  const hasSelection = selected.size > 0;

  return (
    <div className="relative">
      <p className="text-xs font-semibold uppercase tracking-[0.35em] text-text-muted">{label}</p>
      <button
        type="button"
        className={cn(
          "flex h-11 w-full items-center justify-between rounded-xl border border-border bg-surface-muted px-4 text-left text-sm text-text transition hover:border-accent focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
          open && "border-accent",
        )}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="truncate">{hasSelection ? `${selected.size} выбрано` : placeholder}</span>
        <ChevronRight className={cn("h-4 w-4 text-accent transition-transform", open && "rotate-90")} />
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-full min-w-[220px] rounded-2xl border border-border/60 bg-surface shadow-2xl">
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-2 text-xs text-text-muted">
            <span>Выберите значения</span>
            <button
              type="button"
              className="text-accent hover:underline"
              onClick={() => {
                onReset?.();
                setOpen(false);
              }}
            >
              Сбросить
            </button>
          </div>
          <div className="max-h-64 overflow-y-auto py-2">
            {options.length === 0 ? (
              <div className="px-4 py-2 text-sm text-text-muted">Нет доступных опций</div>
            ) : (
              options.map((option) => {
                const isActive = selected.has(option.value);
                return (
                  <label
                    key={option.value}
                    className="flex cursor-pointer items-center gap-2 px-4 py-2 text-sm text-text hover:bg-surface-highlight"
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-border bg-surface text-accent focus:ring-accent"
                      checked={isActive}
                      onChange={() => onToggle(option.value)}
                    />
                    <span className="truncate">{option.label}</span>
                  </label>
                );
              })
            )}
          </div>
          <div className="border-t border-border/60 px-4 py-2 text-right">
            <Button type="button" size="sm" variant="primary" onClick={() => setOpen(false)}>
              Готово
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
