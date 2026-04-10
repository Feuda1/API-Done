import { notifyRateLimitExceeded } from "../notifications";

const DEFAULT_API_BASE = "/iiko";
const API_BASE_URL =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_IIKO_API_BASE
    ? import.meta.env.VITE_IIKO_API_BASE.replace(/\/$/, "")
    : undefined) ?? DEFAULT_API_BASE;
const TOKEN_TTL_MS = 14 * 60 * 1000;
const MENU_CACHE_TTL_MS = 30 * 1000;
// Full request/response logging is force-enabled for debugging; flip to resolveDebugFlag()
// when verbose output is no longer needed.
const IIKO_DEBUG_LOGS = true;

const safeParseRequestBody = (body: BodyInit | null | undefined) => {
  if (typeof body !== "string") {
    return body ?? null;
  }
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
};

const normalizeHeadersForLog = (headers: HeadersInit): Record<string, string> => {
  const entries: Array<[string, string]> = [];
  if (Array.isArray(headers)) {
    entries.push(...headers);
  } else if (typeof Headers !== "undefined" && headers instanceof Headers) {
    headers.forEach((value, key) => entries.push([key, value]));
  } else {
    entries.push(...Object.entries(headers as Record<string, string>));
  }
  return entries.reduce<Record<string, string>>((acc, [key, value]) => {
    acc[key] = key.toLowerCase() === "authorization" ? "***" : value;
    return acc;
  }, {});
};

export type AccessTokenResponse = {
  token: string;
};

export type Organization = {
  id: string;
  name: string;
  code?: string;
  address?: string;
  restaurantAddress?: string;
  phone?: string;
  timezone?: string;
  currencyIsoName?: string;
  isActive?: boolean;
};

export type TerminalGroup = {
  id: string;
  name: string;
  organizationId: string;
  externalData?: Array<{ key: string; value: string }>;
};

export type PaymentType = {
  id?: string;
  name?: string;
  code?: string;
  isDeleted?: boolean;
  terminalGroups?: TerminalGroup[];
  paymentTypeKind?: string;
};

export type MenuSummary = {
  id: string;
  name: string;
  priceCategoryId?: string | null;
};

export type PriceCategorySummary = {
  id: string;
  name: string;
};

export type NomenclatureGroup = {
  id: string;
  name: string;
  code?: string | null;
  parentGroup?: string | null;
  imageLinks?: string[] | null;
  isIncludedInMenu?: boolean;
  isGroupModifier?: boolean;
  order?: number | null;
  isDeleted?: boolean;
};

export type SimpleModifierInfo = {
  id?: string | null;
  minAmount?: number | null;
  maxAmount?: number | null;
  required?: boolean | null;
  defaultAmount?: number | null;
  freeOfChargeAmount?: number | null;
  hideIfDefaultAmount?: boolean | null;
};

export type ChildModifierInfo = {
  id?: string | null;
  minAmount?: number | null;
  maxAmount?: number | null;
  required?: boolean | null;
  defaultAmount?: number | null;
  freeOfChargeAmount?: number | null;
  hideIfDefaultAmount?: boolean | null;
};

export type GroupModifierInfo = {
  id?: string | null;
  minAmount?: number | null;
  maxAmount?: number | null;
  required?: boolean | null;
  defaultAmount?: number | null;
  freeOfChargeAmount?: number | null;
  hideIfDefaultAmount?: boolean | null;
  childModifiers?: ChildModifierInfo[] | null;
};

export type NomenclatureProduct = {
  id: string;
  name: string;
  code?: string | null;
  description?: string | null;
  groupId?: string | null;
  parentGroup?: string | null;
  type?: string | null;
  imageLinks?: string[] | null;
  sizePrices?: Array<{
    sizeId?: string | null;
    price?: {
      currentPrice?: number | null;
      isIncludedInMenu?: boolean;
    } | null;
  }>;
  modifiers?: SimpleModifierInfo[] | null;
  groupModifiers?: GroupModifierInfo[] | null;
  order?: number | null;
  isDeleted?: boolean;
};

export type NomenclatureSize = {
  id?: string | null;
  name?: string | null;
  isDefault?: boolean | null;
};

export type NomenclatureResponse = {
  groups: NomenclatureGroup[];
  products: NomenclatureProduct[];
  sizes: NomenclatureSize[];
  revision: number;
};

export type StopListItem = {
  balance: number;
  productId: string;
  sizeId?: string | null;
  sku?: string | null;
  dateAdd?: string | null;
};

export type TerminalGroupStopList = {
  terminalGroupId?: string;
  items: StopListItem[];
};

export type StopListGroup = TerminalGroupStopList & {
  organizationId: string;
};

export type AddStopListItemPayload = {
  organizationId: string;
  terminalGroupId: string;
  items: Array<{
    productId: string;
    sizeId?: string | null;
    balance: number;
  }>;
};

export type RemoveStopListItemPayload = {
  organizationId: string;
  terminalGroupId: string;
  items: Array<{
    productId: string;
    sizeId?: string | null;
  }>;
};

