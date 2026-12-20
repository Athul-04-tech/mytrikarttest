import React, { useState, useEffect, useRef, useId } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutGrid,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  X,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useCategoryTree } from '../../hooks/useCategoryTree';
import { nodeHasChildren } from '../../utils/categoryUtils';

/**
 * Shared link builder matching ProductListingPage's ID-based /category/:id route.
 */
export function getCategoryHref(category) {
  return `/category/${category.id}`;
}

/**
 * Reusable desktop right-hand MegaMenu columns panel.
 * Renders level-2 categories as bold column headings and level-3 items as plain links.
 * Level-4+ descendants are intentionally omitted; clicking level-3 opens ProductListingPage
 * where its N-level selector handles deeper levels.
 */
export function MegaMenuPanel({ category, onNavigate, className = '' }) {
  if (!category || !Array.isArray(category.children) || category.children.length === 0) {
    return null;
  }

  return (
    <div
      className={`bg-white border border-[#EAE3DC] rounded-2xl shadow-xl p-5 max-h-[70vh] overflow-y-auto ${className}`}
      role="region"
      aria-label={`${category.name} subcategories`}
    >
      {/* Top "View all <category>" header */}
      <div className="flex items-center justify-between gap-4 pb-3 mb-4 border-b border-[#EAE3DC]">
        <h3 className="font-['Outfit'] text-base font-extrabold text-[#1A1A1A] truncate" title={category.name}>
          {category.name}
        </h3>
        <Link
          to={getCategoryHref(category)}
          onClick={onNavigate}
          className="inline-flex items-center gap-1 text-xs font-extrabold text-[#FA661C] hover:text-[#E0530B] hover:underline shrink-0"
        >
          <span>View all {category.name}</span>
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Level-2 column headings + Level-3 plain links */}
      <div className="grid grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-5">
        {category.children.map((lvl2) => {
          const lvl3Items = Array.isArray(lvl2.children) ? lvl2.children : [];
          return (
            <div key={lvl2.id} className="min-w-0">
              <Link
                to={getCategoryHref(lvl2)}
                onClick={onNavigate}
                title={lvl2.name}
                className="block text-xs font-extrabold text-[#1A1A1A] hover:text-[#FA661C] transition-colors truncate mb-1.5"
              >
                {lvl2.name}
              </Link>
              {lvl3Items.length > 0 && (
                <ul className="space-y-1">
                  {lvl3Items.map((lvl3) => (
                    <li key={lvl3.id} className="min-w-0">
                      <Link
                        to={getCategoryHref(lvl3)}
                        onClick={onNavigate}
                        title={lvl3.name}
                        className="block text-xs text-[#6B6058] hover:text-[#FA661C] hover:underline transition-colors truncate py-0.5"
                      >
                        {lvl3.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Header "All Categories" trigger + Desktop MegaMenu (lg+) + Mobile Drill-Down Drawer (<lg).
 */
export default function AllCategoriesMenu() {
  const { categoriesTree, isLoading, error } = useCategoryTree();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTopId, setActiveTopId] = useState(null);
  const [drillStack, setDrillStack] = useState([]);

  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const desktopItemRefs = useRef([]);
  const hoverIntentTimerRef = useRef(null);
  const closeIntentTimerRef = useRef(null);
  const menuId = useId();

  const location = useLocation();
  const navigate = useNavigate();

  const isDisabled = !isLoading && (Boolean(error) || categoriesTree.length === 0);

  const activeCategory =
    categoriesTree.find((c) => String(c.id) === String(activeTopId)) || null;

  const clearTimers = () => {
    if (hoverIntentTimerRef.current) {
      clearTimeout(hoverIntentTimerRef.current);
      hoverIntentTimerRef.current = null;
    }
    if (closeIntentTimerRef.current) {
      clearTimeout(closeIntentTimerRef.current);
      closeIntentTimerRef.current = null;
    }
  };

  const closeMenu = ({ restoreFocus = false } = {}) => {
    clearTimers();
    setIsOpen(false);
    setDrillStack([]);
    if (restoreFocus && triggerRef.current) {
      triggerRef.current.focus();
    }
  };

  // Close on route change
  useEffect(() => {
    closeMenu();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);

  // Close on Escape and click outside
  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu({ restoreFocus: true });
      }
    };

    const handleMouseDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        closeMenu();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [isOpen]);

  // Cleanup timers on unmount
  useEffect(() => () => clearTimers(), []);

  // Ensure an active top category is selected when opening on desktop
  useEffect(() => {
    if (isOpen && categoriesTree.length > 0 && activeTopId == null) {
      const firstWithChildren = categoriesTree.find((c) => nodeHasChildren(c));
      setActiveTopId((firstWithChildren || categoriesTree[0]).id);
    }
  }, [isOpen, categoriesTree, activeTopId]);

  const handleToggle = () => {
    if (isLoading || isDisabled) return;
    setIsOpen((prev) => {
      const next = !prev;
      if (!next) {
        setDrillStack([]);
      }
      return next;
    });
  };

  const handleTriggerKeyDown = (e) => {
    if (isLoading || isDisabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      }
      requestAnimationFrame(() => {
        desktopItemRefs.current[0]?.focus();
      });
    }
  };

  const handleTopItemHover = (cat) => {
    clearTimers();
    hoverIntentTimerRef.current = setTimeout(() => {
      setActiveTopId(cat.id);
    }, 120);
  };

  const handleTopItemFocus = (cat) => {
    clearTimers();
    setActiveTopId(cat.id);
  };

  const handleTopItemKeyDown = (e, index, cat) => {
    const count = categoriesTree.length;
    if (count === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIdx = (index + 1) % count;
      setActiveTopId(categoriesTree[nextIdx].id);
      desktopItemRefs.current[nextIdx]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevIdx = (index - 1 + count) % count;
      setActiveTopId(categoriesTree[prevIdx].id);
      desktopItemRefs.current[prevIdx]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveTopId(categoriesTree[0].id);
      desktopItemRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveTopId(categoriesTree[count - 1].id);
      desktopItemRefs.current[count - 1]?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      closeMenu();
      navigate(getCategoryHref(cat));
    }
  };

  const handleMouseLeaveContainer = () => {
    clearTimers();
    closeIntentTimerRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 120);
  };

  const handleMouseEnterContainer = () => {
    if (closeIntentTimerRef.current) {
      clearTimeout(closeIntentTimerRef.current);
      closeIntentTimerRef.current = null;
    }
  };

  const currentMobileParent = drillStack.length > 0 ? drillStack[drillStack.length - 1] : null;
  const mobileList = currentMobileParent ? currentMobileParent.children || [] : categoriesTree;

  const buttonTooltip = error
    ? 'Categories temporarily unavailable'
    : !isLoading && categoriesTree.length === 0
      ? 'No categories available'
      : 'Browse all categories';

  return (
    <div
      ref={containerRef}
      className="relative shrink-0"
      onMouseEnter={handleMouseEnterContainer}
      onMouseLeave={handleMouseLeaveContainer}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        onKeyDown={handleTriggerKeyDown}
        disabled={isDisabled}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-controls={menuId}
        title={buttonTooltip}
        className={`flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-extrabold border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF811A] ${
          isDisabled
            ? 'bg-[#FFF8F2] text-[#6B6058]/60 border-[#EAE3DC] cursor-not-allowed opacity-70'
            : isOpen
              ? 'bg-[#1A1A1A] text-white border-[#FA661C] shadow-sm cursor-pointer'
              : 'bg-[#FFF3EC] hover:bg-[#FA661C] text-[#FA661C] hover:text-white border-[#FF811A]/40 hover:border-[#FA661C] shadow-2xs cursor-pointer'
        }`}
      >
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        ) : error ? (
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
        ) : (
          <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        <span className="whitespace-nowrap">All Categories</span>
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform duration-150 shrink-0 ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {/* DESKTOP MEGA MENU OVERLAY (width >= 1024px) */}
      {isOpen && !isDisabled && (
        <div
          id={menuId}
          data-testid="desktop-mega-menu"
          className="hidden lg:flex absolute left-0 top-full mt-2 z-40 items-start gap-2"
        >
          {/* Left Column: Top-level categories */}
          <div
            role="menu"
            aria-label="Top-level categories"
            className="w-64 bg-white border border-[#EAE3DC] rounded-2xl shadow-xl py-2 max-h-[70vh] overflow-y-auto shrink-0"
          >
            {categoriesTree.map((cat, index) => {
              const hasChildren = nodeHasChildren(cat);
              const isSelected = activeCategory && String(activeCategory.id) === String(cat.id);
              return (
                <Link
                  key={cat.id}
                  ref={(el) => {
                    desktopItemRefs.current[index] = el;
                  }}
                  to={getCategoryHref(cat)}
                  role="menuitem"
                  title={cat.name}
                  onMouseEnter={() => handleTopItemHover(cat)}
                  onFocus={() => handleTopItemFocus(cat)}
                  onKeyDown={(e) => handleTopItemKeyDown(e, index, cat)}
                  onClick={() => closeMenu()}
                  className={`flex items-center justify-between gap-2 px-4 py-2 text-xs font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FA661C] ${
                    isSelected
                      ? 'bg-[#FFF3EC] text-[#FA661C]'
                      : 'text-[#1A1A1A] hover:bg-[#FFF8F2] hover:text-[#FA661C]'
                  }`}
                >
                  <span className="truncate">{cat.name}</span>
                  {hasChildren && (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#6B6058]" aria-hidden="true" />
                  )}
                </Link>
              );
            })}
          </div>

          {/* Right Panel: Level-2 headings + Level-3 links (hidden when active category has no children) */}
          {activeCategory && nodeHasChildren(activeCategory) && (
            <MegaMenuPanel
              category={activeCategory}
              onNavigate={() => closeMenu()}
              className="w-[min(44rem,calc(100vw-20rem))]"
            />
          )}
        </div>
      )}

      {/* MOBILE / TABLET DRILL-DOWN DRAWER (width < 1024px) */}
      {isOpen && !isDisabled && (
        <div
          data-testid="mobile-category-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Browse Categories"
          className="lg:hidden fixed inset-0 z-[45] flex"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => closeMenu({ restoreFocus: true })}
            aria-hidden="true"
          />

          {/* Drawer Sheet */}
          <div className="relative z-10 w-80 max-w-[85vw] h-full bg-white shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#EAE3DC] bg-[#FFF8F2]">
              <div className="flex items-center gap-2 min-w-0">
                {currentMobileParent && (
                  <button
                    type="button"
                    onClick={() => setDrillStack((prev) => prev.slice(0, -1))}
                    aria-label="Back to parent category"
                    className="p-1.5 rounded-lg bg-white border border-[#EAE3DC] text-[#FA661C] hover:bg-[#FFF3EC] cursor-pointer shrink-0"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                )}
                <h2 className="font-['Outfit'] text-sm font-extrabold text-[#1A1A1A] truncate">
                  {currentMobileParent ? currentMobileParent.name : 'All Categories'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => closeMenu({ restoreFocus: true })}
                aria-label="Close categories menu"
                className="p-1.5 rounded-lg text-[#6B6058] hover:text-[#1A1A1A] hover:bg-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#EAE3DC]/60">
              {currentMobileParent && (
                <Link
                  to={getCategoryHref(currentMobileParent)}
                  onClick={() => closeMenu()}
                  className="flex items-center justify-between px-4 py-3 text-xs font-extrabold text-[#FA661C] bg-[#FFF3EC]/70 hover:bg-[#FFF3EC]"
                >
                  <span className="truncate">View all in {currentMobileParent.name}</span>
                  <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </Link>
              )}

              {mobileList.map((item) => {
                const hasChildren = nodeHasChildren(item);
                if (hasChildren) {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setDrillStack((prev) => [...prev, item])}
                      className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left text-xs font-bold text-[#1A1A1A] hover:bg-[#FFF8F2] cursor-pointer"
                    >
                      <span className="truncate">{item.name}</span>
                      <ChevronRight className="w-4 h-4 text-[#6B6058] shrink-0" aria-hidden="true" />
                    </button>
                  );
                }

                return (
                  <Link
                    key={item.id}
                    to={getCategoryHref(item)}
                    onClick={() => closeMenu()}
                    className="flex items-center justify-between gap-2 px-4 py-3 text-xs font-bold text-[#1A1A1A] hover:bg-[#FFF8F2] hover:text-[#FA661C]"
                  >
                    <span className="truncate">{item.name}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

