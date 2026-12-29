// src/modules/services/ServiceCategoryPage.jsx
import React, { useMemo, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useServiceQuery } from './serviceQueries';
import { formatRupees } from './checkoutQuote';
import ServiceSectionState from './components/ServiceSectionState';
import ServiceImage from '../../components/services/ServiceImage';
import { filterServices } from './serviceCatalog';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { getImageUrl } from '../../api/client';
import ServiceBannerCarousel, { getServiceBanner } from '../../components/services/ServiceBannerCarousel';
import { SERVICE_PAGE_BANNERS } from '../../components/services/servicePageBanners';
import { stripHtml } from '../../components/common/RichText';
import { useServiceCart } from '../../context/ServiceCartContext';
import { isEnquiryService, enquiryPriceLabel } from './serviceCta';
import { useAuth } from '../../context/AuthContext';

// Material UI Icons
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import StarIcon from '@mui/icons-material/Star';
import AccessTimeOutlinedIcon from '@mui/icons-material/AccessTimeOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import BuildOutlinedIcon from '@mui/icons-material/BuildOutlined';
import ShoppingCartOutlinedIcon from '@mui/icons-material/ShoppingCartOutlined';


export const ServiceCategoryPage: React.FC = () => {
  const { categoryId } = useParams<{ categoryId?: string }>();
  const navigate = useNavigate();
  const { addToCart } = useServiceCart();
  const { isAuthenticated, openAuth } = useAuth();
  const [addingId, setAddingId] = useState<number | null>(null);

  const query = useServiceQuery('category', categoryId);
  const category = query.data?.data?.category || null;
  const services: any[] = query.data?.data?.services || [];
  const loading = query.isPending;
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const filtered = useMemo(() => filterServices(services, debouncedSearch, false), [services, debouncedSearch]);

  const handleQuickAddToCart = async (srv: any) => {
    if (!isAuthenticated) {
      openAuth('login');
      return;
    }
    const sId = Number(srv.id);
    const variantId = Number(srv.default_variant_id);
    if (!Number.isSafeInteger(variantId) || variantId <= 0) {
      navigate(`/services/detail/${sId}`);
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

  if (query.isError) return <ServiceSectionState query={query} label="category services" />;

  return (
    <div className="w-full mx-auto px-4 lg:px-8 pt-2 pb-4 space-y-4 font-['Poppins',sans-serif]">
      <ServiceSectionState query={query} label="category services" />
      {/* 1. TOP PROMOTIONAL SERVICE BANNERS CAROUSEL (like above) */}
      <ServiceBannerCarousel banners={SERVICE_PAGE_BANNERS} fullWidthArtwork />

      {/* 2. Breadcrumbs & Back Navigation */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/services')}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 hover:text-gray-900 hover:bg-gray-50 text-xs sm:text-sm font-bold shadow-2xs hover:shadow-xs transition-all cursor-pointer group hover:-translate-x-0.5"
          title="Back to All Services"
        >
          <ArrowBackIcon sx={{ fontSize: 16 }} className="text-gray-500 group-hover:text-gray-900 transition-colors" />
          <span>All Services</span>
        </button>
        <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-500">
          <Link to="/" className="hover:text-gray-800 transition-colors">Home</Link>
          <span>/</span>
          <Link to="/services" className="hover:text-gray-800 transition-colors">Services</Link>
          <span>/</span>
          <span className="text-gray-900 font-bold">{category?.name || 'Category'}</span>
        </div>
      </div>

      {/* 3. Category Hero Card */}
      <div className="bg-gradient-to-r from-violet-600 via-purple-600 to-pink-500 rounded-3xl p-6 sm:p-8 text-white shadow-md relative overflow-hidden">
        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/20 backdrop-blur-md p-3 flex items-center justify-center shrink-0 border border-white/30">
              {category?.icon ? (
                <ServiceImage
                  src={getImageUrl(category.icon)}
                  alt={category.name}
                  className="w-full h-full object-contain filter drop-shadow"
                />
              ) : (
                <BuildOutlinedIcon sx={{ fontSize: 36 }} className="text-white" />
              )}
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-pink-200">
                Official Government & Certified Hub
              </span>
              <h1 className="text-xl sm:text-3xl font-black mt-1 leading-tight">
                {category?.name || 'Services'}
              </h1>
              <p className="text-xs text-white/80 mt-1 max-w-xl">
                Explore end-to-end verified applications, document renewals, and expert advisory with fast processing.
              </p>
            </div>
          </div>

          <div className="w-full sm:w-72">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search category services"
              placeholder={`Search in ${category?.name || 'category'}...`}
              className="w-full px-4 py-2.5 text-xs bg-white text-gray-900 rounded-xl outline-none shadow-sm placeholder:text-gray-400 font-medium"
            />
          </div>
        </div>
      </div>

      {/* 3. Services Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-gray-200 pb-3">
          <h2 className="text-sm sm:text-base font-black text-gray-900">
            Available Services ({filtered.length})
          </h2>
          <span className="text-xs text-gray-500 font-medium">Verified by Govt Agents</span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-44 rounded-2xl bg-gray-100 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-2xl border border-gray-200 p-8 space-y-2">
            <h3 className="font-bold text-gray-900 text-sm">No services found</h3>
            <p className="text-xs text-gray-400">Try clearing your search query or view all services.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((srv) => {
              // Price, "From" and rating exactly as the API lists them; a missing value shows nothing.
              const fromPrice = srv.is_starting_price === true || srv.is_starting_price === 1;
              const listed = Number(fromPrice ? (srv.starting_price ?? srv.price) : srv.price);
              const price = Number.isFinite(listed) && listed > 0 ? listed : null;
              const days = srv.estimated_days || 3;
              const rating = Number(srv.rating) > 0 ? Number(srv.rating) : null;
              const reviews = srv.review_count || 0;
              const enquiry = isEnquiryService(srv);

              return (
                <Link
                  key={srv.id}
                  to={`/services/detail/${srv.id}`}
                  state={enquiry ? { startEnquiry: true } : undefined}
                  className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs hover:shadow-xl hover:-translate-y-1 transition-all duration-300 cursor-pointer flex flex-col justify-between group space-y-4"
                >
                  <div className="flex gap-4 items-start">
                    <div className="w-24 h-20 sm:w-28 sm:h-20 rounded-xl overflow-hidden bg-gradient-to-br from-[#F8F9FD] to-[#EEF0F8] border border-gray-100 flex items-center justify-center p-1.5 shrink-0 group-hover:scale-102 transition-transform">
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
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                          {days} Days Delivery
                        </span>
                        {rating != null && <div className="flex items-center gap-0.5 text-amber-500 shrink-0">
                          <StarIcon sx={{ fontSize: 13 }} />
                          <span className="text-[11px] font-bold text-gray-800">{rating}</span>
                          {reviews > 0 && <span className="text-[10px] text-gray-400">({reviews})</span>}
                        </div>}
                      </div>

                      <h3 className="font-extrabold text-xs sm:text-sm text-gray-900 mt-1 line-clamp-1 group-hover:text-[#7C3AED] transition-colors">
                        {srv.name}
                      </h3>
                      <p className="text-xs text-gray-500 mt-1 line-clamp-2 leading-relaxed">
                        {stripHtml(srv.description)}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                    {enquiry ? (
                      <span className="text-xs font-black text-gray-900">{enquiryPriceLabel(srv)}</span>
                    ) : price == null ? <span /> : (
                    <div>
                      <span className="text-sm font-black text-gray-900" data-testid="service-card-price">
                        {fromPrice ? 'From ' : ''}₹{formatRupees(price)}
                      </span>
                      {!fromPrice && <span className="text-[10px] text-gray-400 block font-medium">Listed price</span>}
                    </div>
                    )}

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
                        className="w-8 h-8 rounded-xl bg-purple-50 hover:bg-[#7C3AED] hover:text-white text-[#7C3AED] border border-purple-200/80 flex items-center justify-center transition-all cursor-pointer shadow-2xs hover:shadow-xs active:scale-95 disabled:opacity-50"
                      >
                        <ShoppingCartOutlinedIcon sx={{ fontSize: 16 }} />
                      </button>
                      )}

                      <span className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#8b3ab5] to-[#a855f7] shadow-xs group-hover:opacity-95 transition-all flex items-center gap-1.5 cursor-pointer">
                        <span>Get Started</span>
                        <ArrowForwardIcon sx={{ fontSize: 13 }} />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Help & Support Banner */}
      <div className="bg-gray-50 border border-gray-200 rounded-2xl p-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <VerifiedOutlinedIcon sx={{ fontSize: 24 }} className="text-emerald-600" />
          <div>
            <h4 className="text-xs font-bold text-gray-900">Need Custom Corporate Processing?</h4>
            <p className="text-[11px] text-gray-500">
              Bulk submissions for employee tax filing, group insurance, and visa passports are available with custom invoicing.
            </p>
          </div>
        </div>
        <button
          onClick={() => navigate('/customer-support')}
          className="px-4 py-2 rounded-xl text-xs font-bold text-gray-700 bg-white border border-gray-300 hover:bg-gray-100 transition-colors cursor-pointer"
        >
          Contact Support
        </button>
      </div>
    </div>
  );
};

export default ServiceCategoryPage;