export type ClearStopListPayload = {
  organizationId: string;
  terminalGroupId: string;
};

export type StopListCheckResponse = {
  correlationId?: string;
  rejectedItems: StopListItem[];
};

export type ExternalMenuModifierGroup = {
  id?: string | number | null;
  name?: string | null;
  minAmount?: number | null;
  maxAmount?: number | null;
  required?: boolean | null;
  childModifiers?: Array<{ id?: string | number | null }> | null;
  items?: Array<{
    id?: string | number | null;
    itemId?: string | null;
    name?: string | null;
    sku?: string | null;
    description?: string | null;
    prices?: Array<{ price?: number | null }>;
    buttonImageUrl?: string | null;
  }> | null;
};

export type ExternalMenuItemSize = {
  id?: string | number | null;
  sizeId?: string | null;
  sizeName?: string | null;
  isDefault?: boolean | null;
  prices?: Array<{
    organizationIds?: string[];
    price?: number | null;
  }>;
  price?: number | null;
  itemModifierGroups?: ExternalMenuModifierGroup[] | null;
  sku?: string | null;
  buttonImageUrl?: string | null;
};

export type ExternalMenuItem = {
  id?: string | number | null;
  itemId?: string | null;
  sku?: string | null;
  code?: string | null;
  name?: string | null;
  description?: string | null;
  type?: string | null;
  productCategoryId?: string | null;
  imageUrl?: string | null;
  buttonImageUrl?: string | null;
  imageLinks?: string[] | null;
  tags?: string[] | null;
  labels?: string[] | null;
  itemSizes?: ExternalMenuItemSize[] | null;
  sizes?: ExternalMenuItemSize[] | null;
  sizePrices?: Array<{
    sizeId?: string | null;
    price?: {
      currentPrice?: number | null;
      price?: number | null;
    } | null;
  }>;
  modifiers?: ExternalMenuModifierGroup[] | null;
  groupModifiers?: ExternalMenuModifierGroup[] | null;
  itemModifierGroups?: ExternalMenuModifierGroup[] | null;
};

export type ExternalMenuCategory = {
  id?: string | number | null;
  name?: string | null;
  description?: string | null;
  buttonImageUrl?: string | null;
  items?: ExternalMenuItem[];
};

export type ExternalMenuResponse = {
  id?: string | number;
  name?: string | null;
  description?: string | null;
  formatVersion?: number | null;
  itemCategories?: ExternalMenuCategory[];
  itemGroups?: ExternalMenuCategory[];
};

export type RestaurantTable = {
  id: string;
  name?: string | null;
  number?: number | null;
  seatingCapacity?: number | null;
  posId?: string | null;
  isDeleted?: boolean;
};

export type RestaurantSection = {
  id: string;
  terminalGroupId: string;
  name?: string | null;
  tables?: RestaurantTable[];
};

export type OrderServiceType = "Common" | "DeliveryByCourier" | "DeliveryPickUp";

export type OrderType = {
  id: string;
  name: string;
  orderServiceType?: OrderServiceType;
  serviceType?: OrderServiceType;
  isDeleted?: boolean;
};

export type DiscountSummary = {
  id: string;
  name?: string;
  percent: number;
  isCategorisedDiscount: boolean;
  isDeleted?: boolean;
};

export type OrganizationOverview = {
  organization: Organization;
  terminals: TerminalGroup[];
  paymentTypes: PaymentType[];
  menus: MenuSummary[];
  priceCategories: PriceCategorySummary[];
  orderTypes: OrderType[];
  discounts: DiscountSummary[];
};

export type DeliveryStatus =
  | "Unconfirmed"
  | "WaitCooking"
  | "ReadyForCooking"
  | "CookingStarted"
  | "CookingCompleted"
  | "Waiting"
  | "OnWay"
  | "Delivered"
  | "Closed"
  | "Cancelled";

export type DeliveryStatusForUpdate = Extract<DeliveryStatus, "Waiting" | "OnWay" | "Delivered">;

export type DeliveryOrderPaymentType = {
  id?: string;
  name?: string;
  kind?: string;
  code?: string;
};

export type DeliveryOrderPayment = {
  paymentType?: DeliveryOrderPaymentType;
  sum?: number;
  isPreliminary?: boolean;
  isExternal?: boolean;
  isProcessedExternally?: boolean;
  isPrepay?: boolean;
  isFiscalizedExternally?: boolean;
};

export type DeliveryOrderProduct = {
  id?: string;
  name?: string;
  code?: string | null;
};

export type DeliveryOrderProductGroup = {
  id?: string;
  name?: string;
};

export type DeliveryOrderProductSize = {
  id?: string;
  name?: string;
};

export type DeliveryOrderItemModifier = {
  product?: DeliveryOrderProduct;
  productGroup?: DeliveryOrderProductGroup | null;
  amount?: number;
  amountIndependentOfParentAmount?: boolean;
  price?: number;
  pricePredefined?: boolean;
  resultSum?: number;
  deleted?: unknown;
  positionId?: string;
  defaultAmount?: number;
  hideIfDefaultAmount?: boolean;
  freeOfChargeAmount?: number;
};

