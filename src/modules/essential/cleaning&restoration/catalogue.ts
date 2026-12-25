import type { CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getApiSession, getImageUrl } from '../../../api/client';
import * as api from './api';

export const root = '/essentials/cleaning-restoration';
export const historyPath = root + '/my-enquiries';
export const errorText = (e: unknown) => api.getCleaningRestorationError(e).message || 'Please try again.';
export const key = (s = '') => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const images = import.meta.glob<string>('./assete/*.svg', { eager: true, import: 'default' });
const tones: Record<string,string> = {
  'sports-shoes':'#fff4c7', 'leather-shoes':'#fce9df', 'bags-backpacks':'#fcf1d9',
  jackets:'#e1eefa', sofas:'#e5f1e2', helmets:'#e9eaf2', 'trolley-bags':'#eee6fa',
  'soft-toys':'#fce5eb', 'leather-bag':'#fff0d7', 'leather-jacket':'#dcebf9',
  'leather-sofa':'#fae6d8', 'leather-accessories':'#f3e7fa',
};
// Visible product bounds inside each 256x256 SVG (left, top, right, bottom), measured from the files.
// Display only: lets the page give every product the same visual scale and ground line.
type Bounds = [number, number, number, number];
const bounds: Record<string, Bounds> = {
  'bags-backpacks':[25,11,231,245], cleaning:[17,11,238,245], 'deep-cleaning':[11,31,243,226], helmets:[11,17,244,240],
  jackets:[12,21,244,233], 'leather-accessories':[11,35,245,221], 'leather-bag':[13,12,242,245], 'leather-jacket':[24,11,233,245],
  'leather-shoes':[12,61,245,198], 'leather-sofa':[11,60,245,195], 'odour-removal':[74,10,182,245], restoration:[11,16,244,240],
  sofas:[11,55,244,201], 'soft-toys':[16,12,240,245], 'sports-shoes':[11,56,245,199], 'stain-removal':[11,27,245,230], 'trolley-bags':[55,10,200,245],
};
const fullBounds: Bounds = [10,10,246,246];
export const fit = ([l,t,r,b]: Bounds = fullBounds) => ({
  '--cw': (r-l)/256, '--ch': (b-t)/256, '--gl': l/256, '--gb': 1-b/256,
}) as CSSProperties;
const assets = Object.entries(images).map(([path,src]) => {
  const name = path.split('/').pop()!.replace('.svg','');
  return { name, src, tone: tones[name] || '#fff4d6', bounds: bounds[name] };
});
// Category keys from the API that are spelled differently from the file names.
const aliases: Record<string,string> = { bagbackpack:'bagsbackpack', toy:'softtoy' };
export function art(...names: (string | null | undefined)[]) {
  for (const name of names) {
    if (!name) continue;
    const base = key(name.replace(/\.svg$/i,'')).replace('andbackpack','backpack').replace(/s$/,'');
    const id = aliases[base] || base;
    const found = assets.find(a => key(a.name).replace(/s$/,'') === id);
    if (found) return found;
  }
}
export function picture(item: api.CatalogueItem) {
  // The category code/name (e.g. LEATHER_JACKET) is more specific than the shared icon key ("jacket").
  const local = art(item.imageKey,item.code,item.name,item.iconKey,item.icon_key);
  const url = item.imageUrl || item.image_url;
  return local || { src: url ? getImageUrl(url) : undefined, tone:'#f3eefb', bounds: undefined as Bounds | undefined };
}

export function useCareQuery<T>(id: string[], load: () => Promise<T>, enabled = true) {
  return useQuery({queryKey:['care',getApiSession(), ...id], queryFn:load, enabled, retry:false, staleTime:60000});
}
// These are navigation labels only. A query or enquiry always needs an API-issued ID.
const services = ['Cleaning', 'Restoration'];
function serviceName(item: api.CatalogueItem) {
  const names = [key(item.code), key(item.name)];
  return services.find(name => names.includes(key(name))) || item.name;
}

export function useCatalogue(params: URLSearchParams) {
  const providers = useCareQuery(['providers'], api.getProviders);
  const available = providers.data?.filter(api.isCatalogueItemActive) || [];
  const provider = available.find(p => String(p.id) === params.get('provider')) ||
    available.find(p => key(p.name) === 'unitedshine') || available[0];

  // Only use the unscoped mobile endpoints if the server returned no providers.
  // Never use them to bypass an inactive provider or a denied request.
  const ready = providers.isSuccess && (!providers.data.length || !!provider);
  const types = useCareQuery(['types', provider?.id], () =>
    provider ? api.getProviderTypes(provider.id) : api.getTypes(), ready);
  const choices = types.data?.filter(api.isCatalogueItemActive) || [];
  const tabs = [...new Set([...services, ...choices.map(serviceName)])];
  const requested = params.get('service');
  const selected = choices.find(t => String(t.id) === params.get('type'));
  const defaultType = choices.find(t => serviceName(t) === 'Cleaning') || choices[0];
  const service = selected ? serviceName(selected) : requested && tabs.includes(requested)
    ? requested : defaultType ? serviceName(defaultType) : 'Cleaning';
  const type = selected || choices.find(t => serviceName(t) === service);
  const categories = useCareQuery(['categories', provider?.id, type?.id], () =>
    provider ? api.getProviderCategories(provider.id, type.id) : api.getTypeCategories(type.id),
    ready && types.isSuccess && !!type);
  const items = categories.data?.filter(api.isCatalogueItemActive) || [];
  const category = items.find(c => String(c.id) === params.get('category'));
  const accepting = [provider,type].every(i => !i || api.isAcceptingEnquiries(i));
  const queries = [providers, types, categories];
  const failed = queries.find(q => q.isError);
  const offline = queries.some(q => q.isPaused);
  const loading = queries.some(q => q.isFetching && !q.data?.length);
  const retry = async () => {
    if (failed) return failed.refetch();
    if (type) return categories.refetch();
    const refreshed = await providers.refetch();
    if (ready && refreshed.isSuccess && (provider ? refreshed.data.some(p => p.id === provider.id && api.isCatalogueItemActive(p)) : !refreshed.data.length)) {
      return types.refetch();
    }
  };

  return { provider, available, tabs, service, type, items, category, accepting, loading, offline, failed, retry };
}
