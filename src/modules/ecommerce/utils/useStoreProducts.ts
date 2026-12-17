import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import api, { getApiSession } from '../../../api/client';
import { ENDPOINTS } from '../../../api/endpoints';
import { normalizeProduct } from './normalizeProduct';

const PAGE_SIZE = 50;

async function fetchPage(path: string, page: number, signal: AbortSignal, q?: string) {
  const { data } = await api.get<{
    success?: boolean;
    products?: Record<string, unknown>[];
    data?: Record<string, unknown>[];
    items?: Record<string, unknown>[];
    totalPages?: number;
  } | Record<string, unknown>[]>(path, { params: { limit: PAGE_SIZE, page, q }, signal });
  if (Array.isArray(data)) return { products: data, totalPages: 1 };
  const products = [data?.products, data?.data, data?.items].find(Array.isArray);
  if (data?.success === false || !products) {
    throw new Error('Invalid product listing response');
  }
  return { products, totalPages: data.totalPages || 1 };
}

function fetchRemainingPages(path: string, totalPages: number, signal: AbortSignal, q?: string) {
  return Promise.all(
    Array.from({ length: Math.max(0, totalPages - 1) }, (_, index) => fetchPage(path, index + 2, signal, q))
  );
}

export function useStoreProducts(path: string, query: string, enabled: boolean) {
  const session = getApiSession();
  const first = useQuery({
    queryKey: ['store-listing', session, path, 1],
    enabled,
    queryFn: async ({ signal }) => {
      const page = await fetchPage(path, 1, signal);
      return { products: page.products.map(normalizeProduct).filter(Boolean), totalPages: page.totalPages };
    },
  });
  const totalPages = first.data?.totalPages ?? 1;
  const rest = useQuery({
    queryKey: ['store-listing', session, path, 'remaining', totalPages],
    enabled: enabled && totalPages > 1,
    queryFn: async ({ signal }) => {
      const pages = await fetchRemainingPages(path, totalPages, signal);
      return pages.flatMap((page) => page.products.map(normalizeProduct).filter(Boolean));
    },
  });
  const search = useQuery({
    queryKey: ['store-listing', session, 'search', query],
    enabled: enabled && Boolean(query),
    queryFn: async ({ signal }) => {
      const path = ENDPOINTS.products.searchProducts;
      const firstPage = await fetchPage(path, 1, signal, query);
      const following = await fetchRemainingPages(path, firstPage.totalPages, signal, query);
      return [...new Set([firstPage, ...following].flatMap(({ products }) => products.map(({ id }) => String(id))))];
    },
  });

  const products = useMemo(() => {
    const matches = new Set(search.data);
    const term = query.toLowerCase();
    const seen = new Set<string>();
    // Search results supply IDs. Scoped listing records carry the card fields and category labels.
    return [...(first.data?.products ?? []), ...(rest.data ?? [])].filter((product) => {
      const key = `${product.id}-${product.variant_id || 0}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return !term || matches.has(String(product.id)) ||
        [product.title, product.brand, product.category, product.subcategory, product.sub_subcategory]
          .some((field) => String(field ?? '').toLowerCase().includes(term));
    });
  }, [first.data, rest.data, search.data, query]);

  const loadingMore = enabled && totalPages > 1 && rest.isPending;
  const error = first.isError || (totalPages > 1 && rest.isError) || (Boolean(query) && search.isError);

  return {
    products,
    loading: first.isPending || (Boolean(query) && (search.isPending || loadingMore)),
    loadingMore,
    error,
    retry: () => {
      if (first.isError) void first.refetch();
      if (totalPages > 1 && rest.isError) void rest.refetch();
      if (query && search.isError) void search.refetch();
    },
  };
}