export type DeliveryOrderComboInfo = {
  comboId?: string;
  comboSourceId?: string;
  groupId?: string;
  groupName?: string | null;
};

export type DeliveryOrderCompoundTemplate = {
  id?: string;
  name?: string;
};

export type DeliveryOrderCustomer = {
  id?: string;
  type?: string;
  name?: string;
  surname?: string;
  comment?: string;
  gender?: string;
  inBlacklist?: boolean;
  blacklistReason?: string;
  birthdate?: string;
  phone?: string;
  email?: string;
};

export type DeliveryOrderItemComponent = {
  product?: DeliveryOrderProduct;
  modifiers?: DeliveryOrderItemModifier[] | null;
  price?: number;
  cost?: number;
  pricePredefined?: boolean;
};

export type DeliveryOrderItem = {
  type?: string;
  status?: string;
  amount?: number;
  comment?: string | null;
  product?: DeliveryOrderProduct;
  size?: DeliveryOrderProductSize | null;
  modifiers?: DeliveryOrderItemModifier[] | null;
  price?: number;
  cost?: number;
  pricePredefined?: boolean;
  resultSum?: number;
  deleted?: unknown;
  whenPrinted?: string | null;
  positionId?: string;
  taxPercent?: number;
  comboInformation?: DeliveryOrderComboInfo | null;
  primaryComponent?: DeliveryOrderItemComponent;
  secondaryComponent?: DeliveryOrderItemComponent | null;
  commonModifiers?: DeliveryOrderItemModifier[] | null;
  template?: DeliveryOrderCompoundTemplate | null;
};

export type DeliveryOrder = {
  id: string;
  organizationId: string;
  number?: string;
  status: DeliveryStatus;
  sourceKey?: string | null;
  orderId?: string;
  sum?: number;
  whenCreated?: string;
  whenDelivered?: string;
  whenClosed?: string;
  whenCookingCompleted?: string;
  cookingStartTime?: string;
  cancelInfo?: { whenCancelled?: string };
  payments?: DeliveryOrderPayment[];
  items?: DeliveryOrderItem[];
  terminalGroupId?: string;
  phone?: string;
  phoneExtension?: string;
  customer?: DeliveryOrderCustomer | null;
};

export type OrderCustomerPayload = {
  name?: string;
  surname?: string;
  phone?: string;
  email?: string;
  comment?: string;
  birthdate?: string;
  gender?: "NotSpecified" | "Male" | "Female";
};

export type OrderStreetPayload = {
  name?: string;
  city?: string;
};

export type OrderAddressPayload = {
  type: "legacy";
  street: OrderStreetPayload;
  house: string;
  building?: string;
  flat?: string;
  entrance?: string;
  floor?: string;
  doorphone?: string;
};

export type OrderDeliveryPointPayload = {
  address?: OrderAddressPayload;
  comment?: string;
};

export type OrderModifierPayload = {
  productId: string;
  amount: number;
  price?: number | null;
  productGroupId?: string | null;
  positionId?: string | null;
  comment?: string;
};

export type OrderItemPayload = {
  type: "Product";
  productId: string;
  amount: number;
  price: number;
  productSizeId?: string;
  positionId?: string;
  comment?: string;
  modifiers?: OrderModifierPayload[];
};

export type OrderPaymentPayload = {
  paymentTypeId: string;
  paymentTypeKind: string;
  sum: number;
  isFiscalizedExternally?: boolean;
  isProcessedExternally?: boolean;
  isPrepay?: boolean;
};

export type CreateOrderPayload = {
  phone: string;
  orderTypeId?: string;
  orderServiceType?: OrderServiceType;
  completeBefore?: string | null;
  deliveryPoint?: OrderDeliveryPointPayload;
  customer?: OrderCustomerPayload;
  guests?: { count: number; splitBetweenPersons?: boolean };
  comment?: string;
  sourceKey?: string;
  priceCategoryId?: string;
  items: OrderItemPayload[];
  payments?: OrderPaymentPayload[];
  tips?: Array<{ sum: number }>;
  externalData?: Array<{ key: string; value: string }>;
};

export type CreateDeliveryOrderRequest = {
  organizationId: string;
  terminalGroupId: string;
  createOrderSettings?: {
    checkStopList?: boolean;
    transportToFrontTimeout?: number | null;
  };
  order: CreateOrderPayload;
};

export type OrderInfoResponse = {
  id?: string;
  externalNumber?: string;
  organizationId?: string;
  creationStatus?: string;
  errorInfo?: { code?: string; message?: string } | null;
  order?: {
    id?: string;
    status?: DeliveryStatus;
    number?: string;
    whenCreated?: string;
    terminalGroupId?: string;
  };
};

export type CreateDeliveryOrderResponse = {
  correlationId: string;
  orderInfo: OrderInfoResponse;
};

export type CommandResponse = {
  correlationId?: string;
};

