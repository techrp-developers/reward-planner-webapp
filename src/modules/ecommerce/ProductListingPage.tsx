// src/modules/ecommerce/ProductListingPage.jsx
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  fetchAllProducts,
  fetchCategoriesWithSub,
  fetchNewArrivals,
  fetchMostViewedProducts,
  fetchRecentProducts,
  fetchRecommendations,
} from '../../api/productApi';
import ProductCard from '../../components/product/ProductCard';
import EcommerceAdBannerCarousel from './components/EcommerceAdBannerCarousel';
import EcommerceNewYearBanner from './components/EcommerceNewYearBanner';
import EcommerceCategoriesGrid from './components/EcommerceCategoriesGrid';
import EcommerceFlashSale from './components/EcommerceFlashSale';
import EcommerceHorizontalSection from './components/EcommerceHorizontalSection';
import EcommerceFeaturedWeek from './components/EcommerceFeaturedWeek';
import EcommerceCategoryTabGrid from './components/EcommerceCategoryTabGrid';
import { ArrowLeft, Filter, SlidersHorizontal, ChevronDown, ChevronRight, Check, RotateCcw, ShoppingCart, LayoutGrid, X } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { applyImagePlaceholder, getImageUrl } from '../../api/client';
import { ENDPOINTS } from '../../api/endpoints';
import { useStoreProducts } from './utils/useStoreProducts';
import StoreSearchInput from './components/StoreSearchInput';
import './productListing.css';

