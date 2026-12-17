export const getCategoryLayout = (category: { id: string | number; layout?: string; display_type?: string }) =>
  category.layout === 'wide' || Number(category.id) === 4 ? 'wide' : 'standard';

type CatalogService = { id: string | number; status?: string | number };

export function eligibleServices<T extends CatalogService>(services: T[]): T[] {
  const seen = new Set<string>();
  return services.filter((service) => {
    if (service?.id == null || (service.status != null && String(service.status) !== '1')) return false;
    const id = String(service.id);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export async function loadServiceCatalog<T extends CatalogService>(
  fetchPage: (page: number, limit: number) => Promise<T[]>,
  pageSize = 100,
): Promise<T[]> {
  const records: T[] = [];
  const seen = new Set<string>();
  for (let page = 1; ; page += 1) {
    const batch = await fetchPage(page, pageSize);
    if (batch.length === 0) return eligibleServices(records);
    if (batch.every((service) => service?.id == null || seen.has(String(service.id)))) {
      if (batch.length < pageSize && page > 1) return eligibleServices(records);
      throw new Error('The service catalogue did not return a new page. Please try again.');
    }
    for (const service of batch) {
      if (service?.id != null) seen.add(String(service.id));
      records.push(service);
    }
    if (batch.length < pageSize) return eligibleServices(records);
  }
}

export function filterServices<T extends { name?: string; description?: string; category_name?: string }>(items: T[], search: string, includeCategory = true): T[] {
  const query = search.trim().toLowerCase();
  return items.filter(item => [item.name, item.description, ...(includeCategory ? [item.category_name] : [])].some(value => (value || '').toLowerCase().includes(query)));
}

export function filterServiceCategories<T extends { id: string | number; name?: string; description?: string }>(categories: T[], services: { name?: string; description?: string; category_id?: string | number; category_name?: string }[], search: string): T[] {
  const matchingServices = filterServices(services, search);
  const matchingCategories = new Set(filterServices(categories, search));
  return categories.filter(category => matchingCategories.has(category) || matchingServices.some(service =>
    (service.category_id != null && String(service.category_id) === String(category.id)) ||
    (Boolean(category.name) && service.category_name?.trim().toLowerCase() === category.name?.trim().toLowerCase())
  ));
}