export type CommandStatusResponse =
  | { state: "InProgress" }
  | { state: "Success" }
  | { state: "Error"; errorReason?: string | null; exception?: unknown };

type RmsItemsWrapper<T> = {
  organizationId: string;
  items: T[];
};

type TerminalGroupsResponse = {
  terminalGroups: RmsItemsWrapper<TerminalGroup>[];
  terminalGroupsInSleep: RmsItemsWrapper<TerminalGroup>[];
};

type PaymentTypesResponse = {
  paymentTypes: PaymentType[];
};

type OrderTypesResponse = {
  orderTypes: RmsItemsWrapper<OrderType>[];
};

type RestaurantSectionsResponse = {
  restaurantSections?: RestaurantSection[];
  revision?: number;
};

type DiscountsResponse = {
  discounts: RmsItemsWrapper<DiscountSummary>[]; // raw discounts, we re-map downstream
};

type MenusDataResponse = {
  externalMenus?: MenuSummary[];
  priceCategories?: PriceCategorySummary[];
};

type OrdersWithRevisionResponse = {
  ordersByOrganizations?: Array<{
    organizationId: string;
    orders?: Array<{
      id: string;
      organizationId: string;
      order?: {
        id?: string;
        status?: DeliveryStatus;
        number?: string;
        sum?: number;
        whenCreated?: string;
        whenDelivered?: string;
        whenClosed?: string;
        whenCookingCompleted?: string;
        cookingStartTime?: string;
        cancelInfo?: { whenCancelled?: string };
        payments?: DeliveryOrderPayment[];
        items?: DeliveryOrderItem[];
        terminalGroupId?: string;
        phone?: string;
        phoneExtension?: string;
        customer?: DeliveryOrderCustomer | null;
      };
    }>;
  }>;
};

type StopListsResponse = {
  correlationId?: string;
  terminalGroupStopLists?: Array<RmsItemsWrapper<TerminalGroupStopList>>;
};

export type LoyaltyProgram = {
  id?: string | null;
  name?: string | null;
  description?: string | null;
  serviceFrom?: string;
  serviceTo?: string | null;
  programType?: number;
  isActive?: boolean;
  walletId?: string | null;
};

export type GuestCategory = {
  id?: string;
  name?: string;
  isActive?: boolean;
  isDefaultForNewGuests?: boolean;
};

export type ManualCondition = {
  id?: string;
  caption?: string;
  isDynamicDiscount?: boolean;
  isApplicableOnCashierScreen?: boolean;
};

export type GuestCard = {
  id?: string;
  track?: string;
  number?: string;
  validToDate?: string | null;
};

export type GuestBalance = {
  id?: string;
  name?: string;
  type?: number;
  balance?: number | null;
};

export type CustomerInfoResponse = {
  id?: string;
  referrerId?: string | null;
  name?: string | null;
  surname?: string | null;
  middleName?: string | null;
  comment?: string | null;
  phone?: string | null;
  cultureName?: string | null;
  birthday?: string | null;
  email?: string | null;
  sex?: number | null;
  consentStatus?: number | null;
  anonymized?: boolean;
  cards?: GuestCard[];
  categories?: GuestCategory[];
  walletBalances?: GuestBalance[];
  userData?: string | null;
  shouldReceivePromoActionsInfo?: boolean | null;
  shouldReceiveLoyaltyInfo?: boolean | null;
  shouldReceiveOrderStatusInfo?: boolean | null;
  personalDataConsentFrom?: string | null;
  personalDataConsentTo?: string | null;
  personalDataProcessingFrom?: string | null;
  personalDataProcessingTo?: string | null;
  isDeleted?: boolean | null;
  whenRegistered?: string | null;
  lastProcessedOrderDate?: string | null;
  firstOrderDate?: string | null;
  lastVisitedOrganizationId?: string | null;
  registrationOrganizationId?: string | null;
};

export type CustomerInfoRequest =
  | { organizationId: string; type: "phone"; phone: string }
  | { organizationId: string; type: "email"; email: string }
  | { organizationId: string; type: "id"; id: string }
  | { organizationId: string; type: "cardNumber"; cardNumber: string }
  | { organizationId: string; type: "cardTrack"; cardTrack: string };

export type CreateOrUpdateCustomerPayload = {
  organizationId: string;
  id?: string;
  phone?: string | null;
  cardTrack?: string | null;
  cardNumber?: string | null;
  name?: string | null;
  middleName?: string | null;
  surName?: string | null;
  birthday?: string | null;
  email?: string | null;
  sex?: number | null;
  consentStatus?: number | null;
  shouldReceiveLoyaltyInfo?: boolean | null;
  shouldReceivePromoActionsInfo?: boolean | null;
  referrerId?: string | null;
  userData?: string | null;
  isDeleted?: boolean | null;
};

export type WalletHoldRequest = {
  organizationId: string;
  customerId: string;
  walletId: string;
  sum: number;
  comment?: string | null;
  transactionId?: string | null;
};

