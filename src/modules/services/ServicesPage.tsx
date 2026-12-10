// src/modules/services/ServicesPage.jsx
import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useServiceQuery } from './serviceQueries';
import ServiceSectionState from './components/ServiceSectionState';
import ServiceImage from '../../components/services/ServiceImage';
import { filterServices, filterServiceCategories, getCategoryLayout } from './serviceCatalog';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { getImageUrl } from '../../api/client';
import ServiceBannerCarousel, { getServiceBanner } from '../../components/services/ServiceBannerCarousel';
import { SERVICE_PAGE_BANNERS } from '../../components/services/servicePageBanners';
import { stripHtml } from '../../components/common/RichText';
import { getInsuranceQuotePath } from './insurance/insuranceProducts';
import { useServiceCart } from '../../context/ServiceCartContext';
import { useAuth } from '../../context/AuthContext';

// Material UI Icons
import BuildOutlinedIcon from '@mui/icons-material/BuildOutlined';
import StarIcon from '@mui/icons-material/Star';
import AccessTimeOutlinedIcon from '@mui/icons-material/AccessTimeOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import ShoppingCartOutlinedIcon from '@mui/icons-material/ShoppingCartOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';

export const ServicesPage: React.FC = () => {
  const navigate = useNavigate();
  const { addToCart } = useServiceCart();
  const { isAuthenticated, openAuth } = useAuth();
  const [addingId, setAddingId] = useState<number | null>(null);

  const categoriesQuery = useServiceQuery('categories');
  const bundlesQuery = useServiceQuery('bundles');
  const servicesQuery = useServiceQuery('list');
  const categories: any[] = categoriesQuery.data || [];
  const bundles: any[] = bundlesQuery.data || [];
  const services: any[] = servicesQuery.data || [];
  const [searchQuery, setSearchQuery] = useState('');
  const search = useDebouncedValue(searchQuery);

  const handleQuickAddToCart = async (srv: any) => {
    if (!isAuthenticated) {
      openAuth('login');
      return;
    }
    const sId = Number(srv.id);
    const variantId = Number(srv.default_variant_id);
    if (!Number.isSafeInteger(variantId) || variantId <= 0) {
      navigate(getInsuranceQuotePath(srv.id, srv.name) || `/services/detail/${sId}`);
      return;
    }
    setAddingId(sId);
    try {
      await addToCart({
        service_id: sId,
        variant_id: variantId,
      });
    } catch (e) {
      console.warn('Failed to add service to cart:', e);
    } finally {
      setAddingId(null);
    }
  };

  const handleCategoryClick = (cat: any) => {
    const displayType = String(cat.display_type || 'list').toLowerCase();
    const catName = String(cat.name || '').toLowerCase();

    if (Number(cat.id) === 2 || catName.includes('insurance')) {
      navigate('/insurance');
    } else if (displayType === 'content' || catName.includes('mutual fund')) {
      navigate('/services/mutual-funds');
    } else if (displayType === 'direct' && cat.direct_service_id) {
      navigate(`/services/detail/${cat.direct_service_id}`);
    } else {
      navigate(`/services/category/${cat.id}`);
    }
  };

  const filteredServices = useMemo(() => filterServices(services, search), [services, search]);
  const filteredCategories = useMemo(() => filterServiceCategories(categories, services, search), [categories, services, search]);
  const filteredBundles = useMemo(() => filterServices(bundles, search), [bundles, search]);
  const isSearching = Boolean(search.trim());

  return (
    <div className="w-full mx-auto px-4 lg:px-8 pt-2 pb-4 space-y-4">
      {/* Promotional banners supplied for the Service page. */}
      <ServiceBannerCarousel banners={SERVICE_PAGE_BANNERS} fullWidthArtwork />

      {/* 2. SEARCH BAR & QUICK FILTERS */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm sm:text-base font-black text-gray-900">
            Explore Services
          </span>
          <span className="text-xs text-gray-400 font-semibold">
            ({filteredCategories.length} Categories · {filteredServices.length} Services)
          </span>
        </div>

        <div className="w-full sm:w-96 sm:max-w-[45%]">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search services"
            placeholder="Search PAN, MSEB, Tax, Insurance, Driving License..."
            className="w-full px-4 py-2.5 text-xs bg-white border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#7C3AED] font-medium shadow-2xs"
          />
        </div>
      </div>

      {/* 3. SERVICE CATEGORIES (App UI Layout: 3 equal cards on Row 1, Wide + Narrow card on Row 2) */}
      {isSearching && <p role="status" className="text-xs text-gray-600">Search results for “{search.trim()}”: {filteredCategories.length} categories, {filteredBundles.length} bundles, {filteredServices.length} services.</p>}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3 border-b border-gray-200 pb-2">
          <h2 className="text-sm sm:text-base font-black text-gray-900">
            Browse Services by Category
          </h2>
          <span className="text-xs text-gray-400">
            {filteredCategories.length} Specialized Hubs
          </span>
        </div>

        <ServiceSectionState query={categoriesQuery} label="service categories" empty={!categories.length} skeleton="categories" />
        {!categoriesQuery.isPending && !categoriesQuery.isError && (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            {filteredCategories.map(cat => (
              <button type="button" key={cat.id} onClick={() => handleCategoryClick(cat)}
                className={`${getCategoryLayout(cat) === 'wide' ? 'sm:col-span-8' : 'sm:col-span-4'} text-left relative h-32 rounded-2xl p-5 overflow-hidden border border-[#ECE7FF] bg-gradient-to-br from-[#FAF8FF] to-[#EFEAFF] shadow-xs hover:shadow-xl hover:-translate-y-1 transition-all duration-300 cursor-pointer flex flex-col justify-between group`}>
                <div className="max-w-[65%] space-y-1">
                  <h3 className="text-sm sm:text-base font-black text-[#1F2937] leading-snug group-hover:text-[#7C3AED] transition-colors">{cat.name}</h3>
                  {Number(cat.id) === 4 && <p className="text-[11px] text-gray-500 line-clamp-1">SIP calculators, goal planning, and verified educational guides</p>}
                </div>
                <div className={`absolute right-3 bottom-2 ${getCategoryLayout(cat) === 'wide' ? 'w-28 h-24' : 'w-20 h-20'} flex items-center justify-center pointer-events-none group-hover:scale-108 transition-transform duration-300`}>
                  {cat.icon ? <ServiceImage src={getImageUrl(cat.icon)} alt="" sizes="80px" className="w-full h-full object-contain" /> : <BuildOutlinedIcon sx={{ fontSize: 40 }} className="text-[#A654CD]" />}
                </div>
                <span className="text-[11px] font-bold text-[#7C3AED] group-hover:underline">{Number(cat.id) === 5 ? 'Book Now' : 'Explore Services'} <ArrowForwardIcon sx={{ fontSize: 13 }} /></span>
              </button>
            ))}
          </div>
        )}
        {isSearching && !categoriesQuery.isPending && !categoriesQuery.isError && filteredCategories.length === 0 && <p className="text-sm text-gray-500">No categories match your search.</p>}
      </section>

      {/* 4. VALUE SERVICE BUNDLES & PACKS (Clean 2:1 ratio, uncropped graphics) */}
      <ServiceSectionState query={bundlesQuery} label="service bundles" empty={!bundles.length} />
      {!bundlesQuery.isError && bundles.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between border-b border-gray-200 pb-3">
            <div className="flex items-center gap-2">
              <div className="p-1 rounded-md bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <Inventory2OutlinedIcon sx={{ fontSize: 18 }} />
              </div>
              <h2 className="text-sm sm:text-base font-black text-gray-900">
                All-in-One Value Packs & Bundles
              </h2>
            </div>
            <span className="text-xs text-emerald-700 font-bold bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
              Save up to 25%
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredBundles.map((bundle) => {
              const savings = Math.max(0, Number(bundle.original_price || 0) - Number(bundle.bundle_price || 0));
              return (
                <Link
                  key={bundle.id}
                  to={`/services/bundle/${bundle.id}`}
                  className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs hover:shadow-xl transition-all duration-300 cursor-pointer flex flex-col justify-between group"
                >
                  <div className="relative aspect-[2/1] w-full bg-gradient-to-br from-[#F8F9FD] to-[#EEF0F8] overflow-hidden flex items-center justify-center p-1.5">
                    <ServiceImage
                      src={bundle.banner_image ? getImageUrl(bundle.banner_image) : getServiceBanner(bundle.id, bundle.name)}
                      fallbackSrc={getServiceBanner(bundle.id, bundle.name)}
                      sizes="(min-width: 768px) 50vw, 100vw"
                      alt={bundle.name}
                      className="w-full h-full object-contain group-hover:scale-102 transition-transform duration-500 drop-shadow-2xs"
                      style={{ imageRendering: '-webkit-optimize-contrast' }}
                    />
                    {savings > 0 && (
                      <span className="absolute top-3 right-3 bg-emerald-600 text-white text-[11px] font-black px-3 py-1 rounded-full shadow-md">
                        Save ₹{savings.toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>

                  <div className="p-5 space-y-3">
                    <h3 className="font-black text-sm sm:text-base text-gray-900 group-hover:text-[#7C3AED] transition-colors">
                      {bundle.name}
                    </h3>
                    <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed">
                      {stripHtml(bundle.description)}
                    </p>

                    <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                      <div>
                        <div className="flex items-baseline gap-2">
                          <span className="text-base font-black text-gray-900">
                            ₹{Number(bundle.bundle_price).toLocaleString('en-IN')}
                          </span>
                          {Number(bundle.original_price) > Number(bundle.bundle_price) && (
                            <span className="text-xs text-gray-400 line-through">
                              ₹{Number(bundle.original_price).toLocaleString('en-IN')}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-emerald-700 font-bold">Bundle Discount Applied</span>
                      </div>

                      <span className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#8b3ab5] to-[#a855f7] shadow-sm group-hover:opacity-95 flex items-center gap-1.5 cursor-pointer">
                        <span>View Pack</span>
                        <ArrowForwardIcon sx={{ fontSize: 14 }} />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
          {isSearching && filteredBundles.length === 0 && <p className="text-sm text-gray-500">No bundles match your search.</p>}
        </section>
      )}

      {/* 5. ALL ACTIVE SERVICES GRID (Clean 2:1 Service image display without cutting off illustrations) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-gray-200 pb-3">
          <div>
            <h2 className="text-sm sm:text-base font-black text-gray-900">
              Popular & Certified Services
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Choose from verified legal, government, and financial services
            </p>
          </div>
          <span className="text-xs font-semibold text-gray-500">
            Showing {filteredServices.length} services
          </span>
        </div>

        <ServiceSectionState query={servicesQuery} label="services" />
        {!servicesQuery.isPending && !servicesQuery.isError && (filteredServices.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-2xl border border-gray-200 p-8 space-y-3">
            <p className="text-sm font-bold text-gray-700">No services matched your query</p>
            <p className="text-xs text-gray-400">Try searching for PAN, Tax, Insurance, or License</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredServices.map((srv) => {
              const price = Number(srv.price || 0);
              const days = srv.estimated_days || 3;
              const rating = Number(srv.rating || 4.5);

              return (
                <Link
                  key={srv.id}
                  to={getInsuranceQuotePath(srv.id, srv.name) || `/services/detail/${srv.id}`}
                  className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs hover:shadow-lg hover:-translate-y-1 transition-all duration-300 cursor-pointer flex flex-col justify-between group space-y-4"
                >
                  <div className="flex gap-3.5 items-start">
                    {/* Uncropped Service Image Thumbnail with padded canvas matching mobile Card.tsx */}
                    <div className="w-28 h-20 sm:w-32 sm:h-22 rounded-xl overflow-hidden bg-gradient-to-br from-[#F8F9FD] to-[#EEF0F8] border border-gray-100 flex items-center justify-center p-1.5 shrink-0 group-hover:scale-102 transition-transform">
                      <ServiceImage
                        src={srv.service_image ? getImageUrl(srv.service_image) : getServiceBanner(srv.id, srv.name)}
                        fallbackSrc={getServiceBanner(srv.id, srv.name)}
                        sizes="128px"
                        alt={srv.name}
                        className="w-full h-full object-contain drop-shadow-2xs"
                        style={{ imageRendering: '-webkit-optimize-contrast' }}
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold text-violet-700 bg-violet-50 px-2 py-0.5 rounded-full line-clamp-1 border border-violet-100">
                          {srv.category_name || 'Service'}
                        </span>
                        <div className="flex items-center gap-0.5 text-amber-500 shrink-0">
                          <StarIcon sx={{ fontSize: 13 }} />
                          <span className="text-[11px] font-bold text-gray-700">{rating}</span>
                        </div>
                      </div>

                      <h3 className="font-bold text-xs sm:text-sm text-gray-900 mt-1 line-clamp-1 group-hover:text-[#7C3AED] transition-colors">
                        {srv.name}
                      </h3>
                      <p className="text-xs text-gray-500 mt-0.5 line-clamp-2 leading-relaxed">
                        {stripHtml(srv.description)}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                    <div>
                      <div className="flex items-baseline gap-1">
                        <span className="text-sm font-black text-gray-900">
                          ₹{price.toLocaleString('en-IN')}
                        </span>
                        <span className="text-[10px] text-gray-400 font-medium">Listed price</span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px] text-gray-500 mt-0.5">
                        <AccessTimeOutlinedIcon sx={{ fontSize: 13 }} className="text-emerald-600" />
                        <span>Est. {days} working days</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleQuickAddToCart(srv);
                        }}
                        disabled={addingId === Number(srv.id)}
                        aria-label={`Add ${srv.name} to cart`}
                        title="Add to Services Cart"
                        className="w-8 h-8 rounded-xl bg-purple-50 hover:bg-[#7C3AED] hover:text-white text-[#7C3AED] border border-purple-200/80 flex items-center justify-center transition-all cursor-pointer shadow-2xs hover:shadow-xs active:scale-95 disabled:opacity-50"
                      >
                        <ShoppingCartOutlinedIcon sx={{ fontSize: 16 }} />
                      </button>

                      <span className="px-3 py-1.5 rounded-xl text-xs font-bold text-[#8b3ab5] bg-purple-50 hover:bg-purple-100 transition-colors cursor-pointer flex items-center gap-1">
                        <span>Book</span>
                        <ArrowForwardIcon sx={{ fontSize: 13 }} />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        ))}
      </section>

      {/* 6. TRUST & SAFETY BADGE */}
      <div className="bg-gradient-to-r from-violet-50 via-pink-50 to-amber-50 rounded-2xl border border-pink-200/60 p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-white shadow-xs flex items-center justify-center text-[#A654CD] shrink-0">
            <VerifiedOutlinedIcon sx={{ fontSize: 26 }} />
          </div>
          <div>
            <h4 className="font-extrabold text-sm text-gray-900">100% Data Confidentiality & CA Verification</h4>
            <p className="text-xs text-gray-600 mt-0.5">
              Your personal and financial records are processed strictly through authorized govt channels and certified CAs.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-bold text-gray-700 bg-white/80 px-3 py-1.5 rounded-lg border border-gray-200">
            <LockOutlinedIcon sx={{ fontSize: 14 }} /> 256-bit Encrypted
          </span>
          <span className="text-xs font-bold text-gray-700 bg-white/80 px-3 py-1.5 rounded-lg border border-gray-200">
            <ShieldOutlinedIcon sx={{ fontSize: 14 }} /> Authorized Govt Vendors
          </span>
        </div>
      </div>
    </div>
  );
};

export default ServicesPage;
