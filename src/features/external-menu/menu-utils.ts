import type {
  ExternalMenuCategory,
  ExternalMenuItem,
  ExternalMenuModifierGroup,
  ExternalMenuResponse,
  NomenclatureGroup,
  NomenclatureProduct,
  NomenclatureResponse,
} from "../../lib/iiko/client";

export type MenuSource = "v1" | "v2";
export type MenuNodeKind = "group" | "product" | "modifier" | "size";
export type MenuClassification = "dish" | "product" | "modifier" | "semiFinished" | "service" | "unknown";

export const MENU_FILTERS: Array<{ id: MenuClassification | "all"; label: string }> = [
  { id: "all", label: "Все" },
  { id: "dish", label: "Блюдо" },
  { id: "product", label: "Товар" },
  { id: "modifier", label: "Модификатор" },
  { id: "semiFinished", label: "Заготовки" },
  { id: "service", label: "Сервис" },
];

const KIND_PRIORITY: Record<MenuNodeKind, number> = {
  group: 0,
  product: 1,
  modifier: 2,
  size: 3,
};

export type MenuTreeNode = {
  treeId: string;
  entityId?: string | null;
  name: string;
  source: MenuSource;
  kind: MenuNodeKind;
  classification?: MenuClassification;
  article?: string | null;
  description?: string | null;
  groupName?: string | null;
  groupPath?: string[];
  price?: number | null;
  image?: string | null;
  modifiersCount?: number | null;
  nestedModifiers?: number | null;
  nestedProducts?: number | null;
  priority?: number | null;
  children?: MenuTreeNode[];
};

export type FlattenedMenuNode = MenuTreeNode & {
  depth: number;
  hasChildren: boolean;
  isExpanded: boolean;
};

type SizeLookup = Map<string, { name?: string | null; isDefault?: boolean | null }>;

const toClassification = (value?: string | null): MenuClassification => {
  const normalized = value?.trim().toLowerCase();
  switch (normalized) {
    case "dish":
    case "dishes":
      return "dish";
    case "good":
    case "goods":
    case "product":
    case "combo":
    case "compound":
      return "product";
    case "modifier":
      return "modifier";
    case "semi-finished":
    case "semifinished":
    case "semi_finished":
    case "prepack":
    case "prepacked":
    case "blank":
      return "semiFinished";
    case "service":
    case "services":
      return "service";
    default:
      return "unknown";
  }
};

const pickImage = (...sources: Array<string | null | undefined | (string | null | undefined)[]>): string | null => {
  for (const source of sources) {
    if (!source) continue;
    if (Array.isArray(source)) {
      const resolved = source.find((value) => Boolean(value?.trim()));
      if (resolved) {
        return resolved;
      }
      continue;
    }
    if (typeof source === "string" && source.trim().length > 0) {
      return source;
    }
  }
  return null;
};