export type ChangeBalanceRequest = {
  organizationId: string;
  customerId: string;
  walletId: string;
  sum: number;
  comment?: string | null;
};

export type LoyaltyCounter = {
  guestId?: string;
  period?: number;
  metric?: number;
  value?: number;
};

export type CouponInfo = {
  id?: string;
  number?: string | null;
  seriesName?: string | null;
  seriesId?: string;
  whenActivated?: string | null;
  isDeleted?: boolean;
};

export type CouponSeriesInfo = {
  id?: string;
  number?: string | null;
};

export type NotActivatedCoupon = {
  id?: string;
  number?: string | null;
  seriesName?: string | null;
  seriesId?: string;
};

export type LoyaltyTransaction = {
  id?: string;
  revision?: number;
  type?: number;
  typeName?: string | null;
  programId?: string | null;
  walletId?: string | null;
  whenCreated?: string;
  orderNumber?: number | null;
  orderSum?: number | null;
  sum?: number;
  balanceBefore?: number | null;
  balanceAfter?: number | null;
  comment?: string | null;
};

export type TransactionsByPeriodRequest = {
  organizationId: string;
  customerId: string;
  dateFrom: string;
  dateTo: string;
  pageNumber: number;
  pageSize: number;
};

export type CouponInfoRequest = {
  organizationId: string;
  number: string;
  series?: string | null;
};

export type NotActivatedCouponsRequest = {
  organizationId: string;
  series: string;
  page?: number;
  pageSize?: number;
};

export type SmsSendRequest = {
  organizationId: string;
  phone: string;
  text: string;
};

export type EmailSendRequest = {
  organizationId: string;
  receiver: string;
  subject: string;
  body: string;
};
export class IikoClient {
  private tokenCache?: { value: string; expiresAt: number };
  private tokenRequest?: Promise<string>;
  private menuCache?: { data: MenusDataResponse; expiresAt: number };
  private menuRequest?: Promise<MenusDataResponse>;
  private apiLogin: string;

  constructor(apiLogin: string) {
    this.apiLogin = apiLogin;
  }

  private async request<T>(path: string, init: RequestInit = {}) {
    const headers: HeadersInit = {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.headers ?? {}),
    };

