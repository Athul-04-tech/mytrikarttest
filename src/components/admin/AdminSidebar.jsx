import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Boxes, 
  Users2, 
  Truck, 
  Landmark, 
  TrendingUp, 
  Headphones, 
  BarChart3, 
  ShieldAlert, 
  ChevronDown, 
  ChevronRight, 
  Search, 
  Sparkles, 
  ShieldCheck, 
  LogOut,
  X
} from 'lucide-react';
import { ADMIN_NAV_GROUPS } from '../../data/adminMockData';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../utils/api';

const ICON_MAP = {
  LayoutDashboard,
  Boxes,
  Users2,
  Truck,
  Landmark,
  TrendingUp,
  Headphones,
  BarChart3,
  ShieldAlert
};

export default function AdminSidebar({ 
  searchQuery, 
  setSearchQuery,
  isMobileOpen,
  onCloseMobile
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { currentUser, logout } = useAuth();
  const [openGroups, setOpenGroups] = useState(['catalog', 'people', 'orders', 'warehouse', 'finance', 'insights', 'platform']);
  const [reportCenterAvailable, setReportCenterAvailable] = useState(false);
  const [productImportsAvailable, setProductImportsAvailable] = useState(false);
  const [categoryImportsAvailable, setCategoryImportsAvailable] = useState(false);

  const activeSection =
    location.pathname === '/admin'
      ? 'dashboard'
      : location.pathname.replace('/admin/', '').split('/')[0];

  const isStaffAdmin = Boolean(
    currentUser &&
      (currentUser.role === 'admin' || currentUser.is_staff || currentUser.is_superuser)
  );

  useEffect(() => {
    let cancelled = false;
    if (!isStaffAdmin) {
      setReportCenterAvailable(false);
      setProductImportsAvailable(false);
      setCategoryImportsAvailable(false);
      return;
    }
    const checkReportCenter = async () => {
      try {
        const data = await apiRequest('/api/reports/center/');
        if (!cancelled) {
          setReportCenterAvailable(Boolean(data && Array.isArray(data.reports)));
        }
      } catch {
        if (!cancelled) {
          setReportCenterAvailable(false);
        }
      }
    };
    const checkProductImports = async () => {
      try {
        const data = await apiRequest('/api/products/admin/bulk-imports/?page=1');
        if (!cancelled) {
          setProductImportsAvailable(Boolean(data && Array.isArray(data.jobs)));
        }
      } catch {
        if (!cancelled) {
          setProductImportsAvailable(false);
        }
      }
    };
    const checkCategoryImports = async () => {
      try {
        const data = await apiRequest('/api/products/admin/category-imports/?page=1');
        if (!cancelled) {
          setCategoryImportsAvailable(Boolean(data && Array.isArray(data.jobs)));
        }
      } catch {
        if (!cancelled) {
          setCategoryImportsAvailable(false);
        }
      }
    };
    checkReportCenter();
    checkProductImports();
    checkCategoryImports();
    return () => {
      cancelled = true;
    };
  }, [isStaffAdmin]);

  const toggleGroup = (groupId) => {
    setOpenGroups(prev => 
      prev.includes(groupId)
        ? prev.filter(id => id !== groupId)
        : [...prev, groupId]
    );
  };

  const filteredGroups = ADMIN_NAV_GROUPS.map(group => {
    if (group.isSingle) {
      const matches = group.label.toLowerCase().includes(searchQuery.toLowerCase());
      return matches ? group : null;
    }

    const visibleItems = group.items.filter(item => {
      if (item.id === 'report-center' && !reportCenterAvailable) {
        return false;
      }
      if (item.id === 'product-imports' && !productImportsAvailable) {
        return false;
      }
      if (item.id === 'category-import' && !categoryImportsAvailable) {
        return false;
      }
      return true;
    });

    const filteredItems = visibleItems.filter(item => 
      item.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.desc.toLowerCase().includes(searchQuery.toLowerCase())
    );

    if (visibleItems.length === 0) return null;
    if (searchQuery && filteredItems.length === 0) return null;

    return {
      ...group,
      items: searchQuery ? filteredItems : visibleItems
    };
  }).filter(Boolean);

  // Fetch pending governance and review counts for sidebar badges
  const [pendingCounts, setPendingCounts] = useState({
    brands: 0,
    attributes: 0,
    products: 0,
  });

  useEffect(() => {
    const fetchCounts = async () => {
      try {
        const [brandData, attrData, prodData] = await Promise.all([
          apiRequest('/api/products/admin/brand-requests/').catch(() => []),
          apiRequest('/api/products/admin/attribute-value-requests/').catch(() => []),
          apiRequest('/api/products/admin/products/').catch(() => []),
        ]);
        setPendingCounts({
          brands: Array.isArray(brandData) ? brandData.length : (brandData.results?.length || 0),
          attributes: Array.isArray(attrData) ? attrData.length : (attrData.results?.length || 0),
          products: Array.isArray(prodData) ? prodData.length : (prodData.results?.length || 0),
        });
      } catch (err) {
        console.error("Failed to fetch sidebar pending counts:", err);
      }
    };
    fetchCounts();
  }, [location.pathname]);

  const handleItemClick = (id) => {
    if (id === 'dashboard') {
      navigate('/admin');
    } else {
      navigate(`/admin/${id}`);
    }
    if (onCloseMobile) onCloseMobile();
  };

  const handleAdminSignOut = async () => {
    await logout();
    navigate('/', { replace: true });
    toast.info("Admin Sign Out", "You have signed out of Admin Operations Console.");
  };

  const getItemBadge = (itemId, defaultBadge) => {
    if (itemId === 'brands' && pendingCounts.brands > 0) {
      return `${pendingCounts.brands} pending`;
    }
    if (itemId === 'catalog-schema' && pendingCounts.attributes > 0) {
      return `${pendingCounts.attributes} pending`;
    }
    if (itemId === 'products' && pendingCounts.products > 0) {
      return `${pendingCounts.products} pending`;
    }
    return defaultBadge;
  };

  return (
    <>
      {/* Mobile Backdrop Sheet */}
      {isMobileOpen && (
        <div 
          className="fixed inset-0 bg-[#1A1A1A]/70 backdrop-blur-xs z-40 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      {/* Main Sidebar Shell */}
      <aside 
        aria-label="Admin Operations Navigation"
        className={`fixed lg:sticky top-0 left-0 h-screen w-72 shrink-0 bg-[#1A1A1A] text-[#FFFFFF] border-r border-[#FF811A]/30 flex flex-col justify-between z-50 transition-transform duration-300 ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col h-full overflow-hidden">
          
          {/* Top Brand Wordmark + Environment Header */}
          <div className="p-4 sm:p-5 border-b border-[#FFFFFF]/15 flex items-center justify-between">
            <div>
              <Link to="/admin" className="flex items-center space-x-2">
                <img 
                  src="/mytrikart-logo.png" 
                  alt="MytriKart Logo" 
                  className="h-8 w-auto object-contain bg-white rounded-lg px-2 py-0.5" 
                />
                <span className="text-[10px] font-black uppercase tracking-wider bg-[#FF811A] text-[#FA661C] px-1.5 py-0.5 rounded shadow-2xs">
                  OPS
                </span>
              </Link>
              <div className="flex items-center space-x-1.5 mt-1 text-[11px] text-[#EAE3DC]">
                <span className="w-2 h-2 rounded-full bg-[#52B788] animate-pulse" />
                <span>Production Console v2.6.4</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden p-1 text-[#FFFFFF]/80 hover:text-[#FA661C] cursor-pointer"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Module Quick Filter Search */}
          <div className="p-3 border-b border-[#FFFFFF]/10">
            <div className="flex items-center space-x-2 bg-[#E0530B] px-3 py-1.5 rounded-xl border border-[#FFFFFF]/20">
              <Search className="w-3.5 h-3.5 text-[#FF811A]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter Admin Modules..."
                className="bg-transparent text-xs text-[#FFFFFF] placeholder-[#FFFFFF]/50 outline-none w-full"
              />
            </div>
          </div>

          {/* 30-Module Accordion Navigation Tree */}
          <nav className="flex-1 overflow-y-auto p-3 space-y-1.5 text-xs">
            {filteredGroups.map((group) => {
              const Icon = ICON_MAP[group.iconName] || Boxes;
              const isOpen = openGroups.includes(group.id);

              if (group.isSingle) {
                const isCurrent = activeSection === group.id;

                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => handleItemClick(group.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-bold transition-all cursor-pointer btn-interactive ${
                      isCurrent
                        ? 'bg-[#FF811A] text-[#FFFFFF] shadow-sm'
                        : 'text-[#FFFFFF]/80 hover:bg-[#E0530B] hover:text-[#FFFFFF]'
                    }`}
                  >
                    <div className="flex items-center space-x-2.5">
                      <Icon className="w-4 h-4 icon-interactive" />
                      <span>{group.label}</span>
                    </div>
                  </button>
                );
              }

              return (
                <div key={group.id} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-[#FFFFFF]/90 hover:bg-[#E0530B] font-bold text-xs transition-colors cursor-pointer"
                  >
                    <div className="flex items-center space-x-2.5">
                      <Icon className="w-4 h-4 text-[#FF811A]" />
                      <span>{group.label}</span>
                    </div>
                    <ChevronDown className={`w-3.5 h-3.5 text-[#FFFFFF]/60 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[#FF811A]' : ''
                    }`} />
                  </button>

                  {isOpen && (
                    <div className="pl-6 pr-1 space-y-1 border-l-2 border-[#FF811A]/30 ml-4 py-1">
                      {group.items.map((item) => {
                        const isCurrent = activeSection === item.id;
                        const badgeText = getItemBadge(item.id, item.badge);

                        return (
                          <button
                            key={item.id}
                            type="button"
                            data-testid={`admin-nav-${item.id}`}
                            onClick={() => handleItemClick(item.id)}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-all cursor-pointer ${
                              isCurrent
                                ? 'bg-[#FF811A] text-[#FFFFFF] font-black shadow-xs'
                                : 'text-[#FFFFFF]/70 hover:bg-[#E0530B] hover:text-[#FFFFFF]'
                            }`}
                          >
                            <span className="truncate">{item.label}</span>
                            {badgeText && (
                              <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full ml-1 shrink-0 ${
                                badgeText.includes('Alert') || badgeText.includes('Action') || badgeText.includes('pending')
                                  ? isCurrent ? 'bg-[#FFFFFF] text-[#FF811A]' : 'bg-[#D7263D] text-white'
                                  : isCurrent
                                  ? 'bg-[#1A1A1A] text-[#FFFFFF]'
                                  : 'bg-[#E0530B] text-[#FF811A]'
                              }`}>
                                {badgeText}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Bottom Actions: Exit & Sign Out */}
          <div className="p-3 border-t border-[#FFFFFF]/15 bg-[#141414] space-y-1.5">
            <Link
              to="/"
              className="w-full py-1.5 px-3 rounded-xl bg-[#E0530B]/60 hover:bg-[#E0530B] text-[#FF811A] text-[11px] font-bold btn-interactive flex items-center justify-center space-x-1.5 cursor-pointer"
            >
              <span>View Marketplace</span>
            </Link>

            <button
              type="button"
              onClick={handleAdminSignOut}
              className="w-full py-2 px-3 rounded-xl bg-[#D7263D]/90 hover:bg-[#D7263D] text-[#FFFFFF] text-xs font-bold btn-interactive flex items-center justify-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out of Admin Console</span>
            </button>
          </div>

        </div>
      </aside>
    </>
  );
}
