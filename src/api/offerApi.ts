// src/api/offerApi.ts
// CMS "product offer" entries (content zones in /v1/campaign/home whose navigation opens a product list)
// and their products from /v1/cms/content/:id/products. Errors are thrown so callers can tell a failed
// request (show Retry) from an offer that has ended or has no products.
import api from './client';
import { ENDPOINTS } from './endpoints';
import { normalizeProduct } from '../modules/ecommerce/utils/normalizeProduct';

export type ProductOfferEntry = {
  contentId: string;
  title: string;
  /** End of the offer in ms, or null when the API gives none. */
  endsAt: number | null;
};

/** CMS times come as "YYYY-MM-DD HH:mm:ss" without a zone; the CMS runs on India time. */
export function cmsTime(value: unknown): number | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(value.trim()) ? value.trim().replace(' ', 'T') + '+05:30' : value.trim();
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

const toEntry = (content: any): ProductOfferEntry | null => {
  const id = content?.contentId ?? content?.content_id ?? content?.navigation?.contentId;
  if (id == null || !/^[1-9]\d*$/.test(String(id))) return null;
  return { contentId: String(id), title: String(content?.title || '').trim(), endsAt: cmsTime(content?.endAt ?? content?.end_at) };
};

/** The store's promotional banner entry when it opens a product offer list. Throws if the request fails. */
export async function fetchPromotionalOffer(): Promise<ProductOfferEntry | null> {
  const res = await api.get('/v1/campaign/home');
  const content = (res.data?.data || res.data)?.content || {};
  const banner = content.promotional_banner;
  const destination = banner?.navigation?.destination ?? banner?.images?.[0]?.navigation?.destination;
  return destination === 'product_offer' ? toEntry(banner) : null;
}

export type OfferProducts = {
  entry: ProductOfferEntry | null;
  products: ReturnType<typeof normalizeProduct>[];
};

/** Every product of a CMS content entry, following further pages if the API ever pages them. Throws on failure. */
export async function fetchOfferProducts(contentId: string): Promise<OfferProducts> {
  const url = ENDPOINTS.cms.contentProducts(contentId);
  const first = await api.get(url);
  const payload = first.data?.data || first.data || {};
  const list: any[] = Array.isArray(payload.products) ? [...payload.products] : [];
  const paging = payload.pagination || first.data?.pagination || {};
  const totalPages = Number(paging.totalPages ?? paging.total_pages ?? payload.totalPages ?? 1);
  for (let page = 2; Number.isFinite(totalPages) && page <= Math.min(totalPages, 50); page += 1) {
    const next = await api.get(url, { params: { page } });
    const more = (next.data?.data || next.data || {}).products;
    if (!Array.isArray(more) || !more.length) break;
    list.push(...more);
  }
  const seen = new Set<string>();
  const products = list.map(normalizeProduct).filter((p: any) => {
    if (!p) return false;
    const key = `${p.id}-${p.variant_id || 0}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { entry: toEntry(payload.content), products };
}

export type ServiceOfferEntry = ProductOfferEntry & {
  /** The existing web page the offer opens. */
  path: string;
};

/** Web page for a CMS service navigation, or null when the site has no page for that destination. */
function servicePath(navigation: any): string | null {
  const id = navigation?.targetId ?? navigation?.target_id;
  if (id == null || !/^[1-9]\d*$/.test(String(id))) return null;
  switch (navigation?.destination) {
    case 'service_category': return `/services/category/${id}`;
    case 'service':
    case 'service_details': return `/services/detail/${id}`;
    case 'service_bundle':
    case 'bundle': return `/services/bundle/${id}`;
    default: return null;
  }
}

/** The Services page's promotional_banner entry (/v1/service-campaign/home) when it opens a page this
 *  site has. Throws if the request fails. */
export async function fetchServicePromotionalOffer(): Promise<ServiceOfferEntry | null> {
  const res = await api.get('/v1/service-campaign/home');
  const banner = ((res.data?.data || res.data)?.content || {}).promotional_banner;
  if (!banner || (banner.status && banner.status !== 'active')) return null;
  const path = servicePath(banner.navigation) ?? servicePath(banner.images?.[0]?.navigation);
  const entry = toEntry(banner);
  return path && entry ? { ...entry, path } : null;
}
