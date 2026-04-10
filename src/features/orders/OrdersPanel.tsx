import { useEffect, useMemo, useState, useCallback } from "react";
import { toast } from "sonner";
import {
  Loader2,
  PackagePlus,
  UtensilsCrossed,
  Truck,
  Home,
  Plus,
  Minus,
  Trash2,
  RefreshCw,
  TestTube,
  ShoppingCart,
  Pencil,
  ChevronDown,
} from "lucide-react";
import type { MenuTreeNode, MenuSource } from "../external-menu/menu-utils";
import { normalizeNomenclature, normalizeExternalMenu } from "../external-menu/menu-utils";
import type {
  ChildModifierInfo,
  CreateDeliveryOrderRequest,
  DeliveryOrder,
  DeliveryStatus,
  DeliveryStatusForUpdate,
  ExternalMenuCategory,
  ExternalMenuItem,
  ExternalMenuModifierGroup,
  ExternalMenuResponse,
  GroupModifierInfo,
  NomenclatureProduct,
  NomenclatureResponse,
  OrderServiceType,
  OrderType,
  SimpleModifierInfo,
  RestaurantSection,
  RestaurantTable,
} from "../../lib/iiko/client";
import { useActiveApiKey } from "../api-keys/hooks";
import { useOrganizationStore } from "../../state/organization";
import { useOrganizationsQuery, useOrganizationOverviewQuery } from "../organizations/hooks";
import { useNomenclatureMutation, useExternalMenuMutation } from "../external-menu/hooks";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { SearchInput } from "../../components/ui/SearchInput";
import { Textarea } from "../../components/ui/Textarea";
import { cn } from "../../lib/utils";
import { showErrorToast, showSuccessToast } from "../../lib/toastStyles";
import {
  useRestaurantSectionsQuery,
  useCreateOrderMutation,
  useActiveDeliveriesQuery,
  useUpdateDeliveryStatusMutation,
  useCancelDeliveryMutation,
  monitorCommandStatus,
} from "./hooks";
import {
  toApiDateTime,
  toDateTimeLocalInput,
  formatIikoDateTime,
  formatDateToApi,
  deliveryStatusLabels,
  deliveryStatusesForUpdate,
  deliveryStatusOrder,
} from "../../lib/iiko/delivery-utils";

type ServiceMode = "delivery" | "hall";
type DeliveryMode = "courier" | "pickup";

type ProductModifierOption = {
  id: string;
  name: string;
  price?: number | null;
  required?: boolean;
  minAmount?: number | null;
  maxAmount?: number | null;
  defaultAmount?: number | null;
  groupId?: string;
  groupName?: string;
  productGroupId?: string | null;
};

type OrderProductMeta = {
  productId: string;
  source: MenuSource;
  name: string;
  description?: string;
  groupPath?: string[];
  article?: string | null;
  image?: string | null;
  basePrice?: number | null;
  sizes: Array<{ id?: string; name: string; price?: number | null }>;
  modifiers: ProductModifierOption[];
};

type BasketModifier = {
  id: string;
  name: string;
  amount: number;
  price?: number | null;
  productGroupId?: string | null;
};

type BasketItem = {
  uid: string;
  productId: string;
  source: MenuSource;
  name: string;
  sizeId?: string;
  sizeName?: string;
  basePrice: number;
  modifiers: BasketModifier[];
  quantity: number;
  comment?: string;
  meta: OrderProductMeta;
};

type ConfiguratorTarget = {
  meta: OrderProductMeta;
  editingItem?: BasketItem;
};

type TableOption = RestaurantTable & { sectionName?: string };

type OrderFieldKey =
  | "customerPhone"
  | "deliveryCity"
  | "deliveryStreet"
  | "deliveryHouse"
  | "deliveryTime"
  | "terminalGroup"
  | "paymentType"
  | "basket"
  | "table"
  | "guestsCount";

const cancelDeliveryStatus: DeliveryStatus = "Cancelled";
const selectableDeliveryStatuses: DeliveryStatus[] = [...deliveryStatusesForUpdate, cancelDeliveryStatus];

const isDeliveryStatusForUpdate = (status: DeliveryStatus): status is DeliveryStatusForUpdate =>
  deliveryStatusesForUpdate.includes(status as DeliveryStatusForUpdate);

const STATUS_TOAST_ID = "delivery-status";
const statusToastClass =
  "rounded-3xl border border-border/60 bg-surface/90 p-4 text-left text-sm text-text shadow-xl backdrop-blur";

const pushStatusToast = (message: string, description?: string) => {
  toast.dismiss(STATUS_TOAST_ID);
  toast.success(message, {
    id: STATUS_TOAST_ID,
    description,
    className: statusToastClass,
    duration: 3200,
  });
};

const formatMoney = (value?: number | null) => {
  if (value === undefined || value === null || Number.isNaN(value)) {
    return "—";
  }
  return new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
};

const createUid = () => {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2);
};

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const collectProductNodes = (nodes: MenuTreeNode[]): MenuTreeNode[] => {
  const result: MenuTreeNode[] = [];
  const walk = (list: MenuTreeNode[]) => {
    list.forEach((node) => {
      if (node.kind === "product") {
        result.push(node);
      }
      if (node.children?.length) {
        walk(node.children);
      }
    });
  };
  walk(nodes);
  return result;
};

const collectGroupProducts = (node: MenuTreeNode): MenuTreeNode[] => {
  const products: MenuTreeNode[] = [];
  const walk = (current: MenuTreeNode) => {
    if (current.kind === "product") {
      products.push(current);
      return;
    }
    current.children?.forEach(walk);
  };
  walk(node);
  return products;
};

const firstNumber = (values: Array<number | string | null | undefined>): number | null => {
  for (const value of values) {
    if (value === null || value === undefined) continue;
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim().length) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
};

const resolveExternalEntityId = (item: ExternalMenuItem, fallback: number) => {
  const value = item.id ?? item.itemId ?? item.sku ?? item.code;
  if (value === null || value === undefined) {
    return `item-${fallback}`;
  }
  return String(value);
};

const pickExternalCategories = (menu: ExternalMenuResponse): ExternalMenuCategory[] => {
  if (menu.itemGroups?.length) return menu.itemGroups;
  if (menu.itemCategories?.length) return menu.itemCategories;
  return [];
};

const buildSimpleModifierOption = (
  modifier: SimpleModifierInfo,
  productLookup: Map<string, NomenclatureProduct>,
  index: number,
): ProductModifierOption | null => {
  const modifierId = modifier.id ?? `simple-${index}`;
  const meta = modifier.id ? productLookup.get(modifier.id) : undefined;
  const price = meta?.sizePrices?.[0]?.price?.currentPrice ?? null;
  return {
    id: modifierId,
    name: meta?.name ?? `Модификатор ${index + 1}`,
    price,
    required: Boolean((modifier.required ?? false) && (modifier.minAmount ?? 0) > 0),
    minAmount: modifier.minAmount ?? 0,
    maxAmount: modifier.maxAmount ?? modifier.minAmount ?? 1,
    defaultAmount: modifier.defaultAmount ?? modifier.minAmount ?? 0,
  };
};

const buildGroupModifierOptions = (
  group: GroupModifierInfo,
  productLookup: Map<string, NomenclatureProduct>,
): ProductModifierOption[] => {
  const result: ProductModifierOption[] = [];
  (group.childModifiers ?? []).forEach((child: ChildModifierInfo, index) => {
    const modifierId = child.id ?? `${group.id ?? "group"}-${index}`;
    const meta = child.id ? productLookup.get(child.id) : undefined;
    const price = meta?.sizePrices?.[0]?.price?.currentPrice ?? null;
    result.push({
      id: modifierId,
      name: meta?.name ?? `Модификатор ${index + 1}`,
      price,
      required: Boolean((group.required ?? false) && (group.minAmount ?? 0) > 0),
      minAmount: child.minAmount ?? group.minAmount ?? 0,
      maxAmount: child.maxAmount ?? group.maxAmount ?? child.minAmount ?? 1,
      defaultAmount: child.defaultAmount ?? group.defaultAmount ?? child.minAmount ?? 0,
      groupId: group.id ?? undefined,
      groupName: group.id ?? undefined,
      productGroupId: group.id ?? undefined,
    });
  });
  return result;
};

const buildNomenclatureMeta = (nodes: MenuTreeNode[], payload: NomenclatureResponse) => {
  const productLookup = new Map<string, NomenclatureProduct>();
  (payload.products ?? []).forEach((product) => {
    productLookup.set(product.id, product);
  });

  const sizeLookup = new Map<string, string | null>();
  (payload.sizes ?? []).forEach((size) => {
    if (size.id) {
      sizeLookup.set(size.id, size.name ?? null);
    }
  });

  const metaMap = new Map<string, OrderProductMeta>();

  const walk = (list: MenuTreeNode[]) => {
    list.forEach((node) => {
      if (node.kind === "product" && node.entityId) {
        const product = productLookup.get(node.entityId);
        if (!product) return;

        const sizes =
          product.sizePrices?.map((entry, index) => {
            const id = entry.sizeId ?? undefined;
            const name = (id && sizeLookup.get(id)) || (entry.sizeId ? `Размер ${index + 1}` : "Стандарт");
            const priceCandidate = entry.price?.currentPrice ?? node.price ?? product.sizePrices?.[0]?.price?.currentPrice ?? null;
            return {
              id,
              name: name ?? `Размер ${index + 1}`,
              price: priceCandidate,
            };
          }) ?? [];

        const simpleModifiers =
          product.modifiers?.map((modifier, index) => buildSimpleModifierOption(modifier, productLookup, index)).filter(Boolean) ??
          [];
        const groupModifiers =
          product.groupModifiers?.flatMap((group) => buildGroupModifierOptions(group, productLookup)) ?? [];

        metaMap.set(node.treeId, {
          productId: product.id,
          source: "v1",
          name: node.name,
          description: product.description ?? node.description ?? undefined,
          groupPath: node.groupPath,
          article: product.code ?? node.article ?? undefined,
          image: node.image,
          basePrice: node.price ?? product.sizePrices?.[0]?.price?.currentPrice ?? null,
          sizes,
          modifiers: [...simpleModifiers, ...groupModifiers] as ProductModifierOption[],
        });
      }
      if (node.children?.length) {
        walk(node.children);
      }
    });
  };

  walk(nodes);
  return metaMap;
};

