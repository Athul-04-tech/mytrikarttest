import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Layers,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  ChevronLeft,
  Loader2,
  Search,
  X,
  FolderTree,
} from 'lucide-react';
import {
  nodeHasChildren,
  findCategoryTrail,
  flattenCategoryTreeWithPaths,
  formatCategoryPath,
  sortCategoriesByName,
  sortCategoryTree,
} from '../../utils/categoryUtils';

/**
 * Single switch controlling whether category selection is restricted to leaf nodes
 * (categories with no sub-categories). Set to false if parent categories should be selectable.
 */
export const REQUIRE_LEAF_CATEGORY = true;

function HighlightedPath({ text, query }) {
  const q = query.trim();
  if (!q) return <span>{text}</span>;
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const parts = [];
  let cursor = 0;

  while (cursor < text.length) {
    const matchIndex = lowerText.indexOf(lowerQ, cursor);
    if (matchIndex === -1) {
      parts.push(<span key={cursor}>{text.slice(cursor)}</span>);
      break;
    }
    if (matchIndex > cursor) {
      parts.push(<span key={cursor}>{text.slice(cursor, matchIndex)}</span>);
    }
    parts.push(
      <mark
        key={`m-${matchIndex}`}
        className="bg-[#FFF3EC] text-[#FA661C] font-extrabold rounded px-0.5"
      >
        {text.slice(matchIndex, matchIndex + q.length)}
      </mark>
    );
    cursor = matchIndex + q.length;
  }

  return <span>{parts}</span>;
}

