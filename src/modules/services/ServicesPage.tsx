// src/modules/services/ServicesPage.jsx
import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useServiceQuery } from './serviceQueries';
import { formatRupees } from './checkoutQuote';
import ServiceSectionState from './components/ServiceSectionState';
import ServiceImage from '../../components/services/ServiceImage';
import { filterServices, filterServiceCategories, getCategoryLayout } from './serviceCatalog';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { getImageUrl } from '../../api/client';
import ServiceBannerCarousel, { getServiceBanner } from '../../components/services/ServiceBannerCarousel';
import { SERVICE_PAGE_BANNERS } from '../../components/services/servicePageBanners';
import ServicesNewYearBanner, { SERVICES_LIST_ID } from '../../components/services/ServicesNewYearBanner';
import { stripHtml } from '../../components/common/RichText';
import { getInsuranceQuotePath } from './insurance/insuranceProducts';
import { isEnquiryService, enquiryPriceLabel } from './serviceCta';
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
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';

// Shared card surface: soft layered shadow, gentle lift on hover (transform/shadow only, no layout work).
const cardSurface = 'min-w-0 rounded-[20px] border border-[#ebe5f5] bg-white shadow-[0_1px_2px_rgba(40,20,70,0.04),0_10px_26px_-18px_rgba(50,25,94,0.28)] hover:border-[#c9b2f3] hover:shadow-[0_2px_4px_rgba(40,20,70,0.05),0_22px_40px_-22px_rgba(91,33,182,0.42)] motion-safe:hover:-translate-y-0.5 motion-safe:transition-[transform,box-shadow,border-color] motion-safe:duration-200 motion-safe:ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600';
const sectionTitle = 'relative pl-3.5 text-[19px] sm:text-[22px] font-extrabold tracking-[-0.028em] leading-snug text-[#25183a] before:absolute before:left-0 before:top-1 before:bottom-1 before:w-1 before:rounded-full before:bg-linear-to-b before:from-[#7c3aed] before:to-[#c4a5f8]';
const primaryCta = 'text-white bg-linear-to-r from-[#5b21b6] to-[#7c3aed] shadow-[0_6px_16px_-8px_rgba(91,33,182,0.75),inset_0_1px_0_rgba(255,255,255,0.18)] group-hover:from-[#4c1d95] group-hover:to-[#6d28d9]';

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
    <div className="w-full max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-12 space-y-7 sm:space-y-9 bg-linear-to-b from-white via-[#faf9fe] to-[#f8f7fc] text-[#241735] motion-reduce:[&_*]:transition-none motion-reduce:[&_*]:animate-none">
      {/* New Year banner (30 Dec to 2 Jan; renders nothing otherwise) */}
      <ServicesNewYearBanner />

      {/* Promotional banners supplied for the Service page. */}
      <div className="rounded-2xl sm:rounded-3xl ring-1 ring-violet-950/10 shadow-[0_22px_44px_-26px_rgba(46,16,101,0.6),0_2px_6px_rgba(36,14,73,0.06)] mb-5 sm:mb-7">
        <ServiceBannerCarousel banners={SERVICE_PAGE_BANNERS} fullWidthArtwork pauseWhenOffscreen />
      </div>

      {/* 2. SEARCH BAR & QUICK FILTERS */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-[#e7e2f1] pb-5 sm:pb-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[25px] sm:text-[32px] leading-tight font-extrabold tracking-[-0.035em] bg-linear-to-r from-[#1d1030] via-[#3b1a6b] to-[#6d28d9] bg-clip-text text-transparent">
            Explore Services
          </span>
          <span className="text-[11px] sm:text-xs text-[#5b2b98] font-semibold rounded-full bg-white px-3 py-1.5 ring-1 ring-[#e3d6fa] shadow-[0_2px_6px_-3px_rgba(91,33,182,0.25)] tabular-nums">
            ({filteredCategories.length} Categories · {filteredServices.length} Services)
          </span>
        </div>

        <div className="relative w-full md:w-[27rem] md:max-w-[47%]">
          <SearchOutlinedIcon aria-hidden="true" sx={{ fontSize: 20 }} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#8a74b3]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search services"
            placeholder="Search PAN, MSEB, Tax, Insurance, Driving License..."
            className="w-full h-12 pl-11 pr-4 text-[13px] sm:text-sm bg-white border border-[#ddd3ee] rounded-2xl placeholder:text-[#7a7290] hover:border-[#c6b2ec] focus:outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-100 font-medium shadow-[0_1px_2px_rgba(40,20,70,0.04),0_8px_20px_-14px_rgba(50,25,94,0.35)] transition-[border-color,box-shadow]"
          />
        </div>
      </div>

      {/* 3. SERVICE CATEGORIES (App UI Layout: 3 equal cards on Row 1, Wide + Narrow card on Row 2) */}
      {isSearching && <p role="status" className="text-xs text-gray-600">Search results for “{search.trim()}”: {filteredCategories.length} categories, {filteredBundles.length} bundles, {filteredServices.length} services.</p>}
      <section className="space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={sectionTitle}>
            Browse Services by Category
          </h2>
          <span className="text-xs font-semibold text-[#655d77] rounded-full border border-[#e6e0f0] bg-white px-3 py-1.5 tabular-nums">
            {filteredCategories.length} Specialized Hubs
          </span>
        </div>

        <ServiceSectionState query={categoriesQuery} label="service categories" empty={!categories.length} skeleton="categories" />
        {!categoriesQuery.isPending && !categoriesQuery.isError && (
          <div className="grid grid-cols-1 sm:grid-cols-16 lg:grid-cols-12 gap-3 sm:gap-5">
            {filteredCategories.map(cat => (
              <button type="button" key={cat.id} onClick={() => handleCategoryClick(cat)}
                className={`${getCategoryLayout(cat) === 'wide' ? 'sm:col-span-8 lg:col-span-4 from-[#faf5ff] to-[#ebdeff]' : 'sm:col-span-8 lg:col-span-4 from-[#fdfcff] to-[#f0ebff]'} min-w-0 rounded-[20px] border border-[#e9e1f6] shadow-[0_1px_2px_rgba(40,20,70,0.04),0_10px_26px_-18px_rgba(50,25,94,0.3),inset_0_1px_0_#ffffff] hover:border-[#c9b2f3] hover:shadow-[0_2px_4px_rgba(40,20,70,0.05),0_22px_40px_-22px_rgba(91,33,182,0.45),inset_0_1px_0_#ffffff] motion-safe:hover:-translate-y-0.5 motion-safe:transition-[transform,box-shadow,border-color] motion-safe:duration-200 motion-safe:ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 text-left relative isolate min-h-32 sm:min-h-40 p-5 xl:p-6 overflow-hidden bg-linear-to-br after:absolute after:-z-10 after:size-44 after:rounded-full after:border-[24px] after:border-white/45 after:-right-10 after:-bottom-14 cursor-pointer flex flex-col gap-3 justify-between group`}>
                <div className="w-[calc(100%-6rem)] space-y-1.5">
                  <h3 className="text-[17px] xl:text-[19px] font-extrabold tracking-[-0.025em] text-[#291b40] leading-snug group-hover:text-[#7C3AED] transition-colors">{cat.name}</h3>
                  {Number(cat.id) === 4 && <p className="text-xs leading-relaxed text-slate-600">SIP calculators, goal planning, and verified educational guides</p>}
                </div>
                <div className={`absolute right-3 bottom-2 ${getCategoryLayout(cat) === 'wide' ? 'w-28 h-24' : 'w-20 h-20'} flex items-center justify-center pointer-events-none drop-shadow-[0_8px_12px_rgba(91,33,182,0.18)] motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105`}>
                  {cat.icon ? <ServiceImage src={getImageUrl(cat.icon)} alt="" sizes="80px" className="w-full h-full object-contain" /> : <BuildOutlinedIcon sx={{ fontSize: 40 }} className="text-[#A654CD]" />}
                </div>
                <span className="inline-flex self-start items-center gap-1.5 text-xs font-bold text-[#5b21b6] group-hover:text-[#4c1d95] rounded-full bg-white px-3.5 py-2 ring-1 ring-[#e3d6fa] shadow-[0_4px_10px_-6px_rgba(91,33,182,0.35)] [&_svg]:motion-safe:transition-transform group-hover:[&_svg]:translate-x-0.5">{Number(cat.id) === 5 ? 'Book Now' : 'Explore Services'} <ArrowForwardIcon sx={{ fontSize: 13 }} /></span>
              </button>
            ))}
          </div>
        )}
        {isSearching && !categoriesQuery.isPending && !categoriesQuery.isError && filteredCategories.length === 0 && <p className="text-sm text-gray-500">No categories match your search.</p>}
      </section>

      {/* 4. VALUE SERVICE BUNDLES & PACKS (Clean 2:1 ratio, uncropped graphics) */}
      <ServiceSectionState query={bundlesQuery} label="service bundles" empty={!bundles.length} />
      {!bundlesQuery.isError && bundles.length > 0 && (
        <section className="space-y-4 sm:space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-linear-to-br from-emerald-50 to-emerald-100 text-emerald-700 ring-1 ring-emerald-200/70 shadow-[0_4px_10px_-6px_rgba(5,150,105,0.45)] flex items-center justify-center">
                <Inventory2OutlinedIcon sx={{ fontSize: 18 }} />
              </div>
              <h2 className="text-[19px] sm:text-[22px] font-extrabold tracking-[-0.028em] leading-snug text-[#25183a]">
                All-in-One Value Packs & Bundles
              </h2>
            </div>
            <span className="text-xs text-emerald-800 font-bold bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
              Save up to 25%
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredBundles.map((bundle) => {
              const savings = Math.max(0, Number(bundle.original_price || 0) - Number(bundle.bundle_price || 0));
              return (
                <Link
                  key={bundle.id}
                  to={`/services/bundle/${bundle.id}`}
                  className={`${cardSurface} overflow-hidden cursor-pointer flex flex-col justify-between group`}
                >
                  <div className="relative aspect-[2/1] w-full bg-[radial-gradient(120%_90%_at_50%_0%,#ffffff_0%,#f6f3fd_55%,#ece6f8_100%)] border-b border-[#eeeaf5] overflow-hidden flex items-center justify-center p-3 sm:p-5">
                    <ServiceImage
                      src={bundle.banner_image ? getImageUrl(bundle.banner_image) : getServiceBanner(bundle.id, bundle.name)}
                      fallbackSrc={getServiceBanner(bundle.id, bundle.name)}
                      sizes="(min-width: 768px) 50vw, 100vw"
                      alt={bundle.name}
                      className="w-full h-full object-contain"
                      style={{ imageRendering: '-webkit-optimize-contrast' }}
                    />
                    {savings > 0 && (
                      <span className="absolute top-3 right-3 sm:top-4 sm:right-4 bg-linear-to-r from-[#047857] to-[#059669] text-white text-xs font-bold px-3 py-1.5 rounded-full shadow-[0_6px_14px_-6px_rgba(4,120,87,0.7)] ring-1 ring-white/30">
                        Save ₹{savings.toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>

                  <div className="p-5 sm:p-6 flex flex-col flex-1 gap-3">
                    <h3 className="font-extrabold text-lg sm:text-xl tracking-tight text-[#211633] group-hover:text-[#7C3AED] transition-colors">
                      {bundle.name}
                    </h3>
                    <p className="text-[13px] sm:text-sm text-[#5e576e] line-clamp-2 leading-relaxed">
                      {stripHtml(bundle.description)}
                    </p>

                    <div className="mt-auto pt-4 border-t border-[#eeeaf5] flex flex-wrap gap-2 items-center justify-between">
                      <div>
                        <div className="flex items-baseline gap-2">
                          <span className="text-[22px] leading-tight font-extrabold tracking-tight tabular-nums text-[#211633]">
                            ₹{Number(bundle.bundle_price).toLocaleString('en-IN')}
                          </span>
                          {Number(bundle.original_price) > Number(bundle.bundle_price) && (
                            <span className="text-xs text-slate-500 line-through">
                              ₹{Number(bundle.original_price).toLocaleString('en-IN')}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-emerald-700 font-bold">Bundle Discount Applied</span>
                      </div>

                      <span className={`px-4 sm:px-5 py-3 rounded-xl text-xs sm:text-sm font-bold ${primaryCta} transition-[background-color,box-shadow] flex items-center gap-1.5 cursor-pointer [&_svg]:motion-safe:transition-transform group-hover:[&_svg]:translate-x-0.5`}>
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
      <section id={SERVICES_LIST_ID} tabIndex={-1} className="space-y-4 sm:space-y-5 scroll-mt-4 focus:outline-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className={sectionTitle}>
              Popular & Certified Services
            </h2>
            <p className="text-[13px] sm:text-sm text-[#655d77] mt-1 pl-3.5">
              Choose from verified legal, government, and financial services
            </p>
          </div>
          <span className="text-xs font-semibold text-[#655d77] rounded-full border border-[#e6e0f0] bg-white px-3 py-1.5">
            Showing {filteredServices.length} services
          </span>
        </div>

        <ServiceSectionState query={servicesQuery} label="services" />
        {!servicesQuery.isPending && !servicesQuery.isError && (filteredServices.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-2xl border border-gray-200 p-8 space-y-3">
            <p className="text-sm font-bold text-gray-700">No services matched your query</p>
            <p className="text-xs text-slate-500">Try searching for PAN, Tax, Insurance, or License</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[740px]:grid-cols-2 min-[1200px]:grid-cols-3 sm:auto-rows-fr gap-4 xl:gap-5">
            {filteredServices.map((srv) => {
              // Price, "From" and rating exactly as the API lists them; a missing value shows nothing.
              const fromPrice = srv.is_starting_price === true || srv.is_starting_price === 1;
              const listed = Number(fromPrice ? (srv.starting_price ?? srv.price) : srv.price);
              const price = Number.isFinite(listed) && listed > 0 ? listed : null;
              const days = srv.estimated_days || 3;
              const rating = Number(srv.rating) > 0 ? Number(srv.rating) : null;
              const enquiry = isEnquiryService(srv);

              return (
                <Link
                  key={srv.id}
                  to={enquiry ? `/services/detail/${srv.id}` : getInsuranceQuotePath(srv.id, srv.name) || `/services/detail/${srv.id}`}
                  state={enquiry ? { startEnquiry: true } : undefined}
                  className={`${cardSurface} p-4 sm:p-5 cursor-pointer flex flex-col justify-between group gap-5`}
                >
                  <div className="flex gap-3 sm:gap-4 items-start">
                    {/* Uncropped Service Image Thumbnail with padded canvas matching mobile Card.tsx */}
                    <div className="w-[30%] max-w-32 h-24 sm:h-28 rounded-2xl overflow-hidden bg-linear-to-br from-[#faf8ff] to-[#efe9fa] ring-1 ring-[#e9e2f6] shadow-[inset_0_1px_0_#ffffff,0_6px_14px_-10px_rgba(50,25,94,0.4)] flex items-center justify-center p-1.5 shrink-0">
                      <ServiceImage
                        src={srv.service_image ? getImageUrl(srv.service_image) : getServiceBanner(srv.id, srv.name)}
                        fallbackSrc={getServiceBanner(srv.id, srv.name)}
                        sizes="128px"
                        alt={srv.name}
                        className="w-full h-full object-contain"
                        style={{ imageRendering: '-webkit-optimize-contrast' }}
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] leading-4 font-bold text-[#5b2b98] bg-[#f4eeff] ring-1 ring-inset ring-[#e6dbfb] px-2.5 py-1 rounded-full line-clamp-1">
                          {srv.category_name || 'Service'}
                        </span>
                        {rating != null && <div className="flex items-center gap-0.5 text-amber-500 shrink-0">
                          <StarIcon sx={{ fontSize: 13 }} />
                          <span className="text-xs font-bold tabular-nums text-[#443852]">{rating}</span>
                        </div>}
                      </div>

                      <h3 className="font-extrabold text-[15px] sm:text-base leading-snug tracking-[-0.018em] text-[#241936] mt-2 group-hover:text-[#7C3AED] transition-colors">
                        {srv.name}
                      </h3>
                      <p className="text-[13px] text-[#5e576e] mt-1.5 line-clamp-2 leading-[1.55]">
                        {stripHtml(srv.description)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-auto pt-4 border-t border-[#eeeaf5] flex flex-wrap gap-2 items-center justify-between">
                    <div>
                      {enquiry ? (
                        <span className="text-sm leading-tight font-extrabold tracking-tight text-[#211633]">{enquiryPriceLabel(srv)}</span>
                      ) : price == null ? null : (
                      <div className="flex items-baseline gap-1">
                        {fromPrice && <span className="text-[11px] text-[#746b83] font-semibold">From</span>}
                        <span className="text-lg leading-tight font-extrabold tabular-nums tracking-tight text-[#211633]" data-testid="service-card-price">
                          ₹{formatRupees(price)}
                        </span>
                        {!fromPrice && <span className="text-[11px] text-[#746b83] font-medium">Listed price</span>}
                      </div>
                      )}
                      <div className="flex items-center gap-1 text-xs text-[#61596e] mt-1">
                        <AccessTimeOutlinedIcon sx={{ fontSize: 13 }} className="text-emerald-600" />
                        <span>Est. {days} working days</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {!enquiry && (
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
                        className="size-10 rounded-xl bg-white hover:bg-violet-50 text-[#5b21b6] border border-[#ded2ef] hover:border-[#c6b2ec] focus-visible:outline-2 focus-visible:outline-violet-600 flex items-center justify-center transition-colors cursor-pointer shadow-[0_2px_6px_-3px_rgba(50,25,94,0.25)] motion-safe:active:scale-95 disabled:opacity-50"
                      >
                        <ShoppingCartOutlinedIcon sx={{ fontSize: 16 }} />
                      </button>
                      )}

                      <span className={`px-3.5 sm:px-4 h-10 rounded-xl text-[13px] font-bold ${primaryCta} transition-[background-color,box-shadow] cursor-pointer flex items-center gap-1 [&_svg]:motion-safe:transition-transform group-hover:[&_svg]:translate-x-0.5`}>
                        <span>{enquiry ? 'Get Started' : 'Book'}</span>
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
      <div className="relative isolate overflow-hidden bg-linear-to-r from-[#efe7ff] via-[#f6f2ff] to-[#fbfaff] rounded-[20px] border border-[#e3d6fa] shadow-[0_10px_26px_-20px_rgba(91,33,182,0.45)] p-5 sm:p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-white ring-1 ring-[#e6dbfb] shadow-[0_8px_18px_-10px_rgba(91,33,182,0.5)] flex items-center justify-center text-[#7c3aed] shrink-0">
            <VerifiedOutlinedIcon sx={{ fontSize: 26 }} />
          </div>
          <div>
            <h4 className="font-extrabold text-sm text-gray-900">100% Data Confidentiality & CA Verification</h4>
            <p className="text-xs text-gray-600 mt-0.5">
              Your personal and financial records are processed strictly through authorized govt channels and certified CAs.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap justify-center items-center gap-2 lg:shrink-0">
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#3b2a55] bg-white px-3 py-1.5 rounded-full border border-[#e6dbfb] shadow-[0_2px_6px_-4px_rgba(50,25,94,0.3)]">
            <LockOutlinedIcon sx={{ fontSize: 14 }} /> 256-bit Encrypted
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#3b2a55] bg-white px-3 py-1.5 rounded-full border border-[#e6dbfb] shadow-[0_2px_6px_-4px_rgba(50,25,94,0.3)]">
            <ShieldOutlinedIcon sx={{ fontSize: 14 }} /> Authorized Govt Vendors
          </span>
        </div>
      </div>
    </div>
  );
};

export default ServicesPage;