const buildExternalModifierOptions = (item: ExternalMenuItem): ProductModifierOption[] => {
  const groups: ExternalMenuModifierGroup[] = [];
  if (item.modifiers?.length) groups.push(...item.modifiers);
  if (item.groupModifiers?.length) groups.push(...item.groupModifiers);
  if (item.itemModifierGroups?.length) groups.push(...item.itemModifierGroups);
  (item.itemSizes ?? item.sizes ?? []).forEach((size) => {
    if ((size as ExternalMenuItem).itemModifierGroups?.length) {
      groups.push(...((size as ExternalMenuItem).itemModifierGroups ?? []));
    }
  });

  const result: ProductModifierOption[] = [];
  groups.forEach((group, groupIndex) => {
    const modifierItems = ((group as unknown as { items?: ExternalMenuItem[] })?.items ?? []) as ExternalMenuItem[];
    modifierItems.forEach((modifier, index) => {
      const modifierId =
        modifier.itemId ?? (modifier.id !== undefined && modifier.id !== null ? String(modifier.id) : `${groupIndex}-${index}`);
      result.push({
        id: modifierId,
        name: modifier.name ?? `Модификатор ${index + 1}`,
        price: firstNumber(
          [
            (modifier as { price?: number | string | null })?.price ?? null,
            ...(
              ((modifier as { prices?: Array<{ price?: number | null }> }).prices ?? []).map((entry) =>
                entry ? entry.price ?? null : null,
              )
            ),
          ].filter(Boolean),
        ),
        required: Boolean((group.required ?? false) && (group.minAmount ?? 0) > 0),
        minAmount: group.minAmount ?? 0,
        maxAmount: group.maxAmount ?? group.minAmount ?? 1,
        groupId: group.id ? String(group.id) : undefined,
        groupName: group.name ?? undefined,
      });
    });
  });

  return result;
};

const buildExternalMenuMeta = (nodes: MenuTreeNode[], menu: ExternalMenuResponse) => {
  const categories = pickExternalCategories(menu);
  const map = new Map<string, { item: ExternalMenuItem; groupPath: string[] }>();
  categories.forEach((category, index) => {
    const groupPath = [category.name ?? `Категория ${index + 1}`];
    (category.items ?? []).forEach((item, itemIndex) => {
      const entityId = resolveExternalEntityId(item, itemIndex);
      map.set(entityId, { item, groupPath });
    });
  });

  const metaMap = new Map<string, OrderProductMeta>();

  const walk = (list: MenuTreeNode[]) => {
    list.forEach((node) => {
      if (node.kind === "product" && node.entityId) {
        const entry = map.get(node.entityId);
        if (!entry) return;
        const { item, groupPath } = entry;
        const productId =
          (item.itemId && String(item.itemId)) || (item.id !== undefined && item.id !== null ? String(item.id) : node.entityId);

        const sizes = (item.itemSizes ?? item.sizes ?? []).map((size, sizeIndex) => {
          const id =
            (size && typeof size.id === "string" && size.id) ||
            (size && typeof (size as { sizeId?: string }).sizeId === "string" && (size as { sizeId?: string }).sizeId) ||
            undefined;
          const name = (size as { sizeName?: string | null })?.sizeName ?? `Размер ${sizeIndex + 1}`;
          const priceCandidate = firstNumber([
            (size as { price?: number | string | null })?.price ?? null,
            ...(((size as { prices?: Array<{ price?: number | null }> })?.prices ?? []).map((entry) =>
              entry ? entry.price ?? null : null,
            )),
          ]);
          return { id, name, price: priceCandidate };
        });

        metaMap.set(node.treeId, {
          productId,
          source: "v2",
          name: node.name,
          description: item.description ?? node.description ?? undefined,
          groupPath,
          article: item.sku ?? item.code ?? node.article ?? undefined,
          image: node.image,
          basePrice: node.price ?? firstNumber([item.sizePrices?.[0]?.price?.currentPrice ?? null]),
          sizes,
          modifiers: buildExternalModifierOptions(item),
        });
      }
      if (node.children?.length) {
        walk(node.children);
      }
    });
  };

  walk(nodes);
  return metaMap;
};

const flattenTables = (sections?: RestaurantSection[]): TableOption[] => {
  const entries: TableOption[] = [];
  sections?.forEach((section) => {
    (section.tables ?? []).forEach((table) => {
      entries.push({
        ...table,
        sectionName: section.name ?? undefined,
      });
    });
  });
  return entries;
};

const computeItemTotal = (item: BasketItem) => {
  const modifierSum = item.modifiers.reduce((acc, modifier) => acc + (modifier.price ?? 0) * modifier.amount, 0);
  const unitTotal = item.basePrice + modifierSum;
  return unitTotal * item.quantity;
};

const computeBasketTotal = (items: BasketItem[]) => items.reduce((acc, item) => acc + computeItemTotal(item), 0);

const requiredLabel = (label: string) => `${label} *`;

const resolveOrderTypeService = (orderType: OrderType) =>
  orderType.orderServiceType ?? orderType.serviceType ?? null;

const normalizeOptional = (value?: string | null) => {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length ? trimmed : undefined;
};

const buildModifierAmounts = (
  modifiers: ProductModifierOption[],
  existing?: BasketModifier[],
): Record<string, number> => {
  const existingMap = new Map<string, number>();
  existing?.forEach((modifier) => {
    existingMap.set(modifier.id, modifier.amount);
  });
  const result: Record<string, number> = {};
  modifiers.forEach((modifier) => {
    const value = existingMap.get(modifier.id);
    result[modifier.id] = value ?? modifier.defaultAmount ?? modifier.minAmount ?? 0;
  });
  return result;
};