export const ProductListingPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { totalQuantity } = useCart();

  const query = (searchParams.get('q') || searchParams.get('search') || '').trim();
  const locationSearch = searchParams.toString();
  const viewParam = searchParams.get('view') || '';
  const categoryParam = searchParams.get('category') || '';
  const subParam = searchParams.get('sub') || '';

  // Determine whether to display the Landing Showcase vs Catalog with Filters
  const isCatalogMode = Boolean(
    viewParam === 'all' ||
    (categoryParam && categoryParam !== 'all') ||
    subParam ||
    query
  );
  const isLandingMode = !isCatalogMode;

  const [categories, setCategories] = useState([]);
  const [categoriesReady, setCategoriesReady] = useState(false);
  const [productSearch, setProductSearch] = useState(query);
  const pendingSearchLocation = useRef<string | null>(null);
  const searchPending = productSearch.trim() !== query;

  function commitProductSearch(value: string) {
    const params = new URLSearchParams(locationSearch);
    params.delete('search');
    if (value.trim()) params.set('q', value.trim());
    else {
      params.delete('q');
      if (!categoryParam && !subParam) params.set('view', 'all');
    }
    pendingSearchLocation.current = params.toString();
    setSearchParams(params, { replace: isCatalogMode });
  }

  useEffect(() => {
    const isSearchUpdate = pendingSearchLocation.current === locationSearch;
    pendingSearchLocation.current = null;
    if (!isSearchUpdate) setProductSearch(query);
  }, [locationSearch, query]);

  useEffect(() => {
    if (!isCatalogMode || !searchPending) return;
    const timeout = setTimeout(() => commitProductSearch(productSearch), 350);
    return () => clearTimeout(timeout);
  }, [isCatalogMode, searchPending, productSearch, locationSearch, setSearchParams]);

  function changeProductSearch(value: string) {
    setProductSearch(value);
    if (!value && query) commitProductSearch('');
  }

  // Landing Page Showcase State (Step-by-Step Sections)
  const [newArrivals, setNewArrivals] = useState([]);
  const [mostViewed, setMostViewed] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [recentProducts, setRecentProducts] = useState([]);
  const [featuredProducts, setFeaturedProducts] = useState([]);
  const [landingLoading, setLandingLoading] = useState(true);
  const landingLoaded = useRef(false);

  // Live ticking countdown timer for Flash Deals (Ends in 04h : 32m : 18s)
  const [timeLeft, setTimeLeft] = useState({ hours: 4, minutes: 32, seconds: 18 });
  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev.seconds > 0) return { ...prev, seconds: prev.seconds - 1 };
        if (prev.minutes > 0) return { ...prev, minutes: 59, seconds: 59 };
        if (prev.hours > 0) return { hours: prev.hours - 1, minutes: 59, seconds: 59 };
        return { hours: 4, minutes: 32, seconds: 18 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Filters State for Catalog Mode
  const [selectedPriceRange, setSelectedPriceRange] = useState('all');
  const [selectedMinRating, setSelectedMinRating] = useState(0);
  const [sortBy, setSortBy] = useState('popular');
  const [expandedCategories, setExpandedCategories] = useState({});
  const [categorySearch, setCategorySearch] = useState('');
  const [searchExpansion, setSearchExpansion] = useState({});
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const filterOptions = useRef<HTMLDivElement>(null);
  const filterTrigger = useRef<HTMLButtonElement>(null);

  // 1. Fetch Categories once on mount
  useEffect(() => {
    let active = true;
    fetchCategoriesWithSub()
      .then((cats) => {
        if (active && Array.isArray(cats)) setCategories(cats);
      })
      .finally(() => { if (active) setCategoriesReady(true); });
    return () => { active = false; };
  }, []);

  // 2. Load Landing Data (New Arrivals, Most Viewed, Recommendations, Recent, Featured) on mount
  useEffect(() => {
    if (!isLandingMode || landingLoaded.current) return;
    let isMounted = true;
    const loadLandingData = async () => {
      setLandingLoading(true);
      try {
        const [naData, mvData, recData, recpData, allData] = await Promise.allSettled([
          fetchNewArrivals(),
          fetchMostViewedProducts(10),
          fetchRecommendations(10),
          fetchRecentProducts(10),
          fetchAllProducts({ limit: 40 }),
        ]);

        if (!isMounted) return;

        const all = allData.status === 'fulfilled' && Array.isArray(allData.value) ? allData.value : [];
        const na = naData.status === 'fulfilled' && Array.isArray(naData.value) && naData.value.length > 0
          ? naData.value
          : all.slice(0, 10);
        const mv = mvData.status === 'fulfilled' && Array.isArray(mvData.value) && mvData.value.length > 0
          ? mvData.value
          : all.slice(10, 20);
        const rec = recData.status === 'fulfilled' && Array.isArray(recData.value) && recData.value.length > 0
          ? recData.value
          : all.slice(20, 30);
        const recp = recpData.status === 'fulfilled' && Array.isArray(recpData.value) && recpData.value.length > 0
          ? recpData.value
          : [];
        const feat = all.length > 0 ? all.slice(5, 17) : na.slice(0, 10);

        setNewArrivals(na);
        setMostViewed(mv);
        setRecommendations(rec);
        setRecentProducts(recp);
        setFeaturedProducts(feat);
      } catch (err) {
        console.error('Error loading store landing data:', err);
      } finally {
        if (isMounted) {
          landingLoaded.current = true;
          setLandingLoading(false);
        }
      }
    };

    loadLandingData();
    return () => {
      isMounted = false;
    };
  }, [isLandingMode]);

  // Resolve category ID whether passed as number or name alias
  const resolvedCategoryId = useMemo(() => {
    if (!categoryParam || categoryParam === 'all') return '';
    if (/^\d+$/.test(categoryParam)) return categoryParam;
    const found = categories.find(
      (c) =>
        c.name.toLowerCase().includes(categoryParam.toLowerCase()) ||
        categoryParam.toLowerCase().includes(c.name.toLowerCase().split(' ')[0])
    );
    return found ? String(found.id) : categoryParam;
  }, [categoryParam, categories]);

  useEffect(() => {
    if (resolvedCategoryId) setExpandedCategories((previous) => ({ ...previous, [resolvedCategoryId]: true }));
  }, [resolvedCategoryId]);

  const scopeReady = Boolean(subParam || !resolvedCategoryId || /^\d+$/.test(resolvedCategoryId) || categoriesReady);
  const catalogPath = subParam ? ENDPOINTS.products.bySubcategory(subParam) :
    resolvedCategoryId ? ENDPOINTS.products.byCategory(resolvedCategoryId) : ENDPOINTS.products.all;
  const { products, loading: catalogLoading, loadingMore, error, retry } =
    useStoreProducts(catalogPath, query, isCatalogMode && scopeReady);
  const loading = searchPending || !scopeReady || catalogLoading;

  const categoryTerm = categorySearch.trim().toLowerCase();
  const visibleCategories = useMemo(() => categories.flatMap((category) => {
    const children = category.subcategories ?? [];
    if (!categoryTerm || String(category.name ?? '').toLowerCase().includes(categoryTerm)) {
      return [{ category, children }];
    }
    const matches = children.filter((child) => String(child.name ?? '').toLowerCase().includes(categoryTerm));
    return matches.length ? [{ category, children: matches }] : [];
  }), [categories, categoryTerm]);

  const changeCategorySearch = (value: string) => {
    setCategorySearch(value);
    setSearchExpansion({});
    if (!value.trim() && resolvedCategoryId && subParam) {
      setExpandedCategories((previous) => ({ ...previous, [resolvedCategoryId]: true }));
    }
  };

  useEffect(() => {
    if (categoryTerm) return;
    const panel = filterOptions.current;
    const selected = panel?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!panel || !selected || panel.clientHeight === 0) return;
    const bounds = panel.getBoundingClientRect();
    const item = selected.getBoundingClientRect();
    panel.scrollTop += Math.min(item.top - bounds.top, 0) + Math.max(item.bottom - bounds.bottom, 0);
  }, [categoryTerm, resolvedCategoryId, subParam, mobileFilterOpen, categoriesReady]);

  useEffect(() => {
    if (mobileFilterOpen) filterOptions.current?.focus({ preventScroll: true });
  }, [mobileFilterOpen]);

  const closeMobileFilters = () => {
    setMobileFilterOpen(false);
    filterTrigger.current?.focus();
  };

  // Handle Category Selection (switches to Catalog Mode)
  const handleSelectCategory = (catId) => {
    const params = new URLSearchParams();
    if (catId === 'all') {
      params.set('view', 'all');
    } else {
      params.set('category', catId);
    }
    setSearchParams(params);
    setMobileFilterOpen(false);
  };

  // Handle Subcategory Selection (switches to Catalog Mode)
  const handleSelectSubcategory = (catId, subId) => {
    const params = new URLSearchParams();
    params.set('category', catId);
    params.set('sub', subId);
    setSearchParams(params);
    setMobileFilterOpen(false);
  };

  // Return to Store Landing View
  const handleBackToStoreHome = () => {
    setSearchParams({});
    setSelectedPriceRange('all');
    setSelectedMinRating(0);
    setSortBy('popular');
  };

  // Reset all filters in Catalog Mode
  const handleResetFilters = () => {
    setSelectedPriceRange('all');
    setSelectedMinRating(0);
    setSortBy('popular');
    const params = new URLSearchParams();
    if (viewParam) params.set('view', viewParam);
    if (categoryParam) params.set('category', categoryParam);
    if (subParam) params.set('sub', subParam);
    if (query) params.set('q', query);
    setSearchParams(params);
  };

  // Toggle subcategory accordion
  const toggleCategoryExpand = (catId, e) => {
    e.stopPropagation();
    setExpandedCategories((prev) => ({
      ...prev,
      [catId]: !prev[catId],
    }));
  };

  // Active Category Name for Breadcrumb
  const activeCategoryObj = useMemo(() => {
    if (!resolvedCategoryId) return null;
    return categories.find((c) => String(c.id) === String(resolvedCategoryId));
  }, [categories, resolvedCategoryId]);

  const activeSubcategoryObj = useMemo(() => {
    if (!subParam || !activeCategoryObj) return null;
    return (activeCategoryObj.subcategories || []).find((s) => String(s.id) === String(subParam));
  }, [activeCategoryObj, subParam]);

  // Client-side Price Range & Rating filtering and Sorting on currently loaded products
  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => {
        const price = p.price || 0;
        if (selectedPriceRange === 'under-1000' && price >= 1000) return false;
        if (selectedPriceRange === '1000-3000' && (price < 1000 || price > 3000)) return false;
        if (selectedPriceRange === '3000-5000' && (price < 3000 || price > 5000)) return false;
        if (selectedPriceRange === 'above-5000' && price <= 5000) return false;

        if (selectedMinRating > 0 && (p.rating || 0) < selectedMinRating) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'price-low') return (a.price || 0) - (b.price || 0);
        if (sortBy === 'price-high') return (b.price || 0) - (a.price || 0);
        if (sortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
        if (sortBy === 'discount') {
          const discA = parseInt(String(a.discount || '').replace(/\D/g, ''), 10) || 0;
          const discB = parseInt(String(b.discount || '').replace(/\D/g, ''), 10) || 0;
          return discB - discA;
        }
        return (b.id || 0) - (a.id || 0); // popular
      });
  }, [products, selectedPriceRange, selectedMinRating, sortBy]);

  const productSearchInput = (
    <StoreSearchInput
      label="Search products"
      clearLabel="Clear product search"
      placeholder="Search products, brands and categories..."
      value={productSearch}
      onChange={changeProductSearch}
      onSubmit={() => {
        if (searchPending && productSearch.trim()) commitProductSearch(productSearch);
      }}
      showSubmitButton={isLandingMode}
    />
  );

  return (
    <div className="min-h-screen bg-white pb-10 space-y-6 text-gray-900 pt-2 sm:pt-2.5">
      {/* ========================================================================= */}
      {/* VIEW A: STORE LANDING VIEW (WHEN ALL PRODUCTS / FILTERS NOT EXPLICITLY CLICKED) */}
      {/* ========================================================================= */}
      {isLandingMode ? (
        <div className="w-full max-w-[1600px] mx-auto px-4 lg:px-8 space-y-8">
          {/* Store toolbar */}
          <div className="mb-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-3 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-4">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 hover:text-gray-900 hover:bg-gray-50 text-xs sm:text-sm font-bold shadow-2xs hover:shadow-xs transition-all cursor-pointer group hover:-translate-x-0.5"
                title="Back to Dashboard"
              >
                <ArrowLeft size={16} className="text-gray-500 group-hover:text-gray-900 transition-colors" />
                <span>Back to Dashboard</span>
              </button>
            </div>

            <div className="col-span-2 row-start-2 min-w-0 md:col-span-1 md:col-start-2 md:row-start-1">
              {productSearchInput}
            </div>

            <div className="col-start-2 row-start-1 flex items-center gap-1.5 sm:gap-3 md:col-start-3">
              <button
                type="button"
                onClick={() => handleSelectCategory('all')}
                className="text-xs sm:text-sm font-bold text-gray-700 hover:text-[#7C3AED] flex items-center gap-1 transition-colors cursor-pointer group py-1.5 px-1.5 sm:px-3 rounded-xl hover:bg-white hover:shadow-2xs border border-transparent hover:border-gray-200"
              >
                <span>All Products</span>
                <ChevronRight size={16} className="group-hover:translate-x-0.5 transition-transform text-gray-500 group-hover:text-[#7C3AED]" />
              </button>

              {/* Shopping Cart Button with Live Badge */}
              <button
                type="button"
                onClick={() => navigate('/cart')}
                className="relative p-2 rounded-xl text-gray-700 hover:text-[#7C3AED] bg-white border border-gray-200 shadow-2xs hover:shadow-xs transition-all cursor-pointer flex items-center justify-center group"
                title="Shopping Cart"
                aria-label="Shopping Cart"
              >
                <ShoppingCart size={20} className="group-hover:scale-105 transition-transform" />
                {totalQuantity > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#EC4899] text-white text-[10px] font-extrabold flex items-center justify-center ring-2 ring-white shadow-xs">
                    {totalQuantity}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* NEW YEAR SALE BANNER (30 Dec to 2 Jan, while the live offer has products; renders nothing otherwise) */}
          <EcommerceNewYearBanner />

          {/* ADVERTISEMENT HERO BANNER CAROUSEL (SCROLLING CARDS) */}
          <EcommerceAdBannerCarousel onSelectCategory={handleSelectCategory} />

          {/* 1. CATEGORIES SECTION (WITH 3D PEDESTAL ICONS) */}
          <EcommerceCategoriesGrid
            onSelectCategory={handleSelectCategory}
          />

          {/* 2. FLASH SALE SECTION (AMBER FLAME PATTERN + 3D LOGO + COUNTDOWN + CAMPAIGN 4 PRODUCTS) */}
          <EcommerceFlashSale campaignId={4} />

          {/* 4. NEW ARRIVALS ("The latest trends, just for you") */}
          <EcommerceHorizontalSection
            title="New Arrivals"
            subtitle="The latest trends, just for you"
            actionText="View All"
            onAction={() => handleSelectCategory('all')}
            products={newArrivals}
            loading={landingLoading}
          />

          {/* 5. MOST VIEWED */}
          <EcommerceHorizontalSection
            title="Most Viewed"
            actionText="Explore More"
            onAction={() => handleSelectCategory('all')}
            products={mostViewed}
            loading={landingLoading}
          />

          {/* 6. YOU MAY LIKE THIS (RECOMMENDATIONS) */}
          <EcommerceHorizontalSection
            title="You May Like This"
            actionText="Explore More"
            onAction={() => handleSelectCategory('all')}
            products={recommendations}
            loading={landingLoading}
          />

          {/* 7. FEATURED THIS WEEK (WARM GOLD DUAL-ROW GRADIENT) */}
          <EcommerceFeaturedWeek
            products={featuredProducts}
            loading={landingLoading}
            onExplore={() => handleSelectCategory('all')}
          />

          {/* 8. RECENTLY VIEWED (SHOWN IF HISTORY PRESENT) */}
          {recentProducts.length > 0 && (
            <EcommerceHorizontalSection
              title="Recently Viewed"
              actionText="View All"
              onAction={() => handleSelectCategory('all')}
              products={recentProducts}
              loading={landingLoading}
            />
          )}

          {/* 9. BOTTOM INTERACTIVE CATEGORY TABS & DYNAMIC PRODUCT GRID */}
          <EcommerceCategoryTabGrid
            onOpenCategoryCatalog={(catId) => handleSelectCategory(catId)}
          />
        </div>
      ) : (
        /* ========================================================================= */
        /* VIEW B: FULL CATALOG & FILTER SIDEBAR VIEW                                 */
        /* (SHOWN WHEN USER EXPLICITLY CLICKS 'ALL PRODUCTS' OR ANY CATEGORY/SEARCH)  */
        /* ========================================================================= */
        <div className="w-full max-w-[1600px] mx-auto px-4 lg:px-8 space-y-6">
          {/* Breadcrumbs & Header */}
          <div className="grid items-center gap-x-5 gap-y-3 border-b border-gray-200 pb-4 md:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1fr)_minmax(19rem,27rem)_auto]">
            <div className="flex min-w-0 items-start gap-3.5 sm:items-center md:col-span-2 xl:col-span-1">
              <button
                type="button"
                onClick={handleBackToStoreHome}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 hover:text-gray-900 hover:bg-gray-50 text-xs sm:text-sm font-bold shadow-2xs hover:shadow-xs transition-all cursor-pointer group hover:-translate-x-0.5 shrink-0 mt-0.5 sm:mt-0"
                title="Back to Store Overview"
              >
                <ArrowLeft size={16} className="text-gray-500 group-hover:text-gray-900 transition-colors" />
                <span>Back</span>
              </button>

              <div className="flex items-center gap-3">
                {activeCategoryObj?.image && (
                  <div className="w-10 h-10 rounded-xl bg-white border border-gray-200 p-1 flex items-center justify-center shrink-0 shadow-2xs">
                    <img
                      src={getImageUrl(activeCategoryObj.image)}
                      alt={activeCategoryObj.name}
                      className="w-full h-full object-contain"
                      onError={applyImagePlaceholder}
                    />
                  </div>
                )}
                <div>
                  <nav className="text-xs text-gray-500 mb-0.5 flex items-center gap-1.5 flex-wrap">
                    <span
                      onClick={handleBackToStoreHome}
                      className="hover:text-[#7C3AED] cursor-pointer"
                    >
                      Home
                    </span>
                    <span>/</span>
                    <span
                      onClick={handleBackToStoreHome}
                      className={`hover:text-[#7C3AED] cursor-pointer ${
                        viewParam === 'all' && !categoryParam && !query ? 'text-gray-900 font-bold' : ''
                      }`}
                    >
                      Store
                    </span>
                    {viewParam === 'all' && !categoryParam && !subParam && !query && (
                      <>
                        <span>/</span>
                        <span className="text-gray-900 font-bold">All Products</span>
                      </>
                    )}
                    {activeCategoryObj && (
                      <>
                        <span>/</span>
                        <span
                          onClick={() => handleSelectCategory(activeCategoryObj.id)}
                          className={`hover:text-[#7C3AED] cursor-pointer ${
                            !subParam ? 'text-gray-900 font-bold' : ''
                          }`}
                        >
                          {activeCategoryObj.name}
                        </span>
                      </>
                    )}
                    {activeSubcategoryObj && (
                      <>
                        <span>/</span>
                        <span className="text-gray-900 font-bold">{activeSubcategoryObj.name}</span>
                      </>
                    )}
                  </nav>

                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-xl sm:text-2xl font-black text-gray-900">
                      {activeSubcategoryObj?.name || activeCategoryObj?.name || 'All Products'}
                    </h2>
                    {!loading && !error && (
                      <span aria-live="polite" className="text-xs font-bold text-[#7C3AED] bg-purple-50 px-2.5 py-1 rounded-full border border-purple-200">
                        {filteredProducts.length} {filteredProducts.length === 1 ? 'Product' : 'Products'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {productSearchInput}

            {/* Top Controls: Mobile Filter Button & Sort By Dropdown */}
            <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3 text-sm font-semibold">
              <button
                ref={filterTrigger}
                type="button"
                aria-expanded={mobileFilterOpen}
                aria-controls="catalog-filters"
                onClick={() => setMobileFilterOpen(!mobileFilterOpen)}
                className="xl:hidden flex items-center gap-1.5 px-3.5 py-2 bg-white border border-gray-300 rounded-xl shadow-2xs text-gray-700 font-bold hover:bg-gray-50 cursor-pointer"
              >
                <Filter size={16} className="text-[#7C3AED]" />
                <span>Filters</span>
              </button>

              <div className="flex items-center gap-2">
                <span className="text-gray-600 hidden sm:inline text-sm">Sort By:</span>
                <select
                  aria-label="Sort by"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="bg-white border border-gray-300 text-gray-800 text-sm rounded-xl px-3 py-1.5 focus:outline-none focus:border-[#7C3AED] shadow-2xs cursor-pointer font-medium"
                >
                  <option value="popular">Most Popular</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                  <option value="rating">Highest Rated</option>
                  <option value="discount">Biggest Discount</option>
                </select>
              </div>

              {/* Shopping Cart Button with Live Badge */}
              <button
                type="button"
                onClick={() => navigate('/cart')}
                className="relative p-2 rounded-xl text-gray-700 hover:text-[#7C3AED] bg-white border border-gray-300 shadow-2xs hover:shadow-xs transition-all cursor-pointer flex items-center justify-center group"
                title="Shopping Cart"
                aria-label="Shopping Cart"
              >
                <ShoppingCart size={19} className="group-hover:scale-105 transition-transform" />
                {totalQuantity > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#EC4899] text-white text-[10px] font-extrabold flex items-center justify-center ring-2 ring-white shadow-xs">
                    {totalQuantity}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* MAIN CATALOG WORKSPACE: Filter Sidebar + Product Grid */}
          <div className="flex flex-col xl:flex-row gap-6 items-start">
            {/* LEFT FILTER SIDEBAR (STICKY ON DESKTOP, DRAWER ON MOBILE) */}
            <aside
              id="catalog-filters"
              aria-label="Filter Products"
              onKeyDown={(event) => {
                if (event.key === 'Escape' && mobileFilterOpen) closeMobileFilters();
              }}
              className={`${
                mobileFilterOpen
                  ? 'fixed inset-y-0 left-0 z-50 flex max-h-dvh w-72 max-w-[90vw] p-5 shadow-2xl'
                  : 'hidden'
              } product-catalog-filters shrink-0 flex-col rounded-r-2xl bg-white xl:sticky xl:inset-y-auto xl:left-auto xl:z-auto xl:flex xl:w-64 xl:rounded-2xl xl:border xl:border-gray-200 xl:p-4 xl:shadow-none`}
            >
              {/* Sidebar Header */}
              <div className="flex shrink-0 items-center justify-between border-b border-gray-200 pb-3">
                <div className="flex items-center gap-2 text-base font-bold text-gray-900">
                  <SlidersHorizontal size={17} className="text-[#7C3AED]" />
                  <span>Filter Products</span>
                </div>
                {(selectedPriceRange !== 'all' || selectedMinRating > 0 || subParam || (categoryParam && categoryParam !== 'all')) && (
                  <button
                    onClick={handleResetFilters}
                    className="text-xs font-bold text-[#7C3AED] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={13} />
                    <span>Reset</span>
                  </button>
                )}
                {mobileFilterOpen && (
                  <button
                    type="button"
                    aria-label="Close filters"
                    onClick={closeMobileFilters}
                    className="xl:hidden grid size-9 place-items-center rounded-lg text-gray-600 hover:bg-purple-50 focus-visible:outline-2 focus-visible:outline-[#7C3AED]"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="shrink-0 py-3">
                <StoreSearchInput
                  compact
                  label="Search categories"
                  clearLabel="Clear category search"
                  placeholder="Search categories..."
                  value={categorySearch}
                  onChange={changeCategorySearch}
                />
              </div>

              <div
                ref={filterOptions}
                role="region"
                aria-label="Filter options"
                tabIndex={0}
                className="product-catalog-filter-options min-h-0 space-y-5 overflow-y-auto overscroll-y-contain rounded-lg pr-2 pb-2 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#7C3AED]"
              >
                {/* 1. Category Hierarchy Filter (Styled matching mobile CategoriesScreen sidebar) */}
                <div className="space-y-2.5">
                  <h4 className="text-sm font-bold text-gray-800 uppercase tracking-wider">Categories</h4>
                  <div className="space-y-1">
                    {/* All Products option */}
                    {(!categoryTerm || 'all products'.includes(categoryTerm)) && <button
                      type="button"
                      aria-current={viewParam === 'all' && !categoryParam && !subParam ? 'true' : undefined}
                      onClick={() => handleSelectCategory('all')}
                      className={`w-full text-left px-2.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center justify-between cursor-pointer border ${
                        viewParam === 'all' && !categoryParam && !subParam
                          ? 'bg-violet-50 text-[#7C3AED] border-violet-200 font-bold shadow-2xs'
                          : 'text-gray-700 hover:bg-gray-50 border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-6 h-6 rounded-lg bg-gray-100 flex items-center justify-center shrink-0 text-gray-600">
                          <LayoutGrid size={14} />
                        </div>
                        <span className="truncate">All Products</span>
                      </div>
                      {viewParam === 'all' && !categoryParam && !subParam && (
                        <Check size={16} className="text-[#7C3AED] shrink-0" />
                      )}
                    </button>}

                    {/* Category Tree with Accordion Subcategories */}
                    {categoryTerm && visibleCategories.length === 0 && !'all products'.includes(categoryTerm) && (
                      <p role="status" className="px-2.5 py-2 text-xs text-gray-500">No matching categories</p>
                    )}
                    {visibleCategories.map(({ category: cat, children: subList }) => {
                      const isCatSelected = String(resolvedCategoryId) === String(cat.id);
                      const isExpanded = categoryTerm ? searchExpansion[cat.id] ?? true : Boolean(expandedCategories[cat.id]);
                      const catImg = getImageUrl(cat.image);

                      return (
                        <div key={cat.id} className="rounded-xl">
                          <div
                            className={`w-full text-left px-2 py-1 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center justify-between border ${
                              isCatSelected && !subParam
                                ? 'bg-violet-50 text-[#7C3AED] border-violet-200 font-bold shadow-2xs'
                                : 'text-gray-700 hover:bg-gray-50 border-transparent'
                            }`}
                          >
                            <button type="button" aria-current={isCatSelected && !subParam ? 'true' : undefined} onClick={() => handleSelectCategory(cat.id)} className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-0.5 text-left focus-visible:outline-2 focus-visible:outline-[#7C3AED]">
                              <div className="w-7 h-7 rounded-lg bg-white border border-gray-200 p-0.5 flex items-center justify-center shrink-0 shadow-2xs">
                                <img
                                  src={catImg}
                                  alt=""
                                  className="w-full h-full object-contain"
                                  onError={applyImagePlaceholder}
                                />
                              </div>
                              <span className="truncate">{cat.name}</span>
                            </button>
                            <div className="flex items-center gap-1">
                              {subList.length > 0 && (
                                <button
                                  type="button"
                                  aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${cat.name}`}
                                  aria-expanded={isExpanded}
                                  onClick={(event) => {
                                    if (categoryTerm) setSearchExpansion((previous) => ({ ...previous, [cat.id]: !isExpanded }));
                                    else toggleCategoryExpand(cat.id, event);
                                  }}
                                  className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-gray-200 text-gray-500 hover:text-gray-700 focus-visible:outline-2 focus-visible:outline-[#7C3AED]"
                                >
                                  <ChevronDown
                                    size={15}
                                    className={`transition-transform duration-200 ${
                                      isExpanded ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Subcategories Accordion */}
                          {isExpanded && subList.length > 0 && (
                            <div className="pl-5 pr-1 py-1 space-y-0.5 border-l-2 border-purple-200 ml-4 mt-1">
                              {subList.map((sub) => {
                                const isSubSelected = String(subParam) === String(sub.id);
                                return (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    aria-current={isSubSelected ? 'true' : undefined}
                                    onClick={() => handleSelectSubcategory(cat.id, sub.id)}
                                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors block truncate cursor-pointer ${
                                      isSubSelected
                                        ? 'text-[#7C3AED] font-bold bg-purple-50'
                                        : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                                    }`}
                                  >
                                    {sub.name}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Price Range Filter */}
                <div className="space-y-2.5 border-t border-gray-100 pt-4">
                  <h4 className="text-sm font-bold text-gray-800 uppercase tracking-wider">Price Range</h4>
                  <div className="space-y-2 text-sm text-gray-700">
                    {[
                      { label: 'All Prices', value: 'all' },
                      { label: 'Under ₹1,000', value: 'under-1000' },
                      { label: '₹1,000 - ₹3,000', value: '1000-3000' },
                      { label: '₹3,000 - ₹5,000', value: '3000-5000' },
                      { label: 'Above ₹5,000', value: 'above-5000' },
                    ].map((p) => (
                      <label key={p.value} className="flex items-center gap-2.5 cursor-pointer py-0.5 hover:text-gray-900">
                        <input
                          type="radio"
                          name="priceFilter"
                          checked={selectedPriceRange === p.value}
                          onChange={() => setSelectedPriceRange(p.value)}
                          className="accent-[#7C3AED] h-4 w-4"
                        />
                        <span>{p.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* 3. Rating Filter */}
                <div className="space-y-2.5 border-t border-gray-100 pt-4">
                  <h4 className="text-sm font-bold text-gray-800 uppercase tracking-wider">Customer Rating</h4>
                  <div className="space-y-2 text-sm text-gray-700">
                    {[
                      { label: 'All Ratings', rating: 0 },
                      { label: '4★ & above', rating: 4 },
                      { label: '3★ & above', rating: 3 },
                      { label: '2★ & above', rating: 2 },
                    ].map((r) => (
                      <label key={r.rating} className="flex items-center gap-2.5 cursor-pointer py-0.5 hover:text-gray-900">
                        <input
                          type="radio"
                          name="ratingFilter"
                          checked={selectedMinRating === r.rating}
                          onChange={() => setSelectedMinRating(r.rating)}
                          className="accent-[#7C3AED] h-4 w-4"
                        />
                        <span className="flex items-center gap-1">
                          {r.label}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </aside>

            {/* RIGHT FULL-WIDTH PRODUCT GRID */}
            <section aria-label="Product results" aria-busy={loading || loadingMore} className="w-full min-w-0 flex-1 space-y-8">
              {(loading || (loadingMore && filteredProducts.length === 0)) && (!error || searchPending) ? (
                <div role="status" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  <span className="sr-only">{productSearch.trim() ? 'Searching products' : 'Loading products'}</span>
                  {Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="bg-white rounded-2xl p-4 border border-gray-200 animate-pulse space-y-3">
                      <div className="aspect-square bg-gray-100 rounded-xl" />
                      <div className="h-4 bg-gray-100 rounded w-3/4" />
                      <div className="h-3 bg-gray-100 rounded w-1/2" />
                      <div className="h-8 bg-gray-100 rounded" />
                    </div>
                  ))}
                </div>
              ) : error ? (
                <div role="alert" className="rounded-3xl border border-gray-200 bg-white p-8 text-center shadow-xs">
                  <h4 className="font-bold text-gray-900">{query ? 'Product search is temporarily unavailable' : 'Products could not be loaded'}</h4>
                  <p className="mt-2 text-sm text-gray-600">Try again to reload the results.</p>
                  <button type="button" onClick={retry} className="mt-4 rounded-xl bg-[#7C3AED] px-4 py-2 text-sm font-bold text-white hover:bg-violet-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C3AED]">
                    Try again
                  </button>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="text-center py-20 bg-white rounded-3xl border border-gray-200 p-8 space-y-4 shadow-xs">
                  <div className="w-16 h-16 mx-auto rounded-full bg-purple-50 text-[#8b3ab5] flex items-center justify-center">
                    <Filter size={28} />
                  </div>
                  <h4 className="text-base font-bold text-gray-900">No matching products found</h4>
                  <p className="text-xs text-gray-500 max-w-md mx-auto" role="status">
                    {query ? `No products match “${query}” with the current category and filters.` : 'No products match the current category and filters.'}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {query && (
                      <button type="button" onClick={() => changeProductSearch('')} className="rounded-xl border border-purple-200 px-4 py-2 text-xs font-bold text-[#7C3AED] hover:bg-purple-50">
                        Clear search
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-[#8b3ab5] to-[#a855f7] text-white text-xs font-bold rounded-xl hover:opacity-95 transition-opacity cursor-pointer shadow-sm"
                    >
                      <RotateCcw size={14} />
                      <span>Reset All Filters</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Product Grid - All Products Rendered */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                    {filteredProducts.map((prod) => (
                      <ProductCard key={`${prod.id}-${prod.variant_id || 0}`} item={prod} />
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProductListingPage;
