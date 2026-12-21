import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Layers,
  CheckCircle2,
  AlertTriangle,
  Info,
  ChevronRight,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import {
  nodeHasChildren,
  findCategoryTrail,
  flattenCategoryTreeWithPaths,
  formatCategoryPath,
  sortCategoryTree,
} from '../../utils/categoryUtils';

export default function CategoryPickerSection({
  selectedCategory,
  onSelectCategory,
  hasFilledAttributes,
  categoriesTree = [],
  isLoadingCategories = false
}) {
  const [confirmPendingCategory, setConfirmPendingCategory] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [drillTrailIds, setDrillTrailIds] = useState([]);

  const sortedCategoriesTree = useMemo(() => {
    return sortCategoryTree(categoriesTree);
  }, [categoriesTree]);

  // Sync drill-down trail whenever selectedCategory changes (including edit mode pre-fill)
  useEffect(() => {
    if (!selectedCategory?.id || sortedCategoriesTree.length === 0) {
      return;
    }
    const trail = findCategoryTrail(sortedCategoriesTree, { id: selectedCategory.id });
    if (trail.length > 0) {
      setDrillTrailIds(trail.map((node) => node.id));
    }
  }, [selectedCategory?.id, sortedCategoriesTree]);

  const handleCategoryClick = (cat, depthIndex = null) => {
    if (depthIndex !== null) {
      setDrillTrailIds((prev) => [...prev.slice(0, depthIndex), cat.id]);
    }
    if (cat.id === selectedCategory?.id) return;

    if (hasFilledAttributes) {
      setConfirmPendingCategory(cat);
    } else {
      onSelectCategory(cat);
    }
  };

  const confirmChange = () => {
    if (confirmPendingCategory) {
      const target = confirmPendingCategory;
      const trail = findCategoryTrail(sortedCategoriesTree, { id: target.id });
      if (trail.length > 0) {
        setDrillTrailIds(trail.map((node) => node.id));
      }
      onSelectCategory(target);
      setConfirmPendingCategory(null);
    }
  };

  const hasApiCategories = sortedCategoriesTree.length > 0;

  const activeTrailIds = useMemo(() => {
    if (drillTrailIds.length > 0) return drillTrailIds;
    if (selectedCategory?.id != null && hasApiCategories) {
      return findCategoryTrail(sortedCategoriesTree, { id: selectedCategory.id }).map((n) => n.id);
    }
    return [];
  }, [drillTrailIds, selectedCategory?.id, hasApiCategories, sortedCategoriesTree]);

  // Build N-level drill-down columns/tiers dynamically
  const drillLevels = useMemo(() => {
    if (!hasApiCategories) return [];
    const levels = [];
    let currentOptions = sortedCategoriesTree;
    let levelIndex = 0;

    while (Array.isArray(currentOptions) && currentOptions.length > 0) {
      const activeId = activeTrailIds[levelIndex];
      const activeNode =
        activeId !== undefined && activeId !== null
          ? currentOptions.find((item) => String(item.id) === String(activeId)) || null
          : null;

      levels.push({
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

    return levels;
  }, [hasApiCategories, sortedCategoriesTree, activeTrailIds]);

  const flattenedCategories = useMemo(() => {
    return flattenCategoryTreeWithPaths(sortedCategoriesTree);
  }, [sortedCategoriesTree]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return flattenedCategories.filter((entry) => entry.fullPath.toLowerCase().includes(q));
  }, [flattenedCategories, searchQuery]);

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
      const match = flattenedCategories.find((item) => String(item.id) === String(selectedCategory.id));
      if (match) return match.hasChildren;
    }
    return nodeHasChildren(selectedCategory);
  }, [selectedCategory, flattenedCategories, hasApiCategories]);

  return (
    <section className="bg-white rounded-3xl border border-[#EAE3DC] p-6 sm:p-8 shadow-xs relative">

      {/* Category Change Confirmation Modal */}
      {confirmPendingCategory && typeof document !== 'undefined' && createPortal(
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
                <p className="text-[11px] text-[#6B6058]">
                  Admin Schema Reset Warning
                </p>
              </div>
            </div>

            <p className="text-xs text-[#6B6058] leading-relaxed">
              Switching from <strong className="text-[#FA661C]">{selectedFullPath || selectedCategory?.name}</strong> to <strong className="text-[#FA661C]">{confirmPendingCategory.displayName || confirmPendingCategory.name}</strong> will clear current attribute selections to load the standardized attributes defined for the new category.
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

      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-[#EAE3DC]">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 rounded-2xl bg-[#FFF3EC] border border-[#FA661C]/20 text-[#FA661C]">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-['Outfit'] text-lg sm:text-xl font-extrabold text-[#FA661C] tracking-tight">
              1. Category &amp; Standard Classification
            </h2>
            <p className="text-xs text-[#6B6058]">
              Admin-governed category taxonomy determines dynamic attributes, variations, HSN, and GST rates.
            </p>
          </div>
        </div>

        {selectedCategory && (
          <span className="text-[10px] font-black uppercase tracking-wider bg-[#FFF3EC] text-[#FA661C] border border-[#FA661C]/20 px-3 py-1 rounded-full self-start sm:self-auto flex items-center space-x-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#FF811A]" />
            <span>Category Active: {selectedCategory.name || selectedCategory.subCategory}</span>
          </span>
        )}
      </div>

      {/* Interactive Category Search + Any-Depth Drill-Down */}
      <div className="mt-6 space-y-4">
        <label htmlFor="seller-category-search" className="block text-xs font-bold text-[#6B6058]">
          Select Standardized Product Category <span className="text-[#D7263D]">*</span>
        </label>

        {isLoadingCategories ? (
          <div className="flex items-center space-x-2 text-xs font-bold text-[#FA661C] py-8 justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-[#FA661C]" />
            <span>Fetching real category tree from backend API...</span>
          </div>
        ) : hasApiCategories ? (
          <div className="space-y-4">
            {/* Full-Path Search Box */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#6B6058] absolute left-3 top-2.5" />
              <input
                id="seller-category-search"
                type="text"
                aria-label="Search categories"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search categories by name or path (e.g. Shirts)..."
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

            {/* Search Matches (full paths so duplicate leaf names are distinct) */}
            {searchQuery.trim() ? (
              <div className="border border-[#EAE3DC] rounded-2xl p-3 bg-[#FFF8F2]/40 space-y-2" data-testid="category-search-results">
                <p className="text-[11px] font-bold text-[#6B6058]">
                  Matching categories ({searchResults.length})
                </p>
                {searchResults.length === 0 ? (
                  <p className="text-xs text-[#6B6058] py-2">No categories match "{searchQuery.trim()}".</p>
                ) : (
                  <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                    {searchResults.map((entry) => {
                      const isSelected = selectedCategory?.id != null && String(selectedCategory.id) === String(entry.id);
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => {
                            setDrillTrailIds(entry.pathNodes.map((n) => n.id));
                            handleCategoryClick(entry.node);
                          }}
                          className={`w-full px-3 py-2 rounded-xl border text-left text-xs transition-all flex items-center justify-between gap-2 cursor-pointer ${
                            isSelected
                              ? 'bg-[#FA661C] text-white border-[#FF811A] font-bold shadow-xs'
                              : 'bg-white text-[#1A2420] border-[#EAE3DC] hover:border-[#FA661C]/50 hover:bg-[#FFF3EC]/50'
                          }`}
                        >
                          <span className="font-semibold break-words">{entry.fullPath}</span>
                          {entry.hasChildren && (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                isSelected
                                  ? 'bg-white/20 text-white'
                                  : 'bg-[#FFF3EC] text-[#FA661C] border border-[#FA661C]/20'
                              }`}
                            >
                              Has sub-categories
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* Any-Depth Drill-Down Tiers */
              <div className="space-y-4" data-testid="category-drilldown-tiers">
                {drillLevels.map((lvl) => (
                  <div
                    key={lvl.depth}
                    data-testid={`category-level-${lvl.depth + 1}`}
                    className={lvl.depth > 0 ? 'pt-4 border-t border-[#EAE3DC]' : ''}
                  >
                    <span className="text-[11px] font-extrabold text-[#FA661C] uppercase tracking-wider block mb-2.5">
                      {lvl.depth === 0 ? 'Main Category' : `Level ${lvl.depth + 1} Subcategory`}
                    </span>

                    <div className="flex flex-wrap gap-2.5">
                      {lvl.options.map((cat) => {
                        const isInTrail = lvl.activeNode && String(lvl.activeNode.id) === String(cat.id);
                        const isSelected = selectedCategory?.id != null && String(selectedCategory.id) === String(cat.id);
                        const hasChildren = nodeHasChildren(cat);

                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => handleCategoryClick(cat, lvl.depth)}
                            aria-pressed={isSelected}
                            className={`px-3.5 py-2.5 rounded-xl border text-left transition-all flex items-center gap-2 cursor-pointer btn-interactive ${
                              isSelected
                                ? 'bg-[#FA661C] text-[#FFFFFF] border-[#FF811A] shadow-sm ring-2 ring-[#FF811A]/40'
                                : isInTrail
                                ? 'bg-[#FFF3EC] text-[#FA661C] border-[#FA661C] font-bold'
                                : 'bg-[#FFFFFF] text-[#1A2420] border-[#EAE3DC] hover:border-[#FA661C]/50 hover:bg-[#FFF3EC]/50'
                            }`}
                          >
                            {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-white shrink-0" />}
                            <span className="font-bold text-xs">{cat.name}</span>
                            {hasChildren && (
                              <span
                                className={`inline-flex items-center space-x-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                                  isSelected
                                    ? 'bg-white/20 text-white'
                                    : 'bg-[#FFF3EC] text-[#FA661C] border border-[#FA661C]/20'
                                }`}
                              >
                                <span>Has sub-categories</span>
                                <ChevronRight className="w-3 h-3" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Database Categories Empty State */
          <div className="p-8 rounded-3xl border border-dashed border-[#EAE3DC] bg-[#FFF8F2]/50 text-center space-y-2">
            <div className="w-10 h-10 rounded-2xl bg-[#FFF3EC] border border-[#FA661C]/20 text-[#FA661C] mx-auto flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </div>
            <h4 className="font-['Outfit'] font-bold text-sm text-[#FA661C]">
              No Product Categories Available in Database
            </h4>
            <p className="text-xs text-[#6B6058] max-w-md mx-auto">
              There are no active catalog categories in the database. An administrator must create catalog categories via the Admin Command Center before products can be classified.
            </p>
          </div>
        )}
      </div>

      {/* Selected Category Banner (full path) */}
      {selectedCategory && (
        <div
          data-testid="selected-category-path-banner"
          className="mt-5 p-3.5 rounded-2xl bg-[#FFFFFF] border border-[#EAE3DC] flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center space-x-2 text-[#FA661C]">
            <Info className="w-4 h-4 text-[#FF811A] shrink-0" />
            <span className="text-[11px]">
              Selected Category: <strong>{selectedFullPath}</strong> (ID: {selectedCategory.id})
            </span>
          </div>
          {selectedHasChildren && (
            <span className="text-[11px] font-semibold text-[#6B6058]">
              This category has sub-categories — choose a deeper level if applicable.
            </span>
          )}
        </div>
      )}

    </section>
  );
}
