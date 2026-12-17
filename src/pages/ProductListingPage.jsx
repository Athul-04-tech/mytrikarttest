import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import Header from '../components/layout/Header';
import Footer from '../components/layout/Footer';
import DeliveryModal from '../components/modals/DeliveryModal';
import ProductCard from '../components/products/ProductCard';
import { apiRequest } from '../utils/api';
import { useToast } from '../context/ToastContext';
import {
  findCategoryTrail,
  getDescendantCategoryIds,
} from '../utils/categoryUtils';
import { 
  Filter, 
  Layers, 
  ChevronRight, 
  ChevronLeft, 
  Star, 
  Tag, 
  Zap, 
  SlidersHorizontal,
  ArrowUpDown,
  ShoppingBag,
  RotateCcw,
  Sparkles,
  X
} from 'lucide-react';

function normalizeProduct(p) {
  const primaryVar = p.variants?.[0] || {};
  const rawPrice = parseFloat(primaryVar.price || 0);
  const rawMrp = primaryVar.mrp ? parseFloat(primaryVar.mrp) : null;
  const stockQuantity = primaryVar.stock_quantity ?? 0;
  
  let discountNum = null;
  if (primaryVar.discount_percentage != null) {
    discountNum = parseFloat(primaryVar.discount_percentage);
  } else if (rawMrp && rawMrp > rawPrice) {
    discountNum = Math.round(((rawMrp - rawPrice) / rawMrp) * 100);
  }

  let discountFormatted = null;
  let originalPriceFormatted = null;
  if (rawMrp && rawMrp > rawPrice) {
    originalPriceFormatted = `₹${rawMrp.toLocaleString('en-IN')}`;
    if (discountNum && discountNum >= 1) {
      discountFormatted = `${Math.round(discountNum)}% Off`;
    }
  }

  const primaryImg = p.images?.find((img) => img.is_primary)?.image || p.images?.[0]?.image || '/products/spatial_headphones_1786529304124.png';

  return {
    id: p.id,
    variantId: primaryVar.id,
    name: p.name,
    slug: p.slug,
    category: p.category_name || 'General',
    categoryId: p.category,
    categorySlug: p.category_slug || '',
    categoryPath: Array.isArray(p.category_path) ? p.category_path : null,
    price: `₹${rawPrice.toLocaleString('en-IN')}`,
    rawPrice,
    originalPrice: originalPriceFormatted,
    rawMrp,
    discount: discountFormatted,
    discountNum,
    rating: p.average_rating,
    reviews: p.review_count ?? 0,
    stockQuantity,
    isUrgent: stockQuantity > 0 && stockQuantity <= 5,
    urgencyBadge: stockQuantity > 0 && stockQuantity <= 5 ? `Only ${stockQuantity} left` : null,
    image: primaryImg
  };
}