export default function CategoryPickerSection({
  selectedCategory,
  onSelectCategory,
  hasFilledAttributes,
  categoriesTree = [],
  isLoadingCategories = false,
}) {
  const [confirmPendingCategory, setConfirmPendingCategory] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSearchIndex, setActiveSearchIndex] = useState(-1);

  // Inline browser state
  const [isBrowseOpen, setIsBrowseOpen] = useState(false);
  const [openedFromNonLeafEdit, setOpenedFromNonLeafEdit] = useState(false);
  const [browseTrailIds, setBrowseTrailIds] = useState([]);
  const [mobileDepth, setMobileDepth] = useState(0);

  const triggerRef = useRef(null);
  const columnItemRefs = useRef({});

  const sortedCategoriesTree = useMemo(() => {
    return sortCategoryTree(categoriesTree);
  }, [categoriesTree]);

  const hasApiCategories = sortedCategoriesTree.length > 0;

  const flattenedCategories = useMemo(() => {
    return flattenCategoryTreeWithPaths(sortedCategoriesTree);
  }, [sortedCategoriesTree]);

  // Maximum 8 results, matching any level/part of the path, sorted A-Z by fullPath
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const matching = flattenedCategories
      .filter((entry) => entry.fullPath.toLowerCase().includes(q))
      .map((entry) => ({ ...entry, _origName: entry.name, name: entry.fullPath }));
    return sortCategoriesByName(matching)
      .slice(0, 8)
      .map(({ _origName, ...entry }) => ({ ...entry, name: _origName }));
  }, [flattenedCategories, searchQuery]);

  useEffect(() => {
    setActiveSearchIndex(-1);
  }, [searchQuery]);

  // Selected full path string (from tree first, then product.category_path, then name)
  const selectedFullPath = useMemo(() => {
    if (!selectedCategory) return '';
    if (hasApiCategories && selectedCategory.id != null) {
      const trail = findCategoryTrail(sortedCategoriesTree, { id: selectedCategory.id });
      if (trail.length > 0) {
        return trail.map((node) => node.name).join(' › ');
      }
    }
    if (Array.isArray(selectedCategory.category_path) && selectedCategory.category_path.length > 0) {
      return formatCategoryPath(selectedCategory.category_path, selectedCategory.name);
    }
    return selectedCategory.displayName || selectedCategory.name || selectedCategory.subCategory || '';
  }, [selectedCategory, sortedCategoriesTree, hasApiCategories]);

  const selectedHasChildren = useMemo(() => {
    if (!selectedCategory) return false;
    if (hasApiCategories && selectedCategory.id != null) {
      const match = flattenedCategories.find(
        (item) => String(item.id) === String(selectedCategory.id)
      );
      if (match) return match.hasChildren;
    }
    return nodeHasChildren(selectedCategory);
  }, [selectedCategory, flattenedCategories, hasApiCategories]);

  // Build browse columns dynamically from browseTrailIds
  const browseColumns = useMemo(() => {
    if (!hasApiCategories) return [];
    const cols = [];
    let currentOptions = sortedCategoriesTree;
    let levelIndex = 0;

    while (Array.isArray(currentOptions) && currentOptions.length > 0) {
      const activeId = browseTrailIds[levelIndex];
      const activeNode =
        activeId !== undefined && activeId !== null
          ? currentOptions.find((item) => String(item.id) === String(activeId)) || null
          : null;

      cols.push({
        depth: levelIndex,
        options: currentOptions,
        activeNode,
      });

      if (activeNode && Array.isArray(activeNode.children) && activeNode.children.length > 0) {
        currentOptions = activeNode.children;
        levelIndex += 1;
      } else {
        break;
      }
    }

    return cols;
  }, [hasApiCategories, sortedCategoriesTree, browseTrailIds]);

  // Highlighted trail and deepest highlighted node inside the inline browser
  const highlightedTrail = useMemo(() => {
    const nodes = [];
    for (const col of browseColumns) {
      if (col.activeNode) {
        nodes.push(col.activeNode);
      } else {
        break;
      }
    }
    return nodes;
  }, [browseColumns]);

  const highlightedNode =
    highlightedTrail.length > 0 ? highlightedTrail[highlightedTrail.length - 1] : null;
  const highlightedHasChildren = nodeHasChildren(highlightedNode);
  const canConfirmSelection = Boolean(
    highlightedNode && (!REQUIRE_LEAF_CATEGORY || !highlightedHasChildren)
  );

  const commitCategorySelection = useCallback(
    (target) => {
      if (!target) return;
      setIsBrowseOpen(false);
      setOpenedFromNonLeafEdit(false);
      setSearchQuery('');
      if (selectedCategory && String(target.id) === String(selectedCategory.id)) {
        return;
      }
      if (hasFilledAttributes) {
        setConfirmPendingCategory(target);
      } else {
        onSelectCategory(target);
      }
    },
    [selectedCategory, hasFilledAttributes, onSelectCategory]
  );

  const confirmChange = () => {
    if (confirmPendingCategory) {
      onSelectCategory(confirmPendingCategory);
      setConfirmPendingCategory(null);
    }
  };

  const openBrowseInline = (initialNode = null) => {
    const targetNode = initialNode || selectedCategory;
    let initialTrail = [];
    if (targetNode?.id != null && hasApiCategories) {
      initialTrail = findCategoryTrail(sortedCategoriesTree, { id: targetNode.id }).map((n) => n.id);
    }
    setBrowseTrailIds(initialTrail);
    setOpenedFromNonLeafEdit(
      Boolean(!initialNode && selectedCategory && selectedHasChildren)
    );
    if (initialTrail.length > 0) {
      const lastNode = findCategoryTrail(sortedCategoriesTree, {
        id: initialTrail[initialTrail.length - 1],
      }).pop();
      const maxColIdx = nodeHasChildren(lastNode)
        ? initialTrail.length
        : Math.max(0, initialTrail.length - 1);
      setMobileDepth(maxColIdx);
    } else {
      setMobileDepth(0);
    }
    setIsBrowseOpen(true);

    // Scroll pre-selected rows into view inside their columns
    requestAnimationFrame(() => {
      initialTrail.forEach((id, depth) => {
        const col = sortedCategoriesTree;
        if (!col) return;
        const el = columnItemRefs.current[`selected-${depth}-${id}`];
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ block: 'nearest' });
        }
      });
    });
  };

  const closeBrowseInline = useCallback(() => {
    setIsBrowseOpen(false);
    setOpenedFromNonLeafEdit(false);
    requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  }, []);

  const toggleBrowseInline = () => {
    if (isBrowseOpen) {
      closeBrowseInline();
    } else {
      openBrowseInline();
    }
  };

  // Escape closes inline browser (click outside does not close it)
  useEffect(() => {
    if (!isBrowseOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeBrowseInline();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isBrowseOpen, closeBrowseInline]);

  const handleBrowseItemClick = (cat, depthIndex) => {
    setBrowseTrailIds((prev) => [...prev.slice(0, depthIndex), cat.id]);
    if (nodeHasChildren(cat)) {
      setMobileDepth(depthIndex + 1);
    }
  };

  const handleColumnItemKeyDown = (e, colDepth, itemIdx, cat) => {
    const col = browseColumns[colDepth];
    if (!col) return;
    const count = col.options.length;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIdx = (itemIdx + 1) % count;
      const nextCat = col.options[nextIdx];
      setBrowseTrailIds((prev) => [...prev.slice(0, colDepth), nextCat.id]);
      columnItemRefs.current[`${colDepth}-${nextIdx}`]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevIdx = (itemIdx - 1 + count) % count;
      const prevCat = col.options[prevIdx];
      setBrowseTrailIds((prev) => [...prev.slice(0, colDepth), prevCat.id]);
      columnItemRefs.current[`${colDepth}-${prevIdx}`]?.focus();
    } else if (e.key === 'ArrowRight') {
      if (nodeHasChildren(cat)) {
        e.preventDefault();
        setBrowseTrailIds((prev) => [...prev.slice(0, colDepth), cat.id]);
        requestAnimationFrame(() => {
          columnItemRefs.current[`${colDepth + 1}-0`]?.focus();
        });
      }
    } else if (e.key === 'ArrowLeft') {
      if (colDepth > 0) {
        e.preventDefault();
        const parentCol = browseColumns[colDepth - 1];
        const parentIdx = parentCol
          ? parentCol.options.findIndex(
              (item) => String(item.id) === String(browseTrailIds[colDepth - 1])
            )
          : 0;
        const safeIdx = parentIdx >= 0 ? parentIdx : 0;
        setBrowseTrailIds((prev) => prev.slice(0, colDepth));
        requestAnimationFrame(() => {
          columnItemRefs.current[`${colDepth - 1}-${safeIdx}`]?.focus();
        });
      }
    }
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Escape') {
      setSearchQuery('');
      return;
    }
    if (searchResults.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSearchIndex((prev) => (prev + 1) % searchResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSearchIndex((prev) => (prev - 1 + searchResults.length) % searchResults.length);
    } else if (e.key === 'Enter' && activeSearchIndex >= 0) {
      e.preventDefault();
      const chosen = searchResults[activeSearchIndex];
      if (chosen) {
        handleSearchResultSelect(chosen);
      }
    }
  };

  const handleSearchResultSelect = (entry) => {
    if (REQUIRE_LEAF_CATEGORY && entry.hasChildren) {
      setSearchQuery('');
      openBrowseInline(entry.node);
      return;
    }
    commitCategorySelection(entry.node);
  };

  const currentMobileColumn =
    browseColumns[Math.min(mobileDepth, Math.max(0, browseColumns.length - 1))] || null;

  return (
    <section className="bg-white rounded-3xl border border-[#EAE3DC] p-4 sm:p-5 shadow-xs relative">
      {/* Category Change Confirmation Modal */}
      {confirmPendingCategory &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A2A1F]/70 backdrop-blur-xs animate-fadeIn">
            <div className="bg-white border border-[#FF811A]/50 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 animate-scaleUp text-xs">
              <div className="flex items-center space-x-3 text-[#D7263D]">
                <div className="p-2.5 rounded-2xl bg-[#FDE8EA] border border-[#D7263D]/30">
                  <AlertTriangle className="w-5 h-5 text-[#D7263D]" />
                </div>
                <div>
                  <h4 className="font-['Outfit'] font-black text-base text-[#FA661C]">
                    Switch Product Category?
                  </h4>
                  <p className="text-[11px] text-[#6B6058]">Admin Schema Reset Warning</p>
                </div>
              </div>

              <p className="text-xs text-[#6B6058] leading-relaxed">
                Switching from{' '}
                <strong className="text-[#FA661C]">
                  {selectedFullPath || selectedCategory?.name}
                </strong>{' '}
                to{' '}
                <strong className="text-[#FA661C]">
                  {confirmPendingCategory.displayName || confirmPendingCategory.name}
                </strong>{' '}
                will clear current attribute selections to load the standardized attributes defined for the new category.
              </p>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-[#EAE3DC]">
                <button
                  type="button"
                  onClick={() => setConfirmPendingCategory(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-[#6B6058] bg-[#FFFFFF] hover:bg-[#FFF3EC] border border-[#EAE3DC] btn-interactive cursor-pointer"
                >
                  Keep Current
                </button>
                <button
                  type="button"
                  onClick={confirmChange}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-[#FFFFFF] bg-[#D7263D] hover:bg-[#A93226] btn-interactive shadow-xs cursor-pointer"
                >
                  Confirm &amp; Switch Category
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Compact Section Header */}
      <div className="flex items-center space-x-2.5 pb-3 border-b border-[#EAE3DC]">
        <div className="p-2 rounded-xl bg-[#FFF3EC] border border-[#FA661C]/20 text-[#FA661C]">
          <Layers className="w-4 h-4" />
        </div>
        <div>
          <h2 className="font-['Outfit'] text-base sm:text-lg font-extrabold text-[#FA661C] tracking-tight">
            1. Category &amp; Standard Classification
          </h2>
          <p className="text-xs text-[#6B6058]">
            Choose the standardized product category for attributes and tax rules.
          </p>
        </div>
      </div>

      {/* Body */}
      <div className="mt-3 space-y-3">
        {isLoadingCategories ? (
          <div className="flex items-center space-x-2 text-xs font-bold text-[#FA661C] py-3 justify-center">
            <Loader2 className="w-4 h-4 animate-spin text-[#FA661C]" />
            <span>Loading categories...</span>
          </div>
        ) : !hasApiCategories && !selectedCategory ? (
          <div className="p-5 rounded-2xl border border-dashed border-[#EAE3DC] bg-[#FFF8F2]/50 text-center space-y-1">
            <h4 className="font-['Outfit'] font-bold text-sm text-[#FA661C]">
              No Product Categories Available
            </h4>
            <p className="text-xs text-[#6B6058]">
              An administrator must create catalog categories before products can be classified.
            </p>
          </div>
        ) : (
          <>
            {/* Search Bar — ALWAYS visible at the top in both states */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="relative flex-1">
                <label htmlFor="seller-category-search" className="sr-only">
                  Search your product type
                </label>
                <Search
                  className="w-4 h-4 text-[#6B6058] absolute left-3 top-2.5 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="seller-category-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search your product type (e.g. Shirts, Headphones)"
                  className="w-full border border-[#EAE3DC] rounded-xl pl-9 pr-9 py-2 text-xs font-medium text-[#1A2420] bg-[#FFF8F2]/30 focus:outline-none focus:border-[#FA661C]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear category search"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-2 text-[#6B6058] hover:text-[#FA661C] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {!selectedCategory && hasApiCategories && (
                <button
                  ref={triggerRef}
                  type="button"
                  aria-expanded={isBrowseOpen}
                  onClick={toggleBrowseInline}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#FA661C] hover:bg-[#E0530B] text-white text-xs font-extrabold transition-colors cursor-pointer shadow-xs shrink-0"
                >
                  <FolderTree className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{isBrowseOpen ? 'Close' : 'Browse all categories'}</span>
                </button>
              )}
            </div>

            {/* Search Results Dropdown (max 8, highlighted, A-Z) */}
            {searchQuery.trim() && (
              <div
                data-testid="category-search-results"
                className="border border-[#EAE3DC] rounded-2xl bg-white shadow-sm max-h-64 overflow-y-auto divide-y divide-[#EAE3DC]/60"
              >
                {searchResults.length === 0 ? (
                  <p className="text-xs text-[#6B6058] px-4 py-2.5">
                    No categories match &ldquo;{searchQuery.trim()}&rdquo;.
                  </p>
                ) : (
                  searchResults.map((entry, idx) => (
                    <button
                      key={entry.id}
                      type="button"
                      aria-label={entry.fullPath}
                      onClick={() => handleSearchResultSelect(entry)}
                      className={`w-full px-4 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        idx === activeSearchIndex
                          ? 'bg-[#FFF3EC] text-[#FA661C] font-bold'
                          : 'text-[#1A1A1A] hover:bg-[#FFF8F2]'
                      }`}
                    >
                      <HighlightedPath text={entry.fullPath} query={searchQuery} />
                      {entry.hasChildren && (
                        <ChevronRight className="w-3.5 h-3.5 text-[#6B6058] shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  ))
                )}
              </div>
            )}

            {/* STATE 2: Category Chosen — ONE compact line with orange filled Change / Close button */}
            {selectedCategory && (
              <div
                data-testid="selected-category-path-banner"
                className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0 text-[#1A1A1A]">
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    Category: <strong>{selectedFullPath}</strong>
                  </span>
                </div>
                {hasApiCategories && (
                  <button
                    ref={triggerRef}
                    type="button"
                    aria-expanded={isBrowseOpen}
                    onClick={toggleBrowseInline}
                    className="px-4 py-1.5 rounded-xl bg-[#FA661C] hover:bg-[#E0530B] text-white text-xs font-extrabold transition-colors cursor-pointer shadow-xs shrink-0"
                  >
                    {isBrowseOpen ? 'Close' : 'Change'}
                  </button>
                )}
              </div>
            )}

            {/* INLINE CATEGORY BROWSER (no popup, opens inside card directly below) */}
            {isBrowseOpen && hasApiCategories && (
              <div
                role="region"
                aria-label="Category browser"
                data-testid="category-browse-inline"
                className="border border-[#EAE3DC] rounded-2xl overflow-hidden bg-white motion-safe:animate-fadeIn"
              >
                {/* Live Path Header */}
                <div className="px-4 py-2.5 border-b border-[#EAE3DC] bg-[#FFF8F2] flex items-center gap-2 min-w-0">
                  {mobileDepth > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextDepth = Math.max(0, mobileDepth - 1);
                        setMobileDepth(nextDepth);
                        setBrowseTrailIds((prev) => prev.slice(0, nextDepth));
                      }}
                      aria-label="Back to parent category"
                      className="md:hidden p-1 rounded-lg bg-white border border-[#EAE3DC] text-[#FA661C] hover:bg-[#FFF3EC] cursor-pointer shrink-0"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}
                  <p
                    data-testid="browse-live-path"
                    className="text-xs font-semibold text-[#FA661C] truncate"
                  >
                    {highlightedTrail.length > 0
                      ? highlightedTrail.map((n) => n.name).join(' › ')
                      : 'Choose a category'}
                  </p>
                </div>

                {/* Desktop Multi-Column Browser (>= 768px) — fixed ~280px height */}
                <div
                  data-testid="browse-desktop-columns"
                  className="hidden md:flex overflow-x-auto h-[280px] divide-x divide-[#EAE3DC] bg-white"
                >
                  {browseColumns.map((col) => (
                    <div
                      key={col.depth}
                      role="listbox"
                      aria-label={`Category level ${col.depth + 1}`}
                      data-testid={`browse-column-${col.depth + 1}`}
                      className="w-56 min-w-[200px] shrink-0 overflow-y-auto py-1.5"
                    >
                      {col.options.map((cat, idx) => {
                        const hasChildren = nodeHasChildren(cat);
                        const isHighlighted =
                          col.activeNode && String(col.activeNode.id) === String(cat.id);

                        return (
                          <button
                            key={cat.id}
                            ref={(el) => {
                              columnItemRefs.current[`${col.depth}-${idx}`] = el;
                            if (isHighlighted) {
                              columnItemRefs.current[`selected-${col.depth}-${cat.id}`] = el;
                            }
                            }}
                            type="button"
                            role="option"
                            aria-selected={Boolean(isHighlighted)}
                            onClick={() => handleBrowseItemClick(cat, col.depth)}
                            onKeyDown={(e) => handleColumnItemKeyDown(e, col.depth, idx, cat)}
                            className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FA661C] ${
                              isHighlighted
                                ? 'bg-[#FA661C] text-white font-bold'
                                : 'text-[#1A1A1A] hover:bg-[#FFF8F2] font-medium'
                            }`}
                          >
                            <span className="truncate">{cat.name}</span>
                            {hasChildren && (
                              <ChevronRight
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isHighlighted ? 'text-white' : 'text-[#6B6058]'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>

                {/* Mobile Single-Column Drill-Down (< 768px) — inside card */}
                <div
                  data-testid="browse-mobile-drilldown"
                  className="md:hidden h-[260px] overflow-y-auto divide-y divide-[#EAE3DC]/60 bg-white"
                >
                  {currentMobileColumn?.options.map((cat) => {
                    const hasChildren = nodeHasChildren(cat);
                    const isHighlighted =
                      currentMobileColumn.activeNode &&
                      String(currentMobileColumn.activeNode.id) === String(cat.id);

                    return (
                      <button
                        key={cat.id}
                        type="button"
                        role="option"
                        aria-selected={Boolean(isHighlighted)}
                        onClick={() => handleBrowseItemClick(cat, currentMobileColumn.depth)}
                        className={`w-full px-4 py-2.5 text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                          isHighlighted
                            ? 'bg-[#FFF3EC] text-[#FA661C] font-bold'
                            : 'text-[#1A1A1A] hover:bg-[#FFF8F2] font-medium'
                        }`}
                      >
                        <span className="truncate">{cat.name}</span>
                        {hasChildren && (
                          <ChevronRight className="w-4 h-4 text-[#6B6058] shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Slim Inline Footer */}
                <div className="px-4 py-2.5 border-t border-[#EAE3DC] bg-[#FFF8F2] flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-[#6B6058] font-medium">
                    {REQUIRE_LEAF_CATEGORY && highlightedNode && highlightedHasChildren && (
                      <span>
                        {openedFromNonLeafEdit
                          ? 'Please pick a more specific category'
                          : 'Choose a more specific category'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={closeBrowseInline}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-[#6B6058] bg-white hover:bg-[#FFF3EC] border border-[#EAE3DC] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!canConfirmSelection}
                      onClick={() => commitCategorySelection(highlightedNode)}
                      className={`px-4 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
                        canConfirmSelection
                          ? 'bg-[#FA661C] hover:bg-[#E0530B] text-white cursor-pointer shadow-xs'
                          : 'bg-[#EAE3DC] text-[#6B6058] cursor-not-allowed'
                      }`}
                    >
                      Select this category
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
