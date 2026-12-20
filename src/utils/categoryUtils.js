/**
 * Return a new array of categories sorted alphabetically by name (case-insensitive,
 * numeric-aware so "Size 2" precedes "Size 10"), with stable ID tie-breaking.
 * Never mutates the input array.
 */
export function sortCategoriesByName(list) {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    const nameA = String(a?.name ?? a?.path ?? '');
    const nameB = String(b?.name ?? b?.path ?? '');
    const cmp = nameA.localeCompare(nameB, undefined, { sensitivity: 'base', numeric: true });
    if (cmp !== 0) return cmp;
    return String(a?.id ?? '').localeCompare(String(b?.id ?? ''), undefined, { numeric: true });
  });
}

/**
 * Recursively return a new category tree with every level sorted by sortCategoriesByName.
 */
export function sortCategoryTree(tree) {
  if (!Array.isArray(tree)) return [];
  return sortCategoriesByName(tree).map((node) => {
    if (!node || !Array.isArray(node.children) || node.children.length === 0) {
      return node;
    }
    return {
      ...node,
      children: sortCategoryTree(node.children),
    };
  });
}

/**
 * Recursively gather all category IDs for a given node and its descendants (children, grandchildren, etc.)
 * @param {Object} node - Category object with { id, slug, children, ... }
 * @returns {Array<number|string>} Array of category IDs contained in the subtree
 */
export function getDescendantCategoryIds(node) {
  if (!node) return [];
  let ids = [node.id];
  if (Array.isArray(node.children)) {
    node.children.forEach((child) => {
      ids = ids.concat(getDescendantCategoryIds(child));
    });
  }
  return ids;
}

/**
 * Determine if a tree node has child categories using server has_children or children array.
 */
export function nodeHasChildren(node) {
  if (!node) return false;
  if (node.has_children === true) return true;
  return Array.isArray(node.children) && node.children.length > 0;
}

/**
 * Find the ordered ancestor trail [root, ..., targetNode] matching by unique ID first, or unique slug.
 * Never matches by name so duplicate category names ("Shirts") in separate branches never collide.
 */
export function findCategoryTrail(tree, { id = null, slug = null } = {}) {
  if (!Array.isArray(tree)) return [];
  const hasId = id !== null && id !== undefined && id !== '';
  const idStr = hasId ? String(id) : '';
  const hasSlug = Boolean(slug);
  const slugLower = hasSlug ? String(slug).toLowerCase() : '';

  for (const node of tree) {
    if (!node) continue;
    const matchesId = hasId && String(node.id) === idStr;
    const matchesSlug = hasSlug && node.slug && String(node.slug).toLowerCase() === slugLower;
    if (matchesId || matchesSlug) {
      return [node];
    }
    if (Array.isArray(node.children) && node.children.length > 0) {
      const childTrail = findCategoryTrail(node.children, { id, slug });
      if (childTrail.length > 0) {
        return [node, ...childTrail];
      }
    }
  }
  return [];
}

/**
 * Find a category node in a tree by unique ID or slug (never matches by name).
 */
export function findCategoryNodeByIdOrSlug(tree, target) {
  if (!Array.isArray(tree) || target == null || target === '') return null;
  const targetStr = String(target).toLowerCase();

  for (const node of tree) {
    if (!node) continue;
    if (
      String(node.id) === targetStr ||
      (node.slug && String(node.slug).toLowerCase() === targetStr)
    ) {
      return node;
    }
    if (Array.isArray(node.children) && node.children.length > 0) {
      const match = findCategoryNodeByIdOrSlug(node.children, target);
      if (match) return match;
    }
  }
  return null;
}

/**
 * Return the first leaf category node in a nested tree of arbitrary depth.
 */
export function findFirstLeafCategory(tree) {
  if (!Array.isArray(tree) || tree.length === 0) return null;
  let current = tree[0];
  const seen = new Set();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    if (Array.isArray(current.children) && current.children.length > 0) {
      current = current.children[0];
    } else {
      break;
    }
  }
  return current || null;
}

/**
 * Flatten a nested category tree with full ancestor paths for search and pickers.
 */