export default function ProductListingPage({ isLoggedIn, currentUser, onLogout }) {
  const { categorySlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [products, setProducts] = useState([]);
  const [categoriesTree, setCategoriesTree] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [deliveryLocation, setDeliveryLocation] = useState(null);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);

  // Parse state from URL params & query string
  const searchQuery = (searchParams.get('search') || '').trim();
  const activeCategorySlug = categorySlug || searchParams.get('cat') || 'all';
  const activeSubcategorySlug = searchParams.get('sub') || 'all';
  const activeSubFilter = searchParams.get('filter') || 'all'; // 'all' | 'top-rated' | 'under-2999' | 'deals'
  const sortBy = searchParams.get('sort') || 'featured'; // 'featured' | 'price-asc' | 'price-desc' | 'rating-desc' | 'newest'
  const currentPage = parseInt(searchParams.get('page') || '1', 10);
  const pageSize = 12;

  const activeServerCategoryParam = useMemo(() => {
    if (activeSubcategorySlug && activeSubcategorySlug !== 'all') return activeSubcategorySlug;
    if (activeCategorySlug && activeCategorySlug !== 'all' && activeCategorySlug !== 'for-you') return activeCategorySlug;
    return null;
  }, [activeCategorySlug, activeSubcategorySlug]);

  // Fetch Published Products & Category Tree on Mount or when server filters change
  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setError(null);

    const apiParams = new URLSearchParams();
    if (searchQuery) {
      apiParams.set('search', searchQuery);
    }
    if (activeServerCategoryParam) {
      if (/^\d+$/.test(activeServerCategoryParam)) {
        apiParams.set('category', activeServerCategoryParam);
      } else {
        apiParams.set('category_slug', activeServerCategoryParam);
      }
    }
    const qs = apiParams.toString();
    const productsEndpoint = qs ? `/api/products/published/?${qs}` : '/api/products/published/';

    Promise.all([
      apiRequest(productsEndpoint),
      apiRequest('/api/products/categories/').catch(() => [])
    ])
      .then(([rawProducts, rawCats]) => {
        if (!isMounted) return;
        if (Array.isArray(rawCats)) setCategoriesTree(rawCats);
        if (Array.isArray(rawProducts)) setProducts(rawProducts.map(normalizeProduct));
      })
      .catch((err) => {
        if (isMounted) setError(err.message || 'Unable to load products.');
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [searchQuery, activeServerCategoryParam]);

  // Update query params helper
  const updateQueryParams = useCallback((updates) => {
    const newParams = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, val]) => {
      if (val === null || val === undefined || val === '' || val === 'all' || val === 'featured' || (key === 'page' && val === 1)) {
        newParams.delete(key);
      } else {
        newParams.set(key, String(val));
      }
    });
    setSearchParams(newParams);
  }, [searchParams, setSearchParams]);

  // Resolve full ancestor trail at any depth (supports /category/<slug>, ?cat=, and legacy ?sub=)
  const categoryTrail = useMemo(() => {
    if (!activeCategorySlug || activeCategorySlug === 'all' || activeCategorySlug === 'for-you') return [];
    const lookupKey = /^\d+$/.test(activeCategorySlug) ? { id: activeCategorySlug } : { slug: activeCategorySlug };
    const baseTrail = findCategoryTrail(categoriesTree, lookupKey);
    if (baseTrail.length === 0) return [];
    if (activeSubcategorySlug && activeSubcategorySlug !== 'all') {
      const lastNode = baseTrail[baseTrail.length - 1];
      const subLookup = /^\d+$/.test(activeSubcategorySlug) ? { id: activeSubcategorySlug } : { slug: activeSubcategorySlug };
      const subTrail = findCategoryTrail(lastNode?.children || [], subLookup);
      if (subTrail.length > 0) {
        return [...baseTrail, ...subTrail];
      }
    }
    return baseTrail;
  }, [categoriesTree, activeCategorySlug, activeSubcategorySlug]);

  // Target Filter Node (deepest resolved node in trail)
  const targetFilterNode = useMemo(() => {
    return categoryTrail.length > 0 ? categoryTrail[categoryTrail.length - 1] : null;
  }, [categoryTrail]);

  // Dynamic level dropdown descriptors (level 0 roots + one level below each selected ancestor that has children)
  const categorySelectLevels = useMemo(() => {
    if (!Array.isArray(categoriesTree) || categoriesTree.length === 0) return [];
    const levels = [
      {
        depth: 0,
        id: 'top-category-select',
        label: 'Category:',
        placeholder: 'All Top-Level Categories',
        resetValue: 'all',
        options: categoriesTree,
        selectedValue: categoryTrail[0] ? (categoryTrail[0].slug || String(categoryTrail[0].id)) : 'all',
      },
    ];
    for (let i = 0; i < categoryTrail.length; i += 1) {
      const parentNode = categoryTrail[i];
      if (!Array.isArray(parentNode?.children) || parentNode.children.length === 0) {
        break;
      }
      const nextSelected = categoryTrail[i + 1];
      const parentKey = parentNode.slug || String(parentNode.id);
      levels.push({
        depth: i + 1,
        id: i === 0 ? 'sub-category-select' : `sub-category-select-${i + 1}`,
        label: i === 0 ? 'Subcategory:' : `Level ${i + 2}:`,
        placeholder: `All in ${parentNode.name}`,
        resetValue: parentKey,
        options: parentNode.children,
        selectedValue: nextSelected ? (nextSelected.slug || String(nextSelected.id)) : parentKey,
      });
    }
    return levels;
  }, [categoriesTree, categoryTrail]);

  // Filter products strictly by descendant category IDs (no name or synthesized slug matching)
  const categoryFilteredProducts = useMemo(() => {
    if (!activeServerCategoryParam) return products;
    if (!targetFilterNode) {
      return categoriesTree.length > 0 ? [] : products;
    }
    const allowedIds = new Set(getDescendantCategoryIds(targetFilterNode).map(String));
    return products.filter((p) => p.categoryId != null && allowedIds.has(String(p.categoryId)));
  }, [products, targetFilterNode, activeServerCategoryParam, categoriesTree.length]);

  // Apply Secondary Sub-Filters (Chips)
  const secondaryFilteredProducts = useMemo(() => {
    let list = [...categoryFilteredProducts];
    if (activeSubFilter === 'top-rated') {
      list = list.filter((p) => p.reviews > 0 && p.rating != null && p.rating >= 4.7);
    } else if (activeSubFilter === 'under-2999') {
      list = list.filter((p) => p.rawPrice <= 2999);
    } else if (activeSubFilter === 'deals') {
      list = list.filter((p) => p.discountNum != null && p.discountNum >= 50);
    }
    return list;
  }, [categoryFilteredProducts, activeSubFilter]);

  // Apply Sorting
  const sortedProducts = useMemo(() => {
    let list = [...secondaryFilteredProducts];
    if (sortBy === 'price-asc') {
      list.sort((a, b) => a.rawPrice - b.rawPrice);
    } else if (sortBy === 'price-desc') {
      list.sort((a, b) => b.rawPrice - a.rawPrice);
    } else if (sortBy === 'rating-desc') {
      list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else if (sortBy === 'newest') {
      list.sort((a, b) => b.id - a.id);
    }
    return list;
  }, [secondaryFilteredProducts, sortBy]);

  // Client-Side Pagination Calculations
  const totalProducts = sortedProducts.length;
  const totalPages = Math.max(1, Math.ceil(totalProducts / pageSize));
  const validPage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedProducts = useMemo(() => {
    const startIdx = (validPage - 1) * pageSize;
    return sortedProducts.slice(startIdx, startIdx + pageSize);
  }, [sortedProducts, validPage, pageSize]);

  // Event Handlers
  const handleCategoryLevelChange = (value) => {
    if (!value || value === 'all') {
      if (searchQuery) {
        if (categorySlug) {
          const nextParams = new URLSearchParams(searchParams);
          nextParams.delete('cat');
          nextParams.delete('sub');
          nextParams.delete('page');
          const qs = nextParams.toString();
          navigate(qs ? `/products?${qs}` : '/products');
        } else {
          updateQueryParams({ cat: null, sub: null, page: 1 });
        }
      } else {
        navigate('/products');
      }
      return;
    }
    if (searchQuery) {
      if (categorySlug) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('cat', value);
        nextParams.delete('sub');
        nextParams.delete('page');
        navigate(`/products?${nextParams.toString()}`);
      } else {
        updateQueryParams({ cat: value, sub: null, page: 1 });
      }
    } else {
      navigate(`/category/${value}`);
    }
  };

  const handleSubFilterClick = (filterId, label) => {
    updateQueryParams({ filter: filterId, page: 1 });
    toast.info("Filter Applied", `Showing ${label}`);
  };

  const handleSortChange = (e) => {
    updateQueryParams({ sort: e.target.value, page: 1 });
  };

  const handlePageChange = (newPage) => {
    if (newPage < 1 || newPage > totalPages) return;
    updateQueryParams({ page: newPage });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleClearSearch = () => {
    updateQueryParams({ search: null, page: 1 });
  };

  const handleResetAllFilters = () => {
    navigate('/products');
    toast.info("Filters Reset", "Showing all marketplace products.");
  };

  // Human readable breadcrumb & heading label
  const displayTitle = useMemo(() => {
    if (searchQuery) {
      if (targetFilterNode) return `Search results for "${searchQuery}" in ${targetFilterNode.name}`;
      return `Search results for "${searchQuery}"`;
    }
    if (targetFilterNode) return targetFilterNode.name;
    if (activeCategorySlug === 'all') return 'All Marketplace Products';
    return activeCategorySlug.replace(/-/g, ' ').toUpperCase();
  }, [searchQuery, targetFilterNode, activeCategorySlug]);

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#1A2420] flex flex-col font-sans selection:bg-[#FF811A]/30 selection:text-[#FA661C]">
      
      {/* SEO Title Landmark */}
      <h1 className="sr-only">
        {displayTitle} — MytriKart E-Commerce Product Catalog
      </h1>

      {/* Header Component */}
      <Header 
        onOpenLocationModal={() => setIsLocationModalOpen(true)}
        deliveryLocation={deliveryLocation}
        isLoggedIn={isLoggedIn}
        currentUser={currentUser}
        onLogout={onLogout}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-8 py-6 w-full space-y-6">
        
        {/* Breadcrumb Navigation Trail */}
        <nav aria-label="Breadcrumb" className="text-xs text-[#6B6058] flex items-center space-x-1.5 overflow-x-auto pb-1">
          <Link to="/" className="hover:text-[#FA661C] transition-colors font-medium">Home</Link>
          <ChevronRight className="w-3 h-3 text-[#6B6058]/60 shrink-0" />
          <Link to="/products" className="hover:text-[#FA661C] transition-colors font-medium">Products</Link>
          {categoryTrail.map((node, index) => {
            const isLast = index === categoryTrail.length - 1;
            const nodeSlug = node.slug || String(node.id);
            return (
              <React.Fragment key={node.id ?? nodeSlug}>
                <ChevronRight className="w-3 h-3 text-[#6B6058]/60 shrink-0" />
                {isLast ? (
                  <span className="font-bold text-[#FA661C] whitespace-nowrap">{node.name}</span>
                ) : (
                  <Link
                    to={`/category/${nodeSlug}`}
                    className="hover:text-[#FA661C] transition-colors font-semibold text-[#1A2420] whitespace-nowrap"
                  >
                    {node.name}
                  </Link>
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {/* Page Title & Count Header Banner */}
        <div className="flex flex-col md:flex-row md:items-end justify-between border-b border-[#EAE3DC] pb-4 gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[#FA661C] mb-1">
              <Sparkles className="w-4 h-4 fill-current text-[#FF811A]" />
              <span className="text-xs font-black uppercase tracking-widest text-[#FA661C]">
                MytriKart Verified Store
              </span>
              <span className="text-xs bg-[#FFF3EC] text-[#FA661C] font-bold px-2.5 py-0.5 rounded-full border border-[#FA661C]/20">
                {totalProducts} {totalProducts === 1 ? 'Product' : 'Products'} Available
              </span>
              {searchQuery && (
                <span className="text-xs bg-[#FFF3EC] text-[#FA661C] font-bold px-2.5 py-0.5 rounded-full border border-[#FA661C]/20 flex items-center space-x-1">
                  <span>Search: "{searchQuery}"</span>
                  <button 
                    type="button" 
                    onClick={handleClearSearch}
                    className="ml-1 hover:text-[#D7263D] cursor-pointer"
                    aria-label="Clear search filter"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
            </div>
            <h2 className="font-['Outfit'] text-2xl sm:text-3xl font-extrabold text-[#FA661C] tracking-tight">
              {displayTitle}
            </h2>
          </div>

          {/* Quick Sub-Filter Chips */}
          <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 text-xs">
            {[
              { id: 'all', label: 'All Items', icon: Layers },
              { id: 'top-rated', label: 'Top Rated 4.7+ ★', icon: Star },
              { id: 'under-2999', label: 'Under ₹2,999', icon: Tag },
              { id: 'deals', label: 'Flash Deals 50%+ Off', icon: Zap }
            ].map((flt) => {
              const Icon = flt.icon;
              const isSelected = activeSubFilter === flt.id;

              return (
                <button
                  key={flt.id}
                  type="button"
                  onClick={() => handleSubFilterClick(flt.id, flt.label)}
                  className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer flex items-center space-x-1.5 shrink-0 btn-interactive ${
                    isSelected
                      ? 'bg-[#FA661C] text-[#FFFFFF] shadow-2xs'
                      : 'bg-white text-[#6B6058] hover:text-[#FA661C] border border-[#EAE3DC] hover:border-[#FF811A]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-[#FF811A]' : 'text-[#6B6058]'}`} />
                  <span className="text-xs">{flt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dedicated Filter Control Bar (Category + Subcategory + Sort) */}
        <div className="bg-[#FFF8F2] border border-[#EAE3DC] p-3 sm:p-4 rounded-2xl flex flex-col md:flex-row items-center justify-between gap-3 shadow-2xs">
          
          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            {categorySelectLevels.map((lvl) => (
              <div key={lvl.id} className="flex items-center space-x-2 shrink-0">
                <label htmlFor={lvl.id} className="text-xs font-extrabold text-[#FA661C] whitespace-nowrap flex items-center space-x-1">
                  {lvl.depth === 0 ? (
                    <Filter className="w-3.5 h-3.5 text-[#FF811A]" />
                  ) : (
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#FF811A]" />
                  )}
                  <span>{lvl.label}</span>
                </label>
                <select
                  id={lvl.id}
                  data-testid={`category-level-select-${lvl.depth}`}
                  value={lvl.selectedValue}
                  onChange={(e) => handleCategoryLevelChange(e.target.value)}
                  className="bg-white text-[#1A2420] text-xs font-bold py-2 px-3 rounded-xl border border-[#EAE3DC] focus:outline-none focus:ring-2 focus:ring-[#FA661C] cursor-pointer shadow-2xs"
                >
                  <option value={lvl.resetValue}>{lvl.placeholder}</option>
                  {lvl.options.map((opt) => (
                    <option key={opt.id} value={opt.slug || String(opt.id)}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {/* Sort Control Dropdown */}
          <div className="flex items-center space-x-2 shrink-0 w-full md:w-auto justify-end">
            <label htmlFor="sort-select" className="text-xs font-extrabold text-[#FA661C] whitespace-nowrap flex items-center space-x-1">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#FF811A]" />
              <span>Sort By:</span>
            </label>
            <select
              id="sort-select"
              value={sortBy}
              onChange={handleSortChange}
              className="bg-white text-[#1A2420] text-xs font-bold py-2 px-3 rounded-xl border border-[#EAE3DC] focus:outline-none focus:ring-2 focus:ring-[#FA661C] cursor-pointer shadow-2xs"
            >
              <option value="featured">Featured / Recommended</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="rating-desc">Customer Rating: High to Low</option>
              <option value="newest">Newest Arrivals</option>
            </select>
          </div>

        </div>

        {/* LOADING SKELETON STATE */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 gap-4 animate-pulse">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="bg-white rounded-2xl border border-[#EAE3DC] p-3 space-y-3">
                <div className="aspect-[4/3.2] w-full bg-[#FFF3EC] rounded-xl" />
                <div className="h-3 w-16 bg-[#FFF3EC] rounded" />
                <div className="h-4 w-full bg-[#FFF3EC] rounded" />
                <div className="h-4 w-2/3 bg-[#FFF3EC] rounded" />
                <div className="h-6 w-full bg-[#FFF3EC] rounded-lg mt-2" />
              </div>
            ))}
          </div>
        ) : paginatedProducts.length > 0 ? (
          /* PRODUCT GRID */
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 gap-4 sm:gap-6 animate-reveal">
              {paginatedProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>

            {/* CLIENT-SIDE PAGINATION CONTROLS */}
            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between border-t border-[#EAE3DC] pt-4 gap-3 text-xs">
                <span className="text-[#6B6058] font-medium">
                  Showing <strong className="text-[#FA661C]">{(validPage - 1) * pageSize + 1}</strong> to <strong className="text-[#FA661C]">{Math.min(validPage * pageSize, totalProducts)}</strong> of <strong className="text-[#FA661C]">{totalProducts}</strong> products
                </span>

                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() => handlePageChange(validPage - 1)}
                    disabled={validPage === 1}
                    className="p-2 rounded-xl border border-[#EAE3DC] bg-white text-[#6B6058] hover:text-[#FA661C] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all btn-interactive"
                    aria-label="Previous Page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  {Array.from({ length: totalPages }).map((_, idx) => {
                    const pNum = idx + 1;
                    const isCurrent = pNum === validPage;
                    return (
                      <button
                        key={pNum}
                        type="button"
                        onClick={() => handlePageChange(pNum)}
                        className={`w-8 h-8 rounded-xl font-extrabold text-xs transition-all cursor-pointer ${
                          isCurrent
                            ? 'bg-[#FA661C] text-white shadow-2xs'
                            : 'bg-white text-[#6B6058] hover:text-[#FA661C] border border-[#EAE3DC]'
                        }`}
                      >
                        {pNum}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => handlePageChange(validPage + 1)}
                    disabled={validPage === totalPages}
                    className="p-2 rounded-xl border border-[#EAE3DC] bg-white text-[#6B6058] hover:text-[#FA661C] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all btn-interactive"
                    aria-label="Next Page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* HONEST EMPTY STATE */
          <div className="p-12 text-center bg-white rounded-3xl border border-[#EAE3DC] space-y-4 shadow-xs">
            <div className="w-16 h-16 rounded-full bg-[#FFF3EC] flex items-center justify-center mx-auto text-[#FA661C]">
              <ShoppingBag className="w-8 h-8" />
            </div>
            <div>
              <h3 className="font-['Outfit'] font-extrabold text-lg text-[#FA661C]">
                {searchQuery ? `No products found for "${searchQuery}"` : 'No products found in this category'}
              </h3>
              <p className="text-xs text-[#6B6058] mt-1 max-w-md mx-auto">
                {searchQuery 
                  ? `No active listings match your search query "${searchQuery}"${targetFilterNode ? ` within ${targetFilterNode.name}` : ''}. Try checking for spelling errors or clearing your search.`
                  : 'No active listings match your selected category/subcategory filters. Try selecting a different category or clearing sub-filters.'
                }
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetAllFilters}
              className="inline-flex items-center space-x-2 px-5 py-2.5 bg-[#FA661C] hover:bg-[#E0530B] text-white font-extrabold text-xs rounded-xl shadow-xs btn-interactive cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Browse All Marketplace Products</span>
            </button>
          </div>
        )}

      </main>

      {/* Footer Component */}
      <Footer />

      {/* Delivery Location Modal */}
      <DeliveryModal
        isOpen={isLocationModalOpen}
        onClose={() => setIsLocationModalOpen(false)}
        onSelectLocation={(loc) => setDeliveryLocation(loc)}
        currentLocation={deliveryLocation}
      />

    </div>
  );
}