const firstNumber = (values: Array<number | string | undefined | null>): number | null => {
  for (const value of values) {
    if (value === null || value === undefined) continue;
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
};

const resolveGroupPath = (
  group: NomenclatureGroup,
  groupMap: Map<string, NomenclatureGroup>,
  cache: Map<string, string[]>,
): string[] => {
  if (cache.has(group.id)) {
    return cache.get(group.id)!;
  }
  const parentId = group.parentGroup ?? undefined;
  const parent = parentId ? groupMap.get(parentId) : undefined;
  const path = parent ? [...resolveGroupPath(parent, groupMap, cache), group.name] : [group.name];
  cache.set(group.id, path);
  return path;
};

const normalizeNomenclatureSizeNodes = (
  product: NomenclatureProduct,
  sizeLookup: SizeLookup,
  path: string[],
): MenuTreeNode[] => {
  const entries = product.sizePrices ?? [];
  const shouldHideSizes =
    entries.length <= 1 &&
    entries.every((entry) => {
      const id = entry.sizeId ?? undefined;
      if (!id) return true;
      const meta = sizeLookup.get(id);
      if (meta && meta.isDefault !== undefined) {
        return Boolean(meta.isDefault);
      }
      return true;
    });

  if (shouldHideSizes) {
    return [];
  }

  return entries.map((entry, index) => {
    const id = entry.sizeId ?? `size-${index}`;
    const sizeMeta = (typeof id === "string" && sizeLookup.get(id)) || undefined;
    const sizeName = sizeMeta?.name ?? `Размер ${index + 1}`;
    return {
      treeId: `v1-size-${product.id}-${id}-${index}`,
      entityId: typeof id === "string" ? id : undefined,
      name: sizeName ?? "Размер",
      source: "v1",
      kind: "size",
      groupName: product.name ?? undefined,
      groupPath: path,
      image: null,
      price: entry.price?.currentPrice ?? null,
      article: null,
    };
  });
};

const normalizeModifierNodeName = (
  modifierProduct?: NomenclatureProduct,
  modifierId?: string | null,
  fallbackIndex?: number,
) => modifierProduct?.name ?? (modifierId ? `Модификатор ${modifierId}` : `Модификатор #${fallbackIndex ?? 1}`);

const buildNomenclatureModifierNodes = (
  product: NomenclatureProduct,
  productLookup: Map<string, NomenclatureProduct>,
  path: string[],
): MenuTreeNode[] => {
  const simple = product.modifiers ?? [];
  const grouped = product.groupModifiers ?? [];
  const nodes: MenuTreeNode[] = [];
  let counter = 0;

  const appendModifier = (modifierId?: string | null) => {
    counter += 1;
    const modifierProduct = modifierId ? productLookup.get(modifierId) : undefined;
    const entityId = modifierId ?? modifierProduct?.id ?? null;
    nodes.push({
      treeId: `v1-mod-${product.id}-${entityId ?? counter}-${counter}`,
      entityId,
      name: normalizeModifierNodeName(modifierProduct, entityId, counter),
      source: "v1",
      kind: "modifier",
      classification: "modifier",
      groupName: product.name ?? undefined,
      groupPath: path,
      article: modifierProduct?.code ?? undefined,
      price: modifierProduct?.sizePrices?.[0]?.price?.currentPrice ?? null,
      image: pickImage(modifierProduct?.imageLinks),
    });
  };

  simple.forEach((modifier) => appendModifier(modifier.id ?? null));
  grouped.forEach((group) => {
    (group.childModifiers ?? []).forEach((child) => appendModifier(child.id ?? null));
  });

  return nodes;
};

const sortTree = (nodes: MenuTreeNode[]) => {
  nodes.sort((a, b) => {
    if (a.kind !== b.kind) {
      return KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
    }
    if ((a.priority ?? 0) !== (b.priority ?? 0)) {
      return (a.priority ?? 0) - (b.priority ?? 0);
    }
    return a.name.localeCompare(b.name, "ru");
  });
  nodes.forEach((node) => {
    if (node.children?.length) {
      sortTree(node.children);
    }
    if (node.children?.length) {
      let productCount = 0;
      let modifierCount = 0;
      node.children.forEach((child) => {
        if (child.kind === "product") {
          productCount += 1;
        }
        if (child.kind === "modifier") {
          modifierCount += 1;
        }
        if (child.nestedProducts) {
          productCount += child.nestedProducts;
        }
        if (child.nestedModifiers) {
          modifierCount += child.nestedModifiers;
        }
      });
      node.nestedProducts = productCount || null;
      node.nestedModifiers = modifierCount || null;
    }
  });
};

export const normalizeNomenclature = (payload: NomenclatureResponse): MenuTreeNode[] => {
  const groups = payload.groups ?? [];
  const products = payload.products ?? [];
  const sizeLookup: SizeLookup = new Map();
  (payload.sizes ?? []).forEach((size) => {
    if (size.id) {
      sizeLookup.set(size.id, { name: size.name, isDefault: size.isDefault });
    }
  });

  const groupMap = new Map<string, NomenclatureGroup>();
  groups.forEach((group) => {
    groupMap.set(group.id, group);
  });
  const groupPathCache = new Map<string, string[]>();

  const groupNodes = new Map<string, MenuTreeNode>();
  const roots: MenuTreeNode[] = [];

  const sortedGroups = [...groups].filter((group) => !group.isGroupModifier && !group.isDeleted);
  sortedGroups.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  sortedGroups.forEach((group) => {
    const path = resolveGroupPath(group, groupMap, groupPathCache);
    const node: MenuTreeNode = {
      treeId: `v1-group-${group.id}`,
      entityId: group.id,
      name: group.name,
      source: "v1",
      kind: "group",
      article: group.code ?? undefined,
      image: pickImage(group.imageLinks),
      priority: group.order ?? null,
      groupPath: path,
      children: [],
    };
    groupNodes.set(group.id, node);
  });

  groupNodes.forEach((node, groupId) => {
    const group = groupMap.get(groupId);
    if (group?.parentGroup && groupNodes.has(group.parentGroup)) {
      const parent = groupNodes.get(group.parentGroup)!;
      parent.children = parent.children ?? [];
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  });

  const productLookup = new Map<string, NomenclatureProduct>();
  products.forEach((product) => {
    productLookup.set(product.id, product);
  });

  const sortedProducts = [...products].filter((product) => !product.isDeleted);
  sortedProducts.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  sortedProducts.forEach((product) => {
    const parentGroupId = product.parentGroup ?? product.groupId ?? undefined;
    const parentGroupNode = parentGroupId ? groupNodes.get(parentGroupId) : undefined;
    const groupPath = parentGroupNode?.groupPath ?? [];
    const nodePath = [...groupPath, product.name ?? "Позиция"];
    const sizeNodes = normalizeNomenclatureSizeNodes(product, sizeLookup, nodePath);
    const modifierNodes = buildNomenclatureModifierNodes(product, productLookup, nodePath);
    const children = [...sizeNodes, ...modifierNodes];

    const productNode: MenuTreeNode = {
      treeId: `v1-product-${product.id}`,
      entityId: product.id,
      name: product.name ?? "Без названия",
      source: "v1",
      kind: "product",
      classification: toClassification(product.type),
      article: product.code ?? undefined,
      description: product.description ?? undefined,
      price: product.sizePrices?.[0]?.price?.currentPrice ?? null,
      image: pickImage(product.imageLinks),
      modifiersCount: modifierNodes.length || null,
      groupName: parentGroupNode?.name ?? undefined,
      groupPath: groupPath.length ? groupPath : undefined,
      children: children.length ? children : undefined,
      priority: product.order ?? null,
    };

    if (parentGroupNode) {
      parentGroupNode.children = parentGroupNode.children ?? [];
      parentGroupNode.children.push(productNode);
    } else {
      roots.push(productNode);
    }
  });

  sortTree(roots);
  return roots;
};

const extractCategories = (menu: ExternalMenuResponse): ExternalMenuCategory[] => {
  const fromGroups = menu.itemGroups ?? [];
  const fromCategories = menu.itemCategories ?? [];
  if (fromGroups.length) return fromGroups;
  if (fromCategories.length) return fromCategories;
  return [];
};

const resolveExternalEntityId = (item: ExternalMenuItem, fallback: number) => {
  const value = item.id ?? item.itemId ?? item.sku ?? item.code;
  if (value === null || value === undefined) {
    return `item-${fallback}`;
  }
  return String(value);
};

const collectExternalModifierGroups = (item: ExternalMenuItem): ExternalMenuModifierGroup[] => {
  const groups: ExternalMenuModifierGroup[] = [];
  if (item.modifiers?.length) groups.push(...item.modifiers);
  if (item.groupModifiers?.length) groups.push(...item.groupModifiers);
  if (item.itemModifierGroups?.length) groups.push(...item.itemModifierGroups);
  (item.itemSizes ?? item.sizes ?? []).forEach((size) => {
    if (size?.itemModifierGroups?.length) {
      groups.push(...size.itemModifierGroups);
    }
  });
  return groups;
};

type ExternalModifierLike = {
  id?: string | number | null;
  itemId?: string | null;
  name?: string | null;
  sku?: string | null;
  description?: string | null;
  prices?: Array<{ price?: number | null }>;
  buttonImageUrl?: string | null;
};

const extractExternalModifierNodes = (
  productNode: MenuTreeNode,
  item: ExternalMenuItem,
): MenuTreeNode[] => {
  const groups = collectExternalModifierGroups(item);
  const map = new Map<string, MenuTreeNode>();
  let counter = 0;

  const pushModifier = (modifier: ExternalModifierLike | undefined) => {
    counter += 1;
    const entityId =
      (modifier?.itemId && String(modifier.itemId)) ||
      (modifier?.id !== undefined && modifier?.id !== null ? String(modifier.id) : undefined);
    const key = entityId ?? `anon-${counter}`;
    if (map.has(key)) return;
    const priceCandidate = firstNumber(
      (modifier?.prices ?? []).map((entry) => (entry ? entry.price ?? null : null)),
    );
    map.set(key, {
      treeId: `v2-mod-${productNode.treeId}-${key}-${counter}`,
      entityId,
      name: modifier?.name ?? (entityId ? `Модификатор ${entityId}` : `Модификатор #${counter}`),
      source: "v2",
      kind: "modifier",
      classification: "modifier",
      groupName: productNode.name,
      groupPath: productNode.groupPath ? [...productNode.groupPath, productNode.name] : [productNode.name],
      article: modifier?.sku ?? undefined,
      description: modifier?.description ?? undefined,
      image: pickImage(modifier?.buttonImageUrl),
      price: priceCandidate,
    });
  };

  groups.forEach((group) => {
    const items = (group as unknown as { items?: ExternalModifierLike[] })?.items ?? [];
    items.forEach((modifier) => pushModifier(modifier));
    (group.childModifiers ?? []).forEach((modifier) => pushModifier({ id: modifier.id ?? null }));
  });

  return Array.from(map.values());
};

const extractExternalSizeNodes = (productNode: MenuTreeNode, item: ExternalMenuItem): MenuTreeNode[] => {
  const sizes = item.itemSizes ?? item.sizes ?? [];
  const shouldHideSizes =
    sizes.length <= 1 &&
    sizes.every((size) => {
      const candidate = size as { isDefault?: boolean | null };
      if (typeof candidate?.isDefault === "boolean") {
        return candidate.isDefault;
      }
      return true;
    });

  if (shouldHideSizes) {
    return [];
  }

  return sizes.map((size, index) => {
    const entityId =
      (size && typeof size.id === "string" && size.id) ||
      (size && typeof size.sizeId === "string" && size.sizeId) ||
      undefined;
    const priceCandidate = firstNumber([
      (size as { price?: number | string | null })?.price ?? null,
      ...(((size as { prices?: Array<{ price?: number | null }> })?.prices ?? []).map((entry) =>
        entry ? entry.price ?? null : null,
      )),
    ]);
    return {
      treeId: `v2-size-${productNode.treeId}-${entityId ?? index}-${index}`,
      entityId,
      name: (size as { sizeName?: string | null })?.sizeName ?? `Размер ${index + 1}`,
      source: "v2",
      kind: "size",
      classification: undefined,
      article: (size as { sku?: string | null })?.sku ?? undefined,
      groupName: productNode.name,
      groupPath: productNode.groupPath ? [...productNode.groupPath, productNode.name] : [productNode.name],
      price: priceCandidate,
      image: pickImage((size as { buttonImageUrl?: string | null })?.buttonImageUrl),
    };
  });
};

const resolveExternalPrice = (item: ExternalMenuItem): number | null => {
  const candidates: Array<number | string | null | undefined> = [];
  const sizes = item.itemSizes ?? item.sizes ?? [];
  sizes.forEach((size) => {
    const directPrice = (size as { price?: number | string | null })?.price;
    if (directPrice !== undefined) candidates.push(directPrice);
    const entries = (size as { prices?: Array<{ price?: number | null }> })?.prices ?? [];
    entries.forEach((entry) => candidates.push(entry?.price ?? null));
  });
  const modifierGroups = item.itemModifierGroups ?? [];
  modifierGroups.forEach((group) => {
    const entries = (group as unknown as { prices?: Array<{ price?: number | null }> })?.prices ?? [];
    entries.forEach((entry) => candidates.push(entry?.price ?? null));
  });
  const sizePrices = item.sizePrices ?? [];
  sizePrices.forEach((entry) => {
    candidates.push(entry?.price?.currentPrice ?? entry?.price?.price ?? null);
  });
  return firstNumber(candidates);
};

const createExternalMenuItemNode = (
  item: ExternalMenuItem,
  index: number,
  groupNode: MenuTreeNode,
): MenuTreeNode => {
  const entityId = resolveExternalEntityId(item, index);
  const childPath = groupNode.groupPath ?? [groupNode.name];
  const productNode: MenuTreeNode = {
    treeId: `v2-product-${groupNode.treeId}-${entityId}`,
    entityId,
    name: item.name ?? item.sku ?? `Позиция ${index + 1}`,
    source: "v2",
    kind: "product",
    classification: toClassification(item.type),
    article: item.sku ?? item.code ?? undefined,
    description: item.description ?? undefined,
    groupName: groupNode.name,
    groupPath: childPath,
    image: pickImage(item.buttonImageUrl, item.imageUrl, item.imageLinks),
    price: resolveExternalPrice(item),
    priority: index,
  };

  const sizeNodes = extractExternalSizeNodes(productNode, item);
  const modifierNodes = extractExternalModifierNodes(productNode, item);
  const children = [...sizeNodes, ...modifierNodes];
  if (children.length) {
    productNode.children = children;
  }
  if (modifierNodes.length) {
    productNode.modifiersCount = modifierNodes.length;
  }
  return productNode;
};

export const normalizeExternalMenu = (menu: ExternalMenuResponse): MenuTreeNode[] => {
  const categories = extractCategories(menu);
  const roots: MenuTreeNode[] = [];

  categories.forEach((category, index) => {
    const groupNode: MenuTreeNode = {
      treeId: `v2-group-${category.id ?? index}`,
      entityId: category.id ? String(category.id) : undefined,
      name: category.name ?? `Категория ${index + 1}`,
      source: "v2",
      kind: "group",
      article: null,
      description: category.description ?? undefined,
      image: pickImage(category.buttonImageUrl),
      priority: index,
      groupPath: [category.name ?? `Категория ${index + 1}`],
      children: [],
    };
    const items = (category.items ?? []) as ExternalMenuItem[];
    items.forEach((item, itemIndex) => {
      const productNode = createExternalMenuItemNode(item, itemIndex, groupNode);
      groupNode.children?.push(productNode);
    });
    roots.push(groupNode);
  });

  sortTree(roots);
  return roots;
};

export const flattenMenuTree = (
  nodes: MenuTreeNode[],
  expanded: Set<string>,
  depth = 0,
): FlattenedMenuNode[] => {
  const rows: FlattenedMenuNode[] = [];
  nodes.forEach((node) => {
    const hasChildren = Boolean(node.children?.length);
    const isExpanded = hasChildren ? expanded.has(node.treeId) : false;
    rows.push({
      ...node,
      depth,
      hasChildren,
      isExpanded,
    });
    if (hasChildren && isExpanded) {
      rows.push(...flattenMenuTree(node.children ?? [], expanded, depth + 1));
    }
  });
  return rows;
};

export const filterMenuTree = (
  nodes: MenuTreeNode[],
  predicate: (node: MenuTreeNode) => boolean,
): MenuTreeNode[] => {
  const result: MenuTreeNode[] = [];
  nodes.forEach((node) => {
    const filteredChildren = node.children ? filterMenuTree(node.children, predicate) : [];
    const matches = predicate(node);
    if (matches || filteredChildren.length) {
      result.push({
        ...node,
        children: filteredChildren.length ? filteredChildren : undefined,
      });
    }
  });
  return result;
};

export const countProducts = (nodes: MenuTreeNode[]): number => {
  let count = 0;
  nodes.forEach((node) => {
    if (node.kind === "product") {
      count += 1;
    }
    if (node.children?.length) {
      count += countProducts(node.children);
    }
  });
  return count;
};

export const collectDefaultExpanded = (nodes: MenuTreeNode[]): Set<string> => {
  const expanded = new Set<string>();
  const walk = (list: MenuTreeNode[], depth: number) => {
    list.forEach((node) => {
      if (node.kind === "group" && depth === 0) {
        expanded.add(node.treeId);
      }
      if (node.children?.length) {
        walk(node.children, depth + 1);
      }
    });
  };
  walk(nodes, 0);
  return expanded;
};

export const collectAllExpanded = (nodes: MenuTreeNode[]): Set<string> => {
  const expanded = new Set<string>();
  const walk = (list: MenuTreeNode[]) => {
    list.forEach((node) => {
      if (node.children?.length) {
        expanded.add(node.treeId);
        walk(node.children);
      }
    });
  };
  walk(nodes);
  return expanded;
};