export const OrdersPanel = () => {
  const activeKey = useActiveApiKey();
  const { selectedOrganizationId } = useOrganizationStore();
  const { data: organizations } = useOrganizationsQuery(activeKey?.apiLogin);
  const organization = organizations?.find((org) => org.id === selectedOrganizationId);

  const overviewQuery = useOrganizationOverviewQuery({
    apiLogin: activeKey?.apiLogin,
    organization,
    scope: "orders",
  });

  const overview = overviewQuery.data;
  const terminals = useMemo(() => overview?.terminals ?? [], [overview?.terminals]);
  const paymentTypes = useMemo(() => overview?.paymentTypes ?? [], [overview?.paymentTypes]);
  const orderTypes = overview?.orderTypes ?? [];
  const menus = useMemo(() => overview?.menus ?? [], [overview?.menus]);
  const priceCategories = useMemo(
    () => overview?.priceCategories ?? [],
    [overview?.priceCategories],
  );

  const [serviceMode, setServiceMode] = useState<ServiceMode>("delivery");
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("courier");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("+7");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerSurname, setCustomerSurname] = useState("");
  const [customerComment, setCustomerComment] = useState("");
  const [customerBirthdate, setCustomerBirthdate] = useState("");
  const [customerGender, setCustomerGender] = useState<"" | "NotSpecified" | "Male" | "Female">("");
  const [deliveryCity, setDeliveryCity] = useState("");
  const [deliveryStreet, setDeliveryStreet] = useState("");
  const [deliveryHouse, setDeliveryHouse] = useState("");
  const [deliveryApartment, setDeliveryApartment] = useState("");
  const [deliveryEntrance, setDeliveryEntrance] = useState("");
  const [deliveryFloor, setDeliveryFloor] = useState("");
  const [deliveryBuilding, setDeliveryBuilding] = useState("");
  const [deliveryDoorphone, setDeliveryDoorphone] = useState("");
  const [deliveryComment, setDeliveryComment] = useState("");
  const [deliveryCompleteBefore, setDeliveryCompleteBefore] = useState("");
  const [deliveryTimeError, setDeliveryTimeError] = useState<string | null>(null);
  const [deliveryMinDateInput, setDeliveryMinDateInput] = useState(() => toDateTimeLocalInput(new Date()));
  const [orderComment, setOrderComment] = useState("");
  const [tipSum, setTipSum] = useState("");
  const [paymentIsPrepay, setPaymentIsPrepay] = useState(false);
  const [paymentProcessedExternally, setPaymentProcessedExternally] = useState(false);
  const [paymentFiscalizedExternally, setPaymentFiscalizedExternally] = useState(false);
  const [guestsCount, setGuestsCount] = useState(1);
  const [selectedTableId, setSelectedTableId] = useState("");

  const [terminalGroupId, setTerminalGroupId] = useState("");
  const [paymentTypeId, setPaymentTypeId] = useState("");
  const [deliveryOrderTypeId, setDeliveryOrderTypeId] = useState("");
  const [pickupOrderTypeId, setPickupOrderTypeId] = useState("");
  const [hallOrderTypeId, setHallOrderTypeId] = useState("");

  const [menuSource, setMenuSource] = useState<MenuSource>("v1");
  const [selectedMenuId, setSelectedMenuId] = useState("");
  const [menuTree, setMenuTree] = useState<MenuTreeNode[]>([]);
  const [productMeta, setProductMeta] = useState<Map<string, OrderProductMeta>>(new Map());
  const [menuQuery, setMenuQuery] = useState("");
  const [menuError, setMenuError] = useState<string | null>(null);
  const [configTarget, setConfigTarget] = useState<ConfiguratorTarget | null>(null);

  const [basket, setBasket] = useState<BasketItem[]>([]);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const focusOrderField = useCallback((field: OrderFieldKey) => {
    if (typeof document === "undefined") return;
    const element =
      document.querySelector<HTMLElement>(`[data-order-field="${field}"]`) ??
      document.getElementById(`order-${field}`);
    if (!element) return;
    element.scrollIntoView({ behavior: "smooth", block: "center" });
    const focusable = element.matches("input,textarea,button,select,[tabindex]")
      ? element
      : element.querySelector<HTMLElement>("input,textarea,button,select,[tabindex]");
    focusable?.focus();
  }, []);

  useEffect(() => {
    setMenuTree([]);
    setProductMeta(new Map());
    setSelectedMenuId("");
    setBasket([]);
    setConfigTarget(null);
    setExpandedGroups({});
  }, [activeKey?.apiLogin, selectedOrganizationId]);

  useEffect(() => {
    const updateMinValue = () => setDeliveryMinDateInput(toDateTimeLocalInput(new Date()));
    updateMinValue();
    const interval = window.setInterval(updateMinValue, 60 * 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!deliveryCompleteBefore) {
      setDeliveryTimeError(null);
      return;
    }
    const parsed = new Date(deliveryCompleteBefore);
    if (Number.isNaN(parsed.getTime())) {
      setDeliveryTimeError("Некорректный формат времени");
      return;
    }
    if (parsed.getTime() < Date.now()) {
      setDeliveryTimeError("Нельзя выбрать прошедшее время");
    } else {
      setDeliveryTimeError(null);
    }
  }, [deliveryCompleteBefore, deliveryMinDateInput]);

  const nomenclatureMutation = useNomenclatureMutation(activeKey?.apiLogin);
  const externalMenuMutation = useExternalMenuMutation(activeKey?.apiLogin);
  const createOrderMutation = useCreateOrderMutation(activeKey?.apiLogin);
  const sectionsQuery = useRestaurantSectionsQuery({
    apiLogin: activeKey?.apiLogin,
    terminalGroupId,
  });
  const activeDeliveriesQuery = useActiveDeliveriesQuery({
    apiLogin: activeKey?.apiLogin,
    organizationId: organization?.id,
    enabled: false,
  });
  const updateDeliveryStatusMutation = useUpdateDeliveryStatusMutation(activeKey?.apiLogin);
  const cancelDeliveryMutation = useCancelDeliveryMutation(activeKey?.apiLogin);
  const activeDeliveries = activeDeliveriesQuery.data ?? [];
  const [deliveryStatusDrafts, setDeliveryStatusDrafts] = useState<Record<string, DeliveryStatus>>({});
  const [expandedDeliveriesState, setExpandedDeliveriesState] = useState<Record<string, boolean>>({});
  const [cancelComments, setCancelComments] = useState<Record<string, string>>({});
  const [savingDeliveryId, setSavingDeliveryId] = useState<string | null>(null);
  const [deliverySearch, setDeliverySearch] = useState("");
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState<DeliveryStatus | "">("");
  const [deliveryPaymentFilter, setDeliveryPaymentFilter] = useState<string>("");
  const [deliverySourceFilter, setDeliverySourceFilter] = useState<string>("");
  const deliverySourceOptions = useMemo(() => {
    const unique = Array.from(new Set(activeDeliveries.map((item) => item.sourceKey).filter(Boolean)));
    return unique as string[];
  }, [activeDeliveries]);

  const filteredDeliveries = useMemo(() => {
    const search = deliverySearch.trim().toLowerCase();
    return activeDeliveries.filter((delivery) => {
      if (deliveryStatusFilter && delivery.status !== deliveryStatusFilter) return false;
      if (deliveryPaymentFilter) {
        const hasPayment = delivery.payments?.some((payment) => payment.paymentType?.id === deliveryPaymentFilter);
        if (!hasPayment) return false;
      }
      if (deliverySourceFilter === MANUAL_SOURCE_VALUE && delivery.sourceKey) return false;
      if (deliverySourceFilter && deliverySourceFilter !== MANUAL_SOURCE_VALUE && delivery.sourceKey !== deliverySourceFilter)
        return false;
      if (!search) return true;
      const haystacks = [
        delivery.number ? String(delivery.number) : "",
        delivery.customer?.name ?? "",
        delivery.customer?.phone ?? "",
        delivery.phone ?? "",
        delivery.status ?? "",
        delivery.sourceKey ?? "",
      ];
      return haystacks.some((value) => value.toLowerCase().includes(search));
    });
  }, [activeDeliveries, deliverySearch, deliveryPaymentFilter, deliverySourceFilter, deliveryStatusFilter]);
  useEffect(() => {
    const deliveries = activeDeliveriesQuery.data ?? [];
    setDeliveryStatusDrafts((prev) => {
      const next: Record<string, DeliveryStatus> = {};
      deliveries.forEach((delivery) => {
        const existing = prev[delivery.id];
        next[delivery.id] = existing ?? delivery.status;
      });
      return next;
    });
    setCancelComments((prev) => {
      const next: Record<string, string> = {};
      deliveries.forEach((delivery) => {
        next[delivery.id] = prev[delivery.id] ?? "";
      });
      return next;
    });
  }, [activeDeliveriesQuery.data]);

  useEffect(() => {
    if (!terminalGroupId && terminals.length) {
      setTerminalGroupId(terminals[0].id);
    }
  }, [terminals, terminalGroupId]);

  useEffect(() => {
    if (!paymentTypeId && paymentTypes.length) {
      setPaymentTypeId(paymentTypes[0].id ?? "");
    }
  }, [paymentTypes, paymentTypeId]);

  const deliveryOrderTypes = orderTypes.filter(
    (type) => resolveOrderTypeService(type) === "DeliveryByCourier",
  );
  const pickupOrderTypes = orderTypes.filter(
    (type) => resolveOrderTypeService(type) === "DeliveryPickUp",
  );
  const hallOrderTypes = orderTypes.filter((type) => resolveOrderTypeService(type) === "Common");

  useEffect(() => {
    if (!deliveryOrderTypeId && deliveryOrderTypes.length) {
      setDeliveryOrderTypeId(deliveryOrderTypes[0].id);
    }
  }, [deliveryOrderTypes, deliveryOrderTypeId]);

  useEffect(() => {
    if (!pickupOrderTypeId && pickupOrderTypes.length) {
      setPickupOrderTypeId(pickupOrderTypes[0].id);
    }
  }, [pickupOrderTypes, pickupOrderTypeId]);

  useEffect(() => {
    if (!hallOrderTypeId && hallOrderTypes.length) {
      setHallOrderTypeId(hallOrderTypes[0].id);
    }
  }, [hallOrderTypes, hallOrderTypeId]);

  useEffect(() => {
    if (!selectedMenuId && menus.length) {
      setSelectedMenuId(menus[0].id);
    }
  }, [menus, selectedMenuId]);

  useEffect(() => {
    if (sectionsQuery.data && sectionsQuery.data.length && !selectedTableId) {
      const entries = flattenTables(sectionsQuery.data);
      if (entries.length) {
        setSelectedTableId(entries[0].id);
      }
    }
  }, [sectionsQuery.data, selectedTableId]);

  const productNodes = useMemo(() => collectProductNodes(menuTree), [menuTree]);
  const filteredProducts = useMemo(() => {
    const query = menuQuery.trim().toLowerCase();
    if (!query) return productNodes;
    return productNodes.filter((node) => {
      const haystack = [node.name, node.description ?? "", node.groupPath?.join(" / ") ?? ""].join(" ").toLowerCase();
      return haystack.includes(query);
    });
  }, [productNodes, menuQuery]);

  const tables = useMemo(() => flattenTables(sectionsQuery.data), [sectionsQuery.data]);
  const selectedTable = tables.find((table) => table.id === selectedTableId);
  const groupedMenu = useMemo(() => {
    return menuTree
      .filter((node) => node.kind === "group")
      .map((group) => ({
        group,
        products: collectGroupProducts(group),
      }));
  }, [menuTree]);
  const hasMenuQuery = Boolean(menuQuery.trim());

  const resolvedPriceCategoryId = useMemo(() => {
    if (menuSource !== "v2") {
      return "";
    }
    const selectedMenu = menus.find((menu) => menu.id === selectedMenuId);
    return selectedMenu?.priceCategoryId ?? priceCategories[0]?.id ?? "";
  }, [menuSource, menus, selectedMenuId, priceCategories]);

  useEffect(() => {
    setExpandedGroups((prev) => {
      const next: Record<string, boolean> = {};
      groupedMenu.forEach((panel, index) => {
        next[panel.group.treeId] = prev[panel.group.treeId] ?? index === 0;
      });
      return next;
    });
  }, [groupedMenu]);

  const orderServiceType: OrderServiceType =
    serviceMode === "delivery" ? (deliveryMode === "courier" ? "DeliveryByCourier" : "DeliveryPickUp") : "Common";

  const activeOrderTypeId =
    serviceMode === "delivery"
      ? deliveryMode === "courier"
        ? deliveryOrderTypeId
        : pickupOrderTypeId
      : hallOrderTypeId;

  const paymentType = paymentTypes.find((type) => type.id === paymentTypeId);
  const basketTotal = computeBasketTotal(basket);

  const handleLoadMenu = async () => {
    if (!organization) return;
    if (menuSource === "v2" && !selectedMenuId) {
      showErrorToast("Выберите внешнее меню");
      return;
    }
    setMenuError(null);
    try {
      if (menuSource === "v1") {
        const response = await nomenclatureMutation.mutateAsync({
          organizationId: organization.id,
          startRevision: 0,
        });
        const tree = normalizeNomenclature(response);
        setMenuTree(tree);
        setProductMeta(buildNomenclatureMeta(tree, response));
      } else {
        const response = await externalMenuMutation.mutateAsync({
          organizationId: organization.id,
          externalMenuId: selectedMenuId,
          priceCategoryId: resolvedPriceCategoryId || undefined,
          version: 2,
        });
        const tree = normalizeExternalMenu(response);
        setMenuTree(tree);
        setProductMeta(buildExternalMenuMeta(tree, response));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setMenuError(message);
      showErrorToast("Не удалось загрузить меню", message);
    }
  };

  const handleAddProduct = (node: MenuTreeNode) => {
    const meta = productMeta.get(node.treeId);
    if (!meta) {
      showErrorToast("Невозможно добавить позицию: нет данных");
      return;
    }
    setConfigTarget({ meta });
  };

  const handleEditItem = (item: BasketItem) => {
    setConfigTarget({ meta: item.meta, editingItem: item });
  };

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleConfiguratorConfirm = (payload: {
    basePrice: number;
    sizeId?: string;
    sizeName?: string;
    comment?: string;
    quantity: number;
    modifiers: BasketModifier[];
  }) => {
    if (!configTarget) return;
    const { meta, editingItem } = configTarget;
    const nextItem: BasketItem = {
      uid: editingItem?.uid ?? createUid(),
      productId: meta.productId,
      source: meta.source,
      name: meta.name,
      sizeId: payload.sizeId,
      sizeName: payload.sizeName,
      basePrice: payload.basePrice,
      modifiers: payload.modifiers,
      quantity: payload.quantity,
      comment: payload.comment,
      meta,
    };

    if (editingItem) {
      setBasket((prev) => prev.map((item) => (item.uid === editingItem.uid ? nextItem : item)));
    } else {
      setBasket((prev) => [...prev, nextItem]);
    }
    setConfigTarget(null);
  };

  const handleUpdateItemQuantity = (uid: string, next: number) => {
    setBasket((prev) =>
      prev.map((item) => {
        if (item.uid !== uid) return item;
        return { ...item, quantity: Math.max(1, next) };
      }),
    );
  };

  const handleUpdateItemComment = (uid: string, comment: string) => {
    setBasket((prev) =>
      prev.map((item) => {
        if (item.uid !== uid) return item;
        return { ...item, comment };
      }),
    );
  };

  const handleRemoveItem = (uid: string) => {
    setBasket((prev) => prev.filter((item) => item.uid !== uid));
  };

  const handleClearBasket = () => {
    setBasket([]);
  };

  const trackDeliveryCommand = useCallback(
    (params: {
      correlationId?: string;
      successTitle: string;
      successDescription?: string;
      pendingTitle?: string;
      pendingDescription?: string;
    }) => {
      if (!organization?.id || !activeKey?.apiLogin || !params.correlationId) {
        return;
      }
      void monitorCommandStatus({
        apiLogin: activeKey.apiLogin,
        organizationId: organization.id,
        correlationId: params.correlationId,
      })
        .then((result) => {
          toast.dismiss();
          if (result === "success") {
            pushStatusToast(params.successTitle, params.successDescription);
          } else if (result === "pending") {
            pushStatusToast(params.pendingTitle ?? "Запрос отправлен", params.pendingDescription);
          }
        })
        .catch((error) => {
          toast.dismiss();
          const message = error instanceof Error ? error.message : String(error);
          console.error("[DeliveryStatus] command error", error);
          showErrorToast("Команда iiko завершилась с ошибкой", message);
        });
    },
    [activeKey?.apiLogin, organization?.id],
  );

  const handleSaveDeliveryStatus = async (delivery: DeliveryOrder) => {
    if (!organization || !activeKey?.apiLogin) {
      showErrorToast("Нет организации или активного API ключа");
      return;
    }
    const draftStatus = deliveryStatusDrafts[delivery.id];
    if (!draftStatus || draftStatus === delivery.status) {
      return;
    }
    try {
      setSavingDeliveryId(delivery.id);
      toast.dismiss();
      if (draftStatus === "Cancelled") {
        const response = await cancelDeliveryMutation.mutateAsync({
          organizationId: organization.id,
          orderId: delivery.orderId ?? delivery.id,
          cancelComment: cancelComments[delivery.id]?.trim() || undefined,
        });
        pushStatusToast("Запрос отправлен", "Пробуем отменить заказ…");
        trackDeliveryCommand({
          correlationId: response?.correlationId,
          successTitle: "Заказ отменён",
          pendingTitle: "Отмена выполняется",
          pendingDescription: "iiko ещё обрабатывает команду, обновите список через несколько секунд.",
        });
      } else if (isDeliveryStatusForUpdate(draftStatus)) {
        const response = await updateDeliveryStatusMutation.mutateAsync({
          organizationId: organization.id,
          orderId: delivery.orderId ?? delivery.id,
          deliveryStatus: draftStatus,
          deliveryDate: draftStatus === "Delivered" ? formatDateToApi(new Date()) : undefined,
        });
        pushStatusToast("Запрос отправлен", "Обновляем статус заказа…");
        trackDeliveryCommand({
          correlationId: response?.correlationId,
          successTitle: "Статус обновлён",
          successDescription: deliveryStatusLabels[draftStatus] ?? undefined,
          pendingTitle: "Команда выполняется",
          pendingDescription: "Статус будет обновлён после подтверждения iiko.",
        });
      } else {
        showErrorToast(
          "Некорректный статус",
          "API iiko разрешает менять статус только на «Ожидает выдачи», «В пути» или «Доставлен».",
        );
        return;
      }
      setTimeout(() => {
        activeDeliveriesQuery.refetch();
      }, 2000);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[DeliveryStatus] failed", error);
      showErrorToast("Не удалось обновить статус", message);
    } finally {
      setSavingDeliveryId(null);
    }
  };

  const handleFillTestData = () => {
    if (serviceMode === "delivery") {
      setCustomerName("Тестовый клиент");
      setCustomerPhone("+79990000000");
      setCustomerEmail("test@example.com");
      setDeliveryCity("Москва");
      setDeliveryStreet("Тестовая");
      setDeliveryHouse("1");
      setDeliveryApartment("1");
      setDeliveryEntrance("1");
      setDeliveryFloor("2");
      setDeliveryComment("ТЕСТ! НЕ ГОТОВИТЬ! ТЕСТ!");
      setDeliveryCompleteBefore(toDateTimeLocalInput(new Date(Date.now() + 60 * 60 * 1000)));
      setOrderComment("ТЕСТ! НЕ ГОТОВИТЬ! ТЕСТ!");
    } else {
      setCustomerName("Гость");
      setCustomerPhone("+79990000003");
      setGuestsCount(2);
      if (tables.length) {
        const random = tables[Math.floor(Math.random() * tables.length)];
        setSelectedTableId(random.id);
        setOrderComment(`ТЕСТ! НЕ ГОТОВИТЬ! ТЕСТ! Стол ${random.name ?? random.number ?? ""}`);
      } else {
        setOrderComment("ТЕСТ! НЕ ГОТОВИТЬ! ТЕСТ!");
      }
    }
  };

  const toggleActiveDeliveryExpand = (id: string) => {
    setExpandedDeliveriesState((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const isDeliveryTimeBlocked = serviceMode === "delivery" && Boolean(deliveryTimeError);

  const handleCreateOrder = async () => {
    const trimmedPhone = customerPhone.trim();
    if (!activeKey || !organization) {
      showErrorToast("Нет активного API ключа или организации");
      return;
    }
    if (!terminalGroupId) {
      showErrorToast("Выберите терминальную группу");
      focusOrderField("terminalGroup");
      return;
    }
    if (!paymentTypeId) {
      showErrorToast("Укажите тип оплаты");
      focusOrderField("paymentType");
      return;
    }
    if (!basket.length) {
      showErrorToast("Корзина пуста");
      focusOrderField("basket");
      return;
    }
    if (!activeOrderTypeId) {
      showErrorToast("Укажите тип заказа");
      return;
    }
    if (trimmedPhone.length < 4) {
      showErrorToast("Укажите телефон клиента", "Номер должен содержать не менее 4 символов.");
      focusOrderField("customerPhone");
      return;
    }
    if (serviceMode === "hall" && !selectedTableId) {
      showErrorToast("Выберите стол для гостей");
      focusOrderField("table");
      return;
    }
    if (serviceMode === "delivery") {
      if (deliveryMode === "courier") {
        if (!deliveryCity.trim()) {
          showErrorToast("Укажите город доставки");
          focusOrderField("deliveryCity");
          return;
        }
        if (!deliveryStreet.trim()) {
          showErrorToast("Укажите улицу доставки");
          focusOrderField("deliveryStreet");
          return;
        }
        if (!deliveryHouse.trim()) {
          showErrorToast("Укажите дом доставки");
          focusOrderField("deliveryHouse");
          return;
        }
      }
      if (isDeliveryTimeBlocked) {
        showErrorToast("Проверьте время доставки", deliveryTimeError ?? undefined);
        focusOrderField("deliveryTime");
        return;
      }
    } else if (guestsCount < 1) {
      showErrorToast("Количество гостей должно быть больше 0");
      focusOrderField("guestsCount");
      return;
    }

    const completeBeforeValue =
      serviceMode === "delivery" && deliveryCompleteBefore && !deliveryTimeError
        ? toApiDateTime(deliveryCompleteBefore)
        : undefined;

    const itemsPayload = basket.map((item) => ({
      type: "Product" as const,
      productId: item.productId,
      amount: item.quantity,
      price: item.basePrice,
      productSizeId: item.sizeId,
      comment: item.comment,
      modifiers:
        item.modifiers.length > 0
          ? item.modifiers.map((modifier) => ({
              productId: modifier.id,
              amount: modifier.amount * item.quantity,
              price: modifier.price ?? 0,
              productGroupId: modifier.productGroupId ?? undefined,
            }))
          : undefined,
    }));

    const normalizedTipInput = tipSum.trim();
    let tipsPayload: Array<{ sum: number }> | undefined;
    if (normalizedTipInput) {
      const tipValue = Number(normalizedTipInput);
      if (!Number.isFinite(tipValue)) {
        showErrorToast("Некорректная сумма чаевых", "Используйте число, например 100 или 99.5");
        return;
      }
      tipsPayload = [{ sum: tipValue }];
    }

    const normalizedDeliveryCity = normalizeOptional(deliveryCity);
    const normalizedDeliveryStreet = normalizeOptional(deliveryStreet);
    const normalizedDeliveryHouse = deliveryHouse.trim();
    const courierAddress =
      serviceMode === "delivery" && deliveryMode === "courier"
        ? {
            type: "legacy" as const,
            street: {
              name: normalizedDeliveryStreet,
              city: normalizedDeliveryCity,
            },
            house: normalizedDeliveryHouse,
            building: normalizeOptional(deliveryBuilding),
            flat: normalizeOptional(deliveryApartment),
            entrance: normalizeOptional(deliveryEntrance),
            floor: normalizeOptional(deliveryFloor),
            doorphone: normalizeOptional(deliveryDoorphone),
          }
        : undefined;

    const customerBirthdateValue = customerBirthdate ? toApiDateTime(customerBirthdate) : undefined;

    const customerPayload = {
      name: customerName || undefined,
      surname: normalizeOptional(customerSurname),
      phone: customerPhone || undefined,
      email: customerEmail || undefined,
      comment: normalizeOptional(customerComment),
      birthdate: customerBirthdateValue,
      gender: customerGender || undefined,
    };

    const externalDataEntries: Array<{ key: string; value: string }> = [];
    if (serviceMode === "hall" && selectedTable) {
      externalDataEntries.push(
        { key: "tableId", value: selectedTable.id },
        { key: "tableName", value: selectedTable.name ?? `Стол ${selectedTable.number ?? ""}` },
      );
    }

    const orderPayload: CreateDeliveryOrderRequest["order"] = {
      phone: customerPhone,
      customer: customerPayload,
      comment: normalizeOptional(orderComment),
      deliveryPoint: courierAddress
        ? {
            address: courierAddress,
            comment: normalizeOptional(deliveryComment),
          }
        : undefined,
      guests: serviceMode === "hall" ? { count: Math.max(1, guestsCount) } : undefined,
      completeBefore: completeBeforeValue,
      externalData: externalDataEntries.length ? externalDataEntries : undefined,
      sourceKey: menuSource === "v1" ? "iikoOffice" : "iikoWeb",
      priceCategoryId: resolvedPriceCategoryId || undefined,
      items: itemsPayload,
      payments: paymentTypeId
        ? [
            {
              paymentTypeId,
              paymentTypeKind: paymentType?.paymentTypeKind ?? "Cash",
              sum: basketTotal,
              isPrepay: paymentIsPrepay,
              isProcessedExternally: paymentProcessedExternally,
              isFiscalizedExternally: paymentFiscalizedExternally,
            },
          ]
        : undefined,
      tips: tipsPayload,
    };

    if (activeOrderTypeId) {
      orderPayload.orderTypeId = activeOrderTypeId;
    } else {
      orderPayload.orderServiceType = orderServiceType;
    }

    const payload: CreateDeliveryOrderRequest = {
      organizationId: organization.id,
      terminalGroupId,
      order: orderPayload,
    };

    try {
      const response = await createOrderMutation.mutateAsync(payload);
      const orderId = response.orderInfo.order?.id ?? response.orderInfo.id ?? response.correlationId;
      showSuccessToast("Заказ создан", orderId ? `ID: ${orderId}` : undefined);
      setBasket([]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      showErrorToast("Не удалось создать заказ", message);
    }
  };

  if (!activeKey) {
    return (
      <Card className="text-sm text-text-muted">
        Активируйте API ключ, чтобы создавать заказы.
      </Card>
    );
  }

  if (!selectedOrganizationId || !organization) {
    return (
      <Card className="text-sm text-text-muted">
        Выберите организацию слева, чтобы открыть работу с заказами.
      </Card>
    );
  }

  if (overviewQuery.isLoading || !overview) {
    return (
      <Card className="flex items-center gap-2 text-sm text-text-muted">
        <Loader2 className="h-4 w-4 animate-spin" />
        Загружаем данные организации...
      </Card>
    );
  }

  return (
    <section className="space-y-8">
      <header className="space-y-3">
        <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Рабочее место</p>
        <div>
          <h2 className="text-2xl font-semibold text-text">Заказы</h2>
          <p className="text-sm text-text-muted">Соберите заказ из меню и отправьте его напрямую в iiko.</p>
        </div>
      </header>

      {/* service mode block */}
          <Card className="space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Тип заказа *</p>
            <div className="inline-flex rounded-full border border-border/60 bg-surface-highlight/40 p-1">
              <button
                type="button"
                className={cn(
                  "flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition",
                  serviceMode === "delivery" ? "bg-accent text-white shadow-glow" : "text-text-muted hover:text-text",
                )}
                onClick={() => setServiceMode("delivery")}
              >
                <Truck className="h-3.5 w-3.5" />
                Доставка / Самовывоз
              </button>
              <button
                type="button"
                className={cn(
                  "flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition",
                  serviceMode === "hall" ? "bg-accent text-white shadow-glow" : "text-text-muted hover:text-text",
                )}
                onClick={() => setServiceMode("hall")}
              >
                <UtensilsCrossed className="h-3.5 w-3.5" />
                В зале
              </button>
            </div>
          </div>
          <Button type="button" variant="secondary" size="sm" className="inline-flex items-center gap-2" onClick={handleFillTestData}>
            <TestTube className="h-4 w-4" />
            Заполнение для тестового заказа
          </Button>
        </div>

        {serviceMode === "delivery" ? (
          <div className="space-y-4 rounded-2xl border border-border/60 bg-surface-muted/40 p-4">
            <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Тип доставки</p>
            <div className="inline-flex gap-2 rounded-full border border-border/60 bg-surface-highlight/60 p-1">
              <button
                type="button"
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold",
                  deliveryMode === "courier" ? "bg-accent text-white" : "text-text-muted hover:text-text",
                )}
                onClick={() => setDeliveryMode("courier")}
              >
                <Truck className="h-3.5 w-3.5" />
                Курьером
              </button>
              <button
                type="button"
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold",
                  deliveryMode === "pickup" ? "bg-accent text-white" : "text-text-muted hover:text-text",
                )}
                onClick={() => setDeliveryMode("pickup")}
              >
                <Home className="h-3.5 w-3.5" />
                Самовывоз
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Input label="Имя клиента" value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
              <Input label="Фамилия клиента" value={customerSurname} onChange={(event) => setCustomerSurname(event.target.value)} />
              <Input
                id="order-customer-phone"
                data-order-field="customerPhone"
                label={requiredLabel("Телефон")}
                value={customerPhone}
                onChange={(event) => setCustomerPhone(event.target.value)}
                placeholder="+7..."
              />
              <Input label="Email" value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} type="email" />
              <Input
                label="Комментарий о клиенте"
                value={customerComment}
                onChange={(event) => setCustomerComment(event.target.value)}
                placeholder="Например: Важно перезвонить"
              />
              <Input
                label="Комментарий к месту"
                value={deliveryComment}
                onChange={(event) => setDeliveryComment(event.target.value)}
                placeholder="Домофон, подъезд"
              />
              <Input
                label="Дата рождения"
                type="datetime-local"
                value={customerBirthdate}
                onChange={(event) => setCustomerBirthdate(event.target.value)}
              />
              <Select
                label="Пол"
                options={[
                  { value: "", label: "Не указан" },
                  { value: "Male", label: "Мужской" },
                  { value: "Female", label: "Женский" },
                ]}
                value={customerGender}
                onChange={(value) => setCustomerGender((value as "" | "Male" | "Female" | "NotSpecified") ?? "")}
              />
              <div className="space-y-1 md:col-span-2">
                <Input
                  id="order-delivery-time"
                  data-order-field="deliveryTime"
                  label="Время доставки"
                  type="datetime-local"
                  value={deliveryCompleteBefore}
                  min={deliveryMinDateInput}
                  step={60}
                  onChange={(event) => setDeliveryCompleteBefore(event.target.value)}
                  hint={!deliveryTimeError ? "Оставьте пустым для срочной доставки" : undefined}
                />
                {deliveryTimeError && <p className="text-xs text-destructive">{deliveryTimeError}</p>}
              </div>
            </div>

            {deliveryMode === "courier" && (
              <div className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <Input
                    id="order-delivery-city"
                    data-order-field="deliveryCity"
                    label={requiredLabel("Город")}
                    value={deliveryCity}
                    onChange={(event) => setDeliveryCity(event.target.value)}
                  />
                  <Input
                    id="order-delivery-street"
                    data-order-field="deliveryStreet"
                    label={requiredLabel("Улица")}
                    value={deliveryStreet}
                    onChange={(event) => setDeliveryStreet(event.target.value)}
                  />
                  <Input
                    id="order-delivery-house"
                    data-order-field="deliveryHouse"
                    label={requiredLabel("Дом")}
                    value={deliveryHouse}
                    onChange={(event) => setDeliveryHouse(event.target.value)}
                  />
                  <Input label="Корпус / строение" value={deliveryBuilding} onChange={(event) => setDeliveryBuilding(event.target.value)} />
                  <Input label="Квартира" value={deliveryApartment} onChange={(event) => setDeliveryApartment(event.target.value)} />
                  <Input label="Подъезд" value={deliveryEntrance} onChange={(event) => setDeliveryEntrance(event.target.value)} />
                  <Input label="Этаж" value={deliveryFloor} onChange={(event) => setDeliveryFloor(event.target.value)} />
                  <Input label="Домофон" value={deliveryDoorphone} onChange={(event) => setDeliveryDoorphone(event.target.value)} />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Имя гостя" value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
            <Input label="Фамилия гостя" value={customerSurname} onChange={(event) => setCustomerSurname(event.target.value)} />
            <Input
              id="order-customer-phone"
              data-order-field="customerPhone"
              label={requiredLabel("Телефон")}
              value={customerPhone}
              onChange={(event) => setCustomerPhone(event.target.value)}
            />
            <Input label="Email" value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} type="email" />
            <Input
              label="Комментарий о клиенте"
              value={customerComment}
              onChange={(event) => setCustomerComment(event.target.value)}
              placeholder="Например: Важно перезвонить"
            />
            <Input
              label="Дата рождения"
              type="datetime-local"
              value={customerBirthdate}
              onChange={(event) => setCustomerBirthdate(event.target.value)}
            />
            <Select
              label="Пол"
              options={[
                { value: "", label: "Не указан" },
                { value: "Male", label: "Мужской" },
                { value: "Female", label: "Женский" },
              ]}
              value={customerGender}
              onChange={(value) => setCustomerGender((value as "" | "Male" | "Female" | "NotSpecified") ?? "")}
            />
            <Input
              id="order-guests-count"
              data-order-field="guestsCount"
              label={requiredLabel("Количество гостей")}
              type="number"
              min={1}
              value={guestsCount}
              onChange={(event) => setGuestsCount(Math.max(1, Number(event.target.value) || 1))}
            />
            <div data-order-field="table">
              <Select
                label={requiredLabel("Стол")}
                options={tables.map((table) => {
                  const tableTitle = normalizeOptional(table.name) ?? (table.number !== undefined ? `Стол ${table.number}` : "Стол");
                  const sectionPrefix = table.sectionName ? `${table.sectionName} · ` : "";
                  return {
                    value: table.id,
                    label: `${sectionPrefix}${tableTitle}`,
                  };
                })}
                value={selectedTableId}
                onChange={setSelectedTableId}
                placeholder={tables.length ? "Выберите стол" : "Нет доступных столов"}
                disabled={sectionsQuery.isLoading}
                helper={!tables.length ? "Нет доступных столов для выбранной группы" : undefined}
              />
            </div>
          </div>
        )}
      </Card>

      {/* order setup */}
      <Card className="space-y-6 p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <div data-order-field="terminalGroup">
            <Select
              label={requiredLabel("Терминальная группа")}
              options={terminals.map((terminal) => ({ value: terminal.id, label: terminal.name }))}
              value={terminalGroupId}
              onChange={setTerminalGroupId}
              placeholder={terminals.length ? "Выберите группу" : "Нет терминалов"}
            />
          </div>
          <div data-order-field="paymentType">
            <Select
              label={requiredLabel("Тип оплаты")}
              options={paymentTypes.map((type) => ({ value: type.id ?? "", label: type.name ?? "Неизвестно" }))}
              value={paymentTypeId}
              onChange={setPaymentTypeId}
              placeholder={paymentTypes.length ? "Выберите тип оплаты" : "Нет типов оплаты"}
            />
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Textarea
            label="Комментарий к заказу"
            value={orderComment}
            onChange={(event) => setOrderComment(event.target.value)}
            placeholder="Например: ТЕСТ! НЕ ГОТОВИТЬ!"
          />
          <div className="space-y-3 rounded-2xl border border-border/60 bg-surface-muted/30 p-4">
            <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Опции оплаты</p>
            <div className="grid gap-3">
              <Input
                label="Чаевые, сумма"
                type="number"
                min={0}
                step="0.01"
                value={tipSum}
                onChange={(event) => setTipSum(event.target.value)}
                placeholder="0"
              />
              <div className="flex flex-wrap items-center gap-4 text-sm text-text">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-border"
                    checked={paymentIsPrepay}
                    onChange={(event) => setPaymentIsPrepay(event.target.checked)}
                  />
                  Предоплата
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-border"
                    checked={paymentProcessedExternally}
                    onChange={(event) => setPaymentProcessedExternally(event.target.checked)}
                  />
                  Обработано внешней системой
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-border"
                    checked={paymentFiscalizedExternally}
                    onChange={(event) => setPaymentFiscalizedExternally(event.target.checked)}
                  />
                  Фискализировано внешне
                </label>
              </div>
            </div>
          </div>
        </div>
      </Card>

      <Card className="space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Источник меню</p>
            <div className="inline-flex gap-2 rounded-full border border-border/60 bg-surface-highlight/40 p-1">
              <button
                type="button"
                className={cn(
                  "rounded-full px-4 py-1.5 text-xs font-semibold",
                  menuSource === "v1" ? "bg-accent text-white shadow-glow" : "text-text-muted hover:text-text",
                )}
                onClick={() => {
                  setMenuSource("v1");
                  setMenuTree([]);
                  setProductMeta(new Map());
                }}
              >
                iikoOffice (v1)
              </button>
              <button
                type="button"
                className={cn(
                  "rounded-full px-4 py-1.5 text-xs font-semibold",
                  menuSource === "v2" ? "bg-accent text-white shadow-glow" : "text-text-muted hover:text-text",
                )}
                onClick={() => {
                  setMenuSource("v2");
                  setMenuTree([]);
                  setProductMeta(new Map());
                }}
              >
                iikoWeb (v2)
              </button>
            </div>
          </div>
          <Button type="button" variant="ghost" size="sm" className="inline-flex items-center gap-2" onClick={handleLoadMenu}>
            {nomenclatureMutation.isPending || externalMenuMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Обновить меню
          </Button>
        </div>
        <div className="flex flex-wrap gap-3">
          {menuSource === "v2" && (
            <Select
              label={requiredLabel("Внешнее меню")}
              options={menus.map((menu) => ({ value: menu.id, label: menu.name }))}
              value={selectedMenuId}
              onChange={setSelectedMenuId}
              placeholder={menus.length ? "Выберите меню" : "Меню не найдено"}
            />
          )}
        </div>

        <SearchInput placeholder="Поиск по меню" value={menuQuery} onChange={(event) => setMenuQuery(event.target.value)} />

        {menuError && (
          <div className="rounded-2xl border border-danger/60 bg-danger/5 px-4 py-3 text-sm text-danger">{menuError}</div>
        )}

        {!menuTree.length ? (
          <div className="rounded-2xl border border-dashed border-border/70 px-6 py-10 text-center text-sm text-text-muted">
            Загрузите меню, чтобы выбрать блюда.
          </div>
        ) : hasMenuQuery ? (
          filteredProducts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/70 px-6 py-10 text-center text-sm text-text-muted">
              По запросу ничего не найдено.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredProducts.map((node) => (
                <article
                  key={node.treeId}
                  className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-surface-muted/30 p-4"
                >
                  <div>
                    <p className="text-base font-semibold text-text">{node.name}</p>
                    <p className="text-xs text-text-muted">{node.groupPath?.join(" / ")}</p>
                  </div>
                  <p className="text-lg font-semibold text-text">{formatMoney(node.price)}</p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="inline-flex items-center gap-1.5"
                    onClick={() => handleAddProduct(node)}
                  >
                    <PackagePlus className="h-4 w-4" aria-hidden="true" />
                    <span>Добавить</span>
                  </Button>
                </article>
              ))}
            </div>
          )
        ) : groupedMenu.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border/70 px-6 py-10 text-center text-sm text-text-muted">
            Нет доступных групп меню.
          </div>
        ) : (
          <div className="space-y-3">
            {groupedMenu.map(({ group, products }) => {
              const expanded = expandedGroups[group.treeId] ?? false;
              return (
                <div key={group.treeId} className="rounded-2xl border border-border/60 bg-surface-muted/20">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left"
                    onClick={() => toggleGroup(group.treeId)}
                  >
                    <div>
                      <p className="text-base font-semibold text-text">{group.name}</p>
                      <p className="text-xs text-text-muted">{group.groupPath?.join(" / ")}</p>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-text-muted">
                      <span>{products.length} поз.</span>
                      <ChevronDown
                        className={cn("h-4 w-4 transition-transform", expanded ? "rotate-180 text-text" : "text-text-muted")}
                      />
                    </div>
                  </button>
                  {expanded && (
                    <div className="border-t border-border/60 px-4 py-3">
                      {products.length === 0 ? (
                        <p className="text-sm text-text-muted">В группе нет товаров.</p>
                      ) : (
                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                          {products.map((node) => (
                            <article
                              key={node.treeId}
                              className="flex flex-col gap-2 rounded-2xl border border-border/60 bg-surface-muted/40 p-4"
                            >
                              <div>
                                <p className="text-sm font-semibold text-text">{node.name}</p>
                                <p className="text-[11px] text-text-muted">{node.groupPath?.join(" / ")}</p>
                              </div>
                              <p className="text-base font-semibold text-text">{formatMoney(node.price)}</p>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="inline-flex items-center gap-1.5"
                                onClick={() => handleAddProduct(node)}
                              >
                                <PackagePlus className="h-4 w-4" aria-hidden="true" />
                                <span>Добавить</span>
                              </Button>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="space-y-6 p-6" data-order-field="basket">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Корзина</p>
            <h3 className="text-xl font-semibold text-text">Позиции заказа</h3>
          </div>
          {basket.length > 0 && (
            <Button type="button" variant="ghost" size="sm" className="inline-flex items-center gap-2" onClick={handleClearBasket}>
              <Trash2 className="h-4 w-4" />
              Очистить
            </Button>
          )}
        </div>

        {basket.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border/70 px-6 py-10 text-center text-sm text-text-muted">
            Корзина пуста.
          </div>
        ) : (
          <div className="space-y-4">
            {basket.map((item) => (
              <div key={item.uid} className="space-y-3 rounded-2xl border border-border/60 bg-surface-highlight/20 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-base font-semibold text-text">{item.name}</p>
                    <p className="text-xs text-text-muted">
                      {item.sizeName ? `Размер: ${item.sizeName}` : "Стандартный размер"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 w-9 rounded-full p-0"
                      onClick={() => handleEditItem(item)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 w-9 rounded-full p-0"
                      onClick={() => handleRemoveItem(item.uid)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface px-3 py-1">
                    <button
                      type="button"
                      className="rounded-full p-1 text-text-muted hover:text-text"
                      onClick={() => handleUpdateItemQuantity(item.uid, item.quantity - 1)}
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="min-w-[32px] text-center font-semibold">{item.quantity}</span>
                    <button
                      type="button"
                      className="rounded-full p-1 text-text-muted hover:text-text"
                      onClick={() => handleUpdateItemQuantity(item.uid, item.quantity + 1)}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <span className="text-sm text-text-muted">
                    {item.modifiers.length ? `${item.modifiers.length} мод.` : "Без модификаторов"}
                  </span>
                  <span className="ml-auto text-lg font-semibold text-text">{formatMoney(computeItemTotal(item))}</span>
                </div>
                <Textarea
                  label="Комментарий к блюду"
                  value={item.comment ?? ""}
                  onChange={(event) => handleUpdateItemComment(item.uid, event.target.value)}
                />
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border/60 bg-surface/70 px-4 py-3">
              <div className="inline-flex items-center gap-2 text-sm text-text-muted">
                <ShoppingCart className="h-4 w-4 text-accent" />
                Итого ({basket.length} поз.)
              </div>
              <span className="text-2xl font-semibold text-text">{formatMoney(basketTotal)}</span>
            </div>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-sm text-text-muted">
          Заказ будет создан от имени организации <span className="font-semibold text-text">{organization.name}</span>.
        </div>
        <Button
          type="button"
          variant="primary"
          className="inline-flex items-center gap-2"
          disabled={createOrderMutation.isPending}
          onClick={handleCreateOrder}
        >
          {createOrderMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackagePlus className="h-4 w-4" />}
          Создать заказ
        </Button>
      </div>

      <Card className="space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Доставки</p>
            <h3 className="text-xl font-semibold text-text">Управление активными заказами</h3>
            <p className="text-sm text-text-muted">Отслеживайте незавершённые доставки и обновляйте их статусы в реальном времени.</p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="inline-flex items-center gap-2"
            disabled={activeDeliveriesQuery.isFetching}
            onClick={() => activeDeliveriesQuery.refetch()}
          >
            {activeDeliveriesQuery.isFetching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Обновить
          </Button>
        </div>

        {activeDeliveriesQuery.isError ? (
          <p className="rounded-2xl border border-danger/50 bg-danger/5 px-4 py-3 text-sm text-danger">
            {activeDeliveriesQuery.error instanceof Error
              ? activeDeliveriesQuery.error.message
              : String(activeDeliveriesQuery.error)}
          </p>
        ) : null}

        {activeDeliveriesQuery.isLoading ? (
          <div className="flex items-center gap-2 text-sm text-text-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Загружаем доставки...
          </div>
        ) : activeDeliveries.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/60 px-4 py-5 text-sm text-text-muted">
            Активных доставок нет.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              <SearchInput
                placeholder="Поиск по номеру, клиенту, телефону, статусу"
                value={deliverySearch}
                onChange={(event) => setDeliverySearch(event.target.value)}
              />
              <Select
                value={deliveryStatusFilter}
                onChange={(value) => setDeliveryStatusFilter((value as DeliveryStatus) || "")}
                options={[
                  { value: "", label: "Все статусы" },
                  ...deliveryStatusOrder.map((status) => ({
                    value: status,
                    label: deliveryStatusLabels[status],
                  })),
                ]}
              />
              <Select
                value={deliveryPaymentFilter}
                onChange={(value) => setDeliveryPaymentFilter(value as string)}
                options={[
                  { value: "", label: "Все оплаты" },
                  ...paymentTypes
                    .filter((type): type is { id: string; name?: string } => Boolean(type.id))
                    .map((payment) => ({
                      value: payment.id ?? "",
                      label: payment.name ?? payment.code ?? payment.id ?? "Неизвестно",
                    })),
                ]}
              />
              <Select
                value={deliverySourceFilter}
                onChange={(value) => setDeliverySourceFilter(value as string)}
                options={[
                  { value: "", label: "Все источники" },
                  { value: MANUAL_SOURCE_VALUE, label: "Вручную" },
                  ...deliverySourceOptions.map((source) => ({ value: source, label: source })),
                ]}
              />
            </div>

            {filteredDeliveries.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border/60 px-4 py-5 text-sm text-text-muted">
                Нет доставок по выбранным фильтрам.
              </p>
            ) : (
              <>
                {filteredDeliveries.map((delivery) => {
              const statusDraft = deliveryStatusDrafts[delivery.id] ?? delivery.status;
              const statusChanged = statusDraft && statusDraft !== delivery.status;
              const selectValue = selectableDeliveryStatuses.includes(statusDraft as DeliveryStatus)
                ? statusDraft
                : "";
              const isExpanded = expandedDeliveriesState[delivery.id] ?? false;
              const isStatusEditable = isDeliveryStatusForUpdate(delivery.status);
              const isCancelDraft = statusDraft === "Cancelled";
              const isSaving = savingDeliveryId === delivery.id;
              const saveDisabled =
                isSaving ||
                (!isCancelDraft && (!isStatusEditable || !statusChanged)) ||
                (isCancelDraft && !statusChanged);
              return (
                <div
                  key={delivery.id}
                  className="space-y-3 rounded-2xl border border-border/70 bg-surface px-4 py-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-text">
                        Заказ {delivery.number ?? "без номера"}
                      </p>
                      <p className="text-xs text-text-muted">ID: {delivery.id}</p>
                      <p className="text-xs text-text-muted">
                        Создан: {formatIikoDateTime(delivery.whenCreated)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full border border-border/60 px-3 py-1 text-xs font-semibold uppercase tracking-[0.3em] text-text-muted">
                        {deliveryStatusLabels[delivery.status] ?? delivery.status}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleActiveDeliveryExpand(delivery.id)}
                      >
                        {isExpanded ? "Скрыть" : "Подробнее"}
                      </Button>
                    </div>
                  </div>
                  <div className="grid gap-x-6 gap-y-2 text-sm text-text-muted md:grid-cols-3 md:items-start">
                    <div>
                      <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Клиент</p>
                      <p className="text-base font-semibold text-text">
                        {delivery.customer?.name ?? "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Телефон</p>
                      <p className="text-base font-semibold text-text">
                        {delivery.customer?.phone ?? delivery.phone ?? "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Сумма</p>
                      <p className="text-base font-semibold text-text">{formatMoney(delivery.sum)}</p>
                    </div>
                        <div>
                          <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Источник</p>
                          <p className="text-base font-semibold text-text">
                            {delivery.sourceKey ?? "Вручную"}
                          </p>
                        </div>
                  </div>

                  {isExpanded && (
                    <div className="space-y-4 rounded-2xl border border-border/60 bg-surface-muted/50 p-4">
                      <div className="grid gap-3 text-sm text-text-muted md:grid-cols-2">
                        <div>
                          <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Комментарий</p>
                          <p className="text-base font-semibold text-text">
                            {delivery.customer?.comment ?? "—"}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Доставлен</p>
                          <p className="text-base font-semibold text-text">
                            {formatIikoDateTime(delivery.whenDelivered)}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Завершён</p>
                          <p className="text-base font-semibold text-text">
                            {formatIikoDateTime(delivery.whenClosed)}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Стол/терминал</p>
                          <p className="text-base font-semibold text-text">
                            {delivery.terminalGroupId ?? "—"}
                          </p>
                        </div>
                      </div>

                      {delivery.items?.length ? (
                        <div className="space-y-2">
                          <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Позиции</p>
                          <div className="space-y-2">
                            {delivery.items.map((item, index) => (
                              <div
                                key={`${delivery.id}-item-${index}`}
                                className="rounded-xl border border-border/60 bg-surface px-3 py-2 text-sm"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <p className="font-semibold text-text">
                                      {item.product?.name ?? `Позиция ${index + 1}`}
                                    </p>
                                    <p className="text-xs text-text-muted">
                                      Кол-во: {item.amount ?? 0}
                                    </p>
                                  </div>
                                  <p className="text-base font-semibold text-text">
                                    {formatMoney(item.resultSum ?? 0)}
                                  </p>
                                </div>
                                {item.modifiers && item.modifiers.length > 0 ? (
                                  <div className="mt-2 text-xs text-text-muted">
                                    Модификаторы:{" "}
                                    {item.modifiers
                                      .map((modifier) => `${modifier.product?.name ?? "Модификатор"} × ${modifier.amount ?? 0}`)
                                      .join(", ")}
                                  </div>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {delivery.payments?.length ? (
                        <div className="space-y-2">
                          <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Оплаты</p>
                          <div className="space-y-2">
                            {delivery.payments.map((payment, index) => (
                              <div
                                key={`${delivery.id}-payment-${index}`}
                                className="rounded-xl border border-border/60 bg-surface px-3 py-2 text-sm"
                              >
                                <p className="font-semibold text-text">
                                  {payment.paymentType?.name ?? payment.paymentType?.id ?? "Тип оплаты"}
                                </p>
                                <p className="text-xs text-text-muted mt-1">
                                  Сумма: {formatMoney(payment.sum)}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}

                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:gap-3">
                    <div className="flex-1 md:min-w-[280px]">
                      <Select
                        label="Новый статус"
                        value={selectValue}
                        onChange={(value) =>
                          setDeliveryStatusDrafts((prev) => ({
                            ...prev,
                            [delivery.id]: (value as DeliveryStatus) || delivery.status,
                          }))
                        }
                        options={selectableDeliveryStatuses.map((status) => ({
                          value: status,
                          label: deliveryStatusLabels[status],
                        }))}
                        disabled={updateDeliveryStatusMutation.isPending && !isCancelDraft}
                        helper={
                          !isStatusEditable && !isCancelDraft
                            ? "Изменение доступно после перехода заказа в статусы «Ожидает выдачи», «В пути» или «Доставлен»."
                            : undefined
                        }
                        placeholder="Выберите статус"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="min-w-[140px] md:w-auto md:self-start md:mt-[22px]"
                      disabled={saveDisabled}
                      onClick={() => handleSaveDeliveryStatus(delivery)}
                    >
                      {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Сохранить"}
                    </Button>
                  </div>

                  {statusDraft === "Cancelled" && (
                    <Textarea
                      label="Комментарий к отмене"
                      value={cancelComments[delivery.id] ?? ""}
                      onChange={(event) =>
                        setCancelComments((prev) => ({
                          ...prev,
                          [delivery.id]: event.target.value,
                        }))
                      }
                      placeholder="Комментарий к отмене (опционально)"
                      disabled={cancelDeliveryMutation.isPending}
                    />
                  )}
                </div>
              );
                })}
              </>
            )}
          </div>
        )}
      </Card>

      {configTarget && (
        <ConfiguratorModal
          target={configTarget}
          onCancel={() => setConfigTarget(null)}
          onConfirm={handleConfiguratorConfirm}
        />
      )}
    </section>
  );
};

const ConfiguratorModal = ({
  target,
  onCancel,
  onConfirm,
}: {
  target: ConfiguratorTarget;
  onCancel: () => void;
  onConfirm: (payload: {
    basePrice: number;
    sizeId?: string;
    sizeName?: string;
    comment?: string;
    quantity: number;
    modifiers: BasketModifier[];
  }) => void;
}) => {
  const { meta, editingItem } = target;
  const defaultSize = meta.sizes[0]?.id;

  const [selectedSizeId, setSelectedSizeId] = useState<string | undefined>(editingItem?.sizeId ?? defaultSize);
  const [quantity, setQuantity] = useState(editingItem?.quantity ?? 1);
  const [comment, setComment] = useState(editingItem?.comment ?? "");
  const [modifierAmounts, setModifierAmounts] = useState<Record<string, number>>(() =>
    buildModifierAmounts(meta.modifiers, editingItem?.modifiers),
  );

  useEffect(() => {
    setSelectedSizeId(editingItem?.sizeId ?? defaultSize);
    setQuantity(editingItem?.quantity ?? 1);
    setComment(editingItem?.comment ?? "");
    setModifierAmounts(buildModifierAmounts(meta.modifiers, editingItem?.modifiers));
  }, [defaultSize, editingItem, meta.modifiers]);

  const resolveUnitPrice = () => {
    if (selectedSizeId) {
      const size = meta.sizes.find((entry) => entry.id === selectedSizeId);
      if (size?.price !== undefined && size.price !== null) {
        return size.price;
      }
    }
    const candidate = meta.sizes.find((entry) => entry.price !== undefined && entry.price !== null);
    if (candidate) return candidate.price ?? 0;
    return meta.basePrice ?? 0;
  };

  const updateModifierAmount = (modifier: ProductModifierOption, next: number) => {
    const min = modifier.minAmount ?? 0;
    const max = modifier.maxAmount ?? Math.max(min, 5);
    setModifierAmounts((prev) => ({
      ...prev,
      [modifier.id]: clamp(next, min, max),
    }));
  };

  const confirm = () => {
    const basePrice = resolveUnitPrice();
    const modifiers: BasketModifier[] = meta.modifiers
      .map((modifier) => ({
        id: modifier.id,
        name: modifier.name,
        amount: modifierAmounts[modifier.id] ?? 0,
        price: modifier.price ?? 0,
        productGroupId: modifier.productGroupId ?? undefined,
      }))
      .filter((entry) => entry.amount > 0);

    onConfirm({
      basePrice,
      sizeId: selectedSizeId,
      sizeName: selectedSizeId ? meta.sizes.find((size) => size.id === selectedSizeId)?.name : undefined,
      comment: comment || undefined,
      quantity,
      modifiers,
    });
  };

  const modifierTotal = meta.modifiers.reduce(
    (acc, modifier) => acc + (modifier.price ?? 0) * (modifierAmounts[modifier.id] ?? 0),
    0,
  );
  const positionTotal = (resolveUnitPrice() + modifierTotal) * quantity;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-border/60 bg-surface p-6 shadow-2xl">
        <header className="mb-4 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Позиция</p>
            <h3 className="text-2xl font-semibold text-text">{meta.name}</h3>
            <p className="text-sm text-text-muted">{meta.groupPath?.join(" / ")}</p>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Закрыть
          </Button>
        </header>

        {meta.sizes.length > 0 && (
          <Select
            label="Размер"
            options={meta.sizes.map((size) => ({
              value: size.id ?? size.name,
              label: `${size.name} · ${formatMoney(size.price)}`,
            }))}
            value={selectedSizeId ?? ""}
            onChange={(value) => setSelectedSizeId(value)}
            placeholder="Выберите размер"
          />
        )}

        {meta.modifiers.length > 0 && (
          <div className="mt-4 space-y-3">
            <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Модификаторы</p>
            <div className="space-y-3">
              {meta.modifiers.map((modifier) => (
                <div key={modifier.id} className="rounded-2xl border border-border/60 bg-surface-highlight/30 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-text">{modifier.name}</p>
                      <p className="text-xs text-text-muted">
                        {modifier.required ? "Обязательный" : "Опциональный"} · {formatMoney(modifier.price)}
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface px-2 py-1">
                      <button
                        type="button"
                        className="rounded-full p-1 text-text-muted hover:text-text"
                        onClick={() => updateModifierAmount(modifier, (modifierAmounts[modifier.id] ?? 0) - 1)}
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="min-w-[28px] text-center text-sm font-semibold">
                        {modifierAmounts[modifier.id] ?? 0}
                      </span>
                      <button
                        type="button"
                        className="rounded-full p-1 text-text-muted hover:text-text"
                        onClick={() => updateModifierAmount(modifier, (modifierAmounts[modifier.id] ?? 0) + 1)}
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <p className="mb-2 text-xs uppercase tracking-[0.35em] text-text-muted">Количество</p>
            <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface px-3 py-1">
              <button type="button" className="rounded-full p-1 text-text-muted hover:text-text" onClick={() => setQuantity((prev) => Math.max(1, prev - 1))}>
                <Minus className="h-4 w-4" />
              </button>
              <span className="min-w-[40px] text-center text-lg font-semibold">{quantity}</span>
              <button type="button" className="rounded-full p-1 text-text-muted hover:text-text" onClick={() => setQuantity((prev) => prev + 1)}>
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs uppercase tracking-[0.35em] text-text-muted">Цена за единицу</p>
            <p className="text-2xl font-semibold text-text">{formatMoney(resolveUnitPrice())}</p>
          </div>
        </div>

        <Textarea
          className="mt-4"
          label="Комментарий"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          placeholder="Комментарий к позиции"
        />

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-text-muted">Итого за позицию</p>
          <p className="text-2xl font-semibold text-text">{formatMoney(positionTotal)}</p>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Отмена
          </Button>
          <Button type="button" variant="primary" onClick={confirm}>
            Добавить
          </Button>
        </div>
      </div>
    </div>
  );
};



const MANUAL_SOURCE_VALUE = "__manual__";