    const method = init.method ?? "POST";
    if (IIKO_DEBUG_LOGS) {
      console.log("[iiko] Request", method, path);
      console.log("[iiko] Headers", normalizeHeadersForLog(headers));
      console.log("[iiko] Body", safeParseRequestBody(init.body ?? null));
    }

    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      method,
      headers,
    });
    const rawText = await response.text();

    if (IIKO_DEBUG_LOGS) {
      console.log("[iiko] Response", method, path);
      console.log("[iiko] Status", response.status, response.statusText);
      console.log("[iiko] Raw body", rawText);
    }

    if (!response.ok) {
      if (response.status === 429) {
        notifyRateLimitExceeded();
      }
      throw new Error(
        `iiko request failed (${response.status}): ${rawText || response.statusText}`,
      );
    }

    if (!rawText) {
      return undefined as T;
    }

    try {
      return JSON.parse(rawText) as T;
    } catch {
      return rawText as unknown as T;
    }
  }

  private async ensureToken() {
    if (this.tokenCache && this.tokenCache.expiresAt > Date.now()) {
      return this.tokenCache.value;
    }

    if (this.tokenRequest) {
      return this.tokenRequest;
    }

    const payload = { apiLogin: this.apiLogin.trim() };
    this.tokenRequest = this.request<AccessTokenResponse>("/api/1/access_token", {
      body: JSON.stringify(payload),
    })
      .then(({ token }) => {
        this.tokenCache = {
          value: token,
          expiresAt: Date.now() + TOKEN_TTL_MS,
        };
        return token;
      })
      .finally(() => {
        this.tokenRequest = undefined;
      });

    return this.tokenRequest;
  }

  private async authorizedRequest<T>(path: string, body: Record<string, unknown> = {}) {
    const token = await this.ensureToken();
    return this.request<T>(path, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
  }

  async listOrganizations(params?: {
    includeDisabled?: boolean;
    returnAdditionalInfo?: boolean;
  }): Promise<Organization[]> {
    const payload = {
      organizationIds: [],
      includeDisabled: params?.includeDisabled ?? false,
      returnAdditionalInfo: params?.returnAdditionalInfo ?? true,
    };

    const data = await this.authorizedRequest<{ organizations?: Organization[] }>(
      "/api/1/organizations",
      payload,
    );

    return data.organizations ?? [];
  }

  private async listTerminalGroupsByOrg(organizationId: string) {
    const response = await this.authorizedRequest<TerminalGroupsResponse>("/api/1/terminal_groups", {
      organizationIds: [organizationId],
      includeDisabled: true,
    });

    const normalize = (wrapper?: RmsItemsWrapper<TerminalGroup>[]) =>
      wrapper?.find((item) => item.organizationId === organizationId)?.items ?? [];

    const active = normalize(response.terminalGroups);
    const sleeping = normalize(response.terminalGroupsInSleep);
    return [...active, ...sleeping];
  }

  private async listPaymentTypesByOrg(organizationId: string) {
    const response = await this.authorizedRequest<PaymentTypesResponse>("/api/1/payment_types", {
      organizationIds: [organizationId],
    });

    return (
      response.paymentTypes?.filter((payment) =>
        (payment.terminalGroups ?? []).some((group) => group.organizationId === organizationId),
      ) ?? []
    );
  }

  async listTerminalGroups(organizationId: string) {
    return this.listTerminalGroupsByOrg(organizationId);
  }

  private async listOrderTypesByOrg(organizationId: string) {
    const response = await this.authorizedRequest<OrderTypesResponse>("/api/1/deliveries/order_types", {
      organizationIds: [organizationId],
    });

    return (
      response.orderTypes?.find((entry) => entry.organizationId === organizationId)?.items ?? []
    );
  }

  private async listDiscountsByOrg(organizationId: string) {
    const response = await this.authorizedRequest<DiscountsResponse>("/api/1/discounts", {
      organizationIds: [organizationId],
    });

    return (
      response.discounts?.find((entry) => entry.organizationId === organizationId)?.items ?? []
    );
  }

  private async listMenus(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && this.menuCache && this.menuCache.expiresAt > now) {
      return this.menuCache.data;
    }

    if (!forceRefresh && this.menuRequest) {
      return this.menuRequest;
    }

    const fetchPromise = this.authorizedRequest<MenusDataResponse>("/api/2/menu", {}).then(
      (response) => {
        const data: MenusDataResponse = {
          externalMenus: response.externalMenus ?? [],
          priceCategories: response.priceCategories ?? [],
        };
        this.menuCache = {
          data,
          expiresAt: Date.now() + MENU_CACHE_TTL_MS,
        };
        return data;
      },
    );

    if (forceRefresh) {
      return fetchPromise;
    }

    this.menuRequest = fetchPromise.finally(() => {
      this.menuRequest = undefined;
    });

    return this.menuRequest;
  }

  async getOrganizationOverview(organization: Organization): Promise<OrganizationOverview> {
    const [terminals, paymentTypes, orderTypes, discounts, menusData] = await Promise.all([
      this.listTerminalGroupsByOrg(organization.id),
      this.listPaymentTypesByOrg(organization.id),
      this.listOrderTypesByOrg(organization.id),
      this.listDiscountsByOrg(organization.id),
      this.listMenus(),
    ]);

    return {
      organization,
      terminals,
      paymentTypes,
      menus: menusData.externalMenus ?? [],
      priceCategories: menusData.priceCategories ?? [],
      orderTypes,
      discounts,
    };
  }

  async listPaymentTypes(organizationId: string) {
    return this.listPaymentTypesByOrg(organizationId);
  }

  async listExternalMenus() {
    const data = await this.listMenus();
    return data.externalMenus ?? [];
  }

  async listPriceCategories() {
    const data = await this.listMenus();
    return data.priceCategories ?? [];
  }

  async getNomenclature(params: { organizationId: string; startRevision?: number }) {
    const payload = {
      organizationId: params.organizationId,
      startRevision: params.startRevision ?? 0,
    };
    return this.authorizedRequest<NomenclatureResponse>("/api/1/nomenclature", payload);
  }

  async getExternalMenuById(params: {
    externalMenuId: string;
    organizationId: string;
    priceCategoryId?: string;
    version?: number;
  }) {
    const payload: Record<string, unknown> = {
      externalMenuId: params.externalMenuId,
      organizationIds: [params.organizationId],
      version: params.version ?? 2,
    };

    if (params.priceCategoryId) {
      payload.priceCategoryId = params.priceCategoryId;
    }

    return this.authorizedRequest<ExternalMenuResponse>("/api/2/menu/by_id", payload);
  }

  async getStopLists(params: {
    organizationIds: string[];
    returnSize?: boolean;
    terminalGroupIds?: string[];
  }): Promise<StopListGroup[]> {
    const payload: Record<string, unknown> = {
      organizationIds: params.organizationIds,
      returnSize: params.returnSize ?? true,
    };

    if (params.terminalGroupIds?.length) {
      payload.terminalGroupsIds = params.terminalGroupIds;
    }

    const response = await this.authorizedRequest<StopListsResponse>("/api/1/stop_lists", payload);
    const wrappers = response.terminalGroupStopLists ?? [];

    return wrappers.flatMap((wrapper) =>
      (wrapper.items ?? []).map((stopList) => ({
        ...stopList,
        items: stopList.items ?? [],
        organizationId: wrapper.organizationId,
      })),
    );
  }

  async checkStopList(payload: {
    organizationId: string;
    terminalGroupId: string;
    items: OrderItemPayload[];
  }) {
    const response = await this.authorizedRequest<StopListCheckResponse>("/api/1/stop_lists/check", payload);
    return {
      correlationId: response.correlationId,
      rejectedItems: response.rejectedItems ?? [],
    };
  }

  async addProductsToStopList(payload: AddStopListItemPayload) {
    return this.authorizedRequest<CommandResponse>("/api/1/stop_lists/add", payload);
  }

  async removeProductsFromStopList(payload: RemoveStopListItemPayload) {
    return this.authorizedRequest<CommandResponse>("/api/1/stop_lists/remove", payload);
  }

  async clearStopList(payload: ClearStopListPayload) {
    return this.authorizedRequest<CommandResponse>("/api/1/stop_lists/clear", payload);
  }

  async listRestaurantSections(params: {
    terminalGroupIds: string[];
    returnSchema?: boolean;
    revision?: number;
  }) {
    if (!params.terminalGroupIds.length) {
      return [];
    }
    const payload = {
      terminalGroupIds: params.terminalGroupIds,
      returnSchema: params.returnSchema ?? false,
      revision: params.revision,
    };
    const response = await this.authorizedRequest<RestaurantSectionsResponse>(
      "/api/1/reserve/available_restaurant_sections",
      payload,
    );
    return response.restaurantSections ?? [];
  }

  async listDeliveriesByDateRange(params: {
    organizationId: string;
    from: string;
    to?: string;
    statuses?: DeliveryStatus[];
  }): Promise<DeliveryOrder[]> {
    const payload = {
      organizationIds: [params.organizationId],
      deliveryDateFrom: params.from,
      deliveryDateTo: params.to,
      statuses: params.statuses,
    };

    const response = await this.authorizedRequest<OrdersWithRevisionResponse>(
      "/api/1/deliveries/by_delivery_date_and_status",
      payload,
    );

    const groups = response.ordersByOrganizations ?? [];
    const orders: DeliveryOrder[] = [];
    groups.forEach((group) => {
      (group.orders ?? []).forEach((entry) => {
        if (!entry.order || !entry.order.status) return;
        const normalized: DeliveryOrder = {
          id: entry.id,
          organizationId: entry.organizationId,
          orderId: entry.order?.id,
          status: entry.order.status,
          number: entry.order.number,
          sourceKey: entry.order.sourceKey,
          sum: entry.order.sum,
          whenCreated: entry.order.whenCreated,
          whenDelivered: entry.order.whenDelivered,
          whenClosed: entry.order.whenClosed,
          whenCookingCompleted: entry.order.whenCookingCompleted,
          cookingStartTime: entry.order.cookingStartTime,
          cancelInfo: entry.order.cancelInfo,
          payments: entry.order.payments,
          items: entry.order.items,
          terminalGroupId: entry.order.terminalGroupId,
          phone: entry.order.phone,
          phoneExtension: entry.order.phoneExtension,
          customer: entry.order.customer,
        };
        orders.push(normalized);
      });
    });
    return orders;
  }

  async createDeliveryOrder(payload: CreateDeliveryOrderRequest) {
    return this.authorizedRequest<CreateDeliveryOrderResponse>("/api/1/deliveries/create", payload);
  }

  async updateDeliveryStatus(params: {
    organizationId: string;
    orderId: string;
    deliveryStatus: DeliveryStatusForUpdate;
    deliveryDate?: string;
  }) {
    const payload: Record<string, unknown> = {
      organizationId: params.organizationId,
      orderId: params.orderId,
      deliveryStatus: params.deliveryStatus,
    };
    if (params.deliveryDate) {
      payload.deliveryDate = params.deliveryDate;
    }
    return this.authorizedRequest<CommandResponse>("/api/1/deliveries/update_order_delivery_status", payload);
  }

  async cancelDeliveryOrder(params: {
    organizationId: string;
    orderId: string;
    cancelComment?: string;
  }) {
    const payload: Record<string, unknown> = {
      organizationId: params.organizationId,
      orderId: params.orderId,
    };
    if (params.cancelComment) {
      payload.cancelComment = params.cancelComment;
    }
    return this.authorizedRequest<CommandResponse>("/api/1/deliveries/cancel", payload);
  }

  async getCommandStatus(params: { organizationId: string; correlationId: string }) {
    return this.authorizedRequest<CommandStatusResponse>("/api/1/commands/status", params);
  }

  async listLoyaltyPrograms(organizationId: string) {
    const response = await this.authorizedRequest<{ Programs?: LoyaltyProgram[] }>(
      "/api/1/loyalty/iiko/program",
      { organizationId },
    );
    return response.Programs ?? [];
  }

  async listCustomerCategories(organizationId: string) {
    const response = await this.authorizedRequest<{ guestCategories?: GuestCategory[] }>(
      "/api/1/loyalty/iiko/customer_category",
      { organizationId },
    );
    return response.guestCategories ?? [];
  }

  async listManualConditions(organizationId: string) {
    const response = await this.authorizedRequest<{ manualConditions?: ManualCondition[] }>(
      "/api/1/loyalty/iiko/manual_condition",
      { organizationId },
    );
    return response.manualConditions ?? [];
  }

  async getCustomerInfo(payload: CustomerInfoRequest) {
    return this.authorizedRequest<CustomerInfoResponse>("/api/1/loyalty/iiko/customer/info", payload);
  }

  async createOrUpdateCustomer(payload: CreateOrUpdateCustomerPayload) {
    return this.authorizedRequest<CustomerInfoResponse>(
      "/api/1/loyalty/iiko/customer/create_or_update",
      payload,
    );
  }

  async addCustomerCategory(payload: { organizationId: string; customerId: string; categoryId: string }) {
    return this.authorizedRequest<CommandResponse>("/api/1/loyalty/iiko/customer_category/add", payload);
  }

  async removeCustomerCategory(payload: { organizationId: string; customerId: string; categoryId: string }) {
    return this.authorizedRequest<CommandResponse>("/api/1/loyalty/iiko/customer_category/remove", payload);
  }

  async addCustomerToProgram(payload: { organizationId: string; customerId: string; programId: string }) {
    return this.authorizedRequest<CommandResponse>("/api/1/loyalty/iiko/customer/program/add", payload);
  }

  async addCardToCustomer(payload: { organizationId: string; customerId: string; cardTrack: string; cardNumber: string }) {
    return this.authorizedRequest<GuestCard>("/api/1/loyalty/iiko/customer/card/add", payload);
  }

  async removeCardFromCustomer(payload: { organizationId: string; customerId: string; cardTrack: string }) {
    return this.authorizedRequest<CommandResponse>("/api/1/loyalty/iiko/customer/card/remove", payload);
  }

  async holdWalletMoney(payload: WalletHoldRequest) {
    return this.authorizedRequest<{ transactionId?: string }>("/api/1/loyalty/iiko/customer/wallet/hold", payload);
  }

  async cancelWalletHold(payload: { organizationId: string; transactionId: string }) {
    return this.authorizedRequest<CommandResponse>(
      "/api/1/loyalty/iiko/customer/wallet/cancel_hold",
      payload,
    );
  }

  async topupWallet(payload: ChangeBalanceRequest) {
    return this.authorizedRequest<CommandResponse>("/api/1/loyalty/iiko/customer/wallet/topup", payload);
  }

  async chargeoffWallet(payload: ChangeBalanceRequest) {
    return this.authorizedRequest<CommandResponse>("/api/1/loyalty/iiko/customer/wallet/chargeoff", payload);
  }

  async getCounters(payload: { organizationId: string; guestIds?: string[]; periods?: number[]; metrics?: number[] }) {
    const response = await this.authorizedRequest<{ counters?: LoyaltyCounter[] }>(
      "/api/1/loyalty/iiko/get_counters",
      payload,
    );
    return response.counters ?? [];
  }

  async getCouponInfo(payload: CouponInfoRequest) {
    const response = await this.authorizedRequest<{ couponInfo?: CouponInfo[] }>(
      "/api/1/loyalty/iiko/coupons/info",
      payload,
    );
    return response.couponInfo ?? [];
  }

  async listCouponSeries(organizationId: string) {
    const response = await this.authorizedRequest<{ seriesWithNotActivatedCoupons?: CouponSeriesInfo[] }>(
      "/api/1/loyalty/iiko/coupons/series",
      { organizationId },
    );
    return response.seriesWithNotActivatedCoupons ?? [];
  }

  async listNotActivatedCoupons(payload: NotActivatedCouponsRequest) {
    const response = await this.authorizedRequest<{ notActivatedCoupon?: NotActivatedCoupon[] }>(
      "/api/1/loyalty/iiko/coupons/by_series",
      payload,
    );
    return response.notActivatedCoupon ?? [];
  }

  async listTransactionsByPeriod(payload: TransactionsByPeriodRequest) {
    const response = await this.authorizedRequest<{ transactions?: LoyaltyTransaction[] }>(
      "/api/1/loyalty/iiko/customer/transactions/by_date",
      payload,
    );
    return response.transactions ?? [];
  }

  async checkSmsSending(payload: { organizationId: string; phone: string }) {
    return this.authorizedRequest("/api/1/loyalty/iiko/check_sms_sending_possibility", payload);
  }

  async sendSms(payload: SmsSendRequest) {
    return this.authorizedRequest<{ smsId?: string }>("/api/1/loyalty/iiko/message/send_sms", payload);
  }

  async checkSmsStatus(payload: { organizationId: string; smsIds: string[] }) {
    return this.authorizedRequest("/api/1/loyalty/iiko/check_sms_status", payload);
  }

  async sendEmail(payload: EmailSendRequest) {
    return this.authorizedRequest("/api/1/loyalty/iiko/message/send_email", payload);
  }

  async calculateLoyalty(payload: Record<string, unknown>) {
    return this.authorizedRequest("/api/1/loyalty/iiko/calculate", payload);
  }

}

const clientCache = new Map<string, IikoClient>();

export const createIikoClient = (apiLogin: string) => {
  const normalizedLogin = apiLogin.trim();
  const cached = clientCache.get(normalizedLogin);
  if (cached) {
    return cached;
  }
  const client = new IikoClient(normalizedLogin);
  clientCache.set(normalizedLogin, client);
  return client;
};