export function flattenCategoryTreeWithPaths(tree, ancestorNodes = []) {
  if (!Array.isArray(tree)) return [];
  const results = [];
  for (const node of tree) {
    if (!node || node.id === null || node.id === undefined) continue;
    const pathNodes = [...ancestorNodes, { id: node.id, name: node.name, slug: node.slug }];
    const fullPath = pathNodes.map((item) => item.name).filter(Boolean).join(' › ');
    results.push({
      id: node.id,
      name: node.name,
      slug: node.slug,
      hasChildren: nodeHasChildren(node),
      depth: pathNodes.length,
      pathNodes,
      fullPath,
      node,
    });
    if (Array.isArray(node.children) && node.children.length > 0) {
      results.push(...flattenCategoryTreeWithPaths(node.children, pathNodes));
    }
  }
  return results;
}

/**
 * Format an ordered category_path [{id, name, slug}, ...] into "A › B › C",
 * falling back to category_name if absent.
 */
export function formatCategoryPath(categoryPath, fallbackName = '') {
  if (Array.isArray(categoryPath) && categoryPath.length > 0) {
    const names = categoryPath.map((node) => node?.name).filter(Boolean);
    if (names.length > 0) {
      return names.join(' › ');
    }
  }
  return fallbackName || '';
}

/**
 * Recursively gather all category IDs, slugs, and names for a given node and its descendants.
 * Maintained for legacy callers; callers filtering products should prefer getDescendantCategoryIds.
 */
export function getDescendantCategoryKeys(node) {
  const keys = {
    ids: new Set(),
    slugs: new Set(),
    names: new Set()
  };

  function traverse(n) {
    if (!n) return;
    if (n.id != null) keys.ids.add(String(n.id));
    if (n.slug) keys.slugs.add(String(n.slug).toLowerCase());
    if (n.name) keys.names.add(String(n.name).toLowerCase());

    if (Array.isArray(n.children)) {
      n.children.forEach(traverse);
    }
  }

  traverse(node);
  return keys;
}

/**
 * Build a full ancestor path ("A › B › C") for a flat admin category item,
 * preferring server-provided `parent_path` and falling back to walking `parent` IDs.
 */
export function buildAdminCategoryFullPath(cat, categories = []) {
  if (!cat) return '';
  if (Array.isArray(cat.parent_path) && cat.parent_path.length > 0) {
    const ancestorNames = cat.parent_path.map((node) => node?.name).filter(Boolean);
    const allNames = [...ancestorNames, cat.name].filter(Boolean);
    if (allNames.length > 0) {
      return allNames.join(' › ');
    }
  }

  const byId = new Map();
  if (Array.isArray(categories)) {
    categories.forEach((item) => {
      if (item && item.id != null) {
        byId.set(String(item.id), item);
      }
    });
  }

  const names = [cat.name].filter(Boolean);
  const visited = new Set([String(cat.id)]);
  let currentParentId = cat.parent;

  while (currentParentId != null && currentParentId !== '' && !visited.has(String(currentParentId))) {
    visited.add(String(currentParentId));
    const parentCat = byId.get(String(currentParentId));
    if (!parentCat) break;
    if (parentCat.name) {
      names.unshift(parentCat.name);
    }
    currentParentId = parentCat.parent;
  }

  return names.join(' › ');
}

/**
 * Collect string IDs of an admin category and all of its descendants at any depth.
 */
export function getAdminCategoryDescendantIds(rootId, categories = []) {
  const excluded = new Set();
  if (rootId == null || rootId === '') return excluded;
  excluded.add(String(rootId));
  if (!Array.isArray(categories)) return excluded;

  let added = true;
  while (added) {
    added = false;
    for (const item of categories) {
      if (!item || item.id == null || item.parent == null) continue;
      const itemIdStr = String(item.id);
      if (!excluded.has(itemIdStr) && excluded.has(String(item.parent))) {
        excluded.add(itemIdStr);
        added = true;
      }
    }
  }

  return excluded;
}

/**
 * Find a category node in a tree by ID, slug, or name.
 */
export function findCategoryNode(tree, target) {
  if (!Array.isArray(tree) || target == null || target === '') return null;
  const targetStr = String(target).toLowerCase();

  for (const node of tree) {
    if (
      String(node.id) === targetStr ||
      (node.slug && String(node.slug).toLowerCase() === targetStr) ||
      (node.name && String(node.name).toLowerCase() === targetStr)
    ) {
      return node;
    }
    if (Array.isArray(node.children) && node.children.length > 0) {
      const match = findCategoryNode(node.children, target);
      if (match) return match;
    }
  }

  return null;
}
