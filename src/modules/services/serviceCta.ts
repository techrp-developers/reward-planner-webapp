// The backend decides whether a service is booked (cart / Buy Now) or enquired about: its
// customer_pricing.cta is "book" or "enquire", and cart and checkout refuse enquiry-only services.
type CustomerPricing = { cta?: unknown; enquiry_only?: unknown; purchasable?: unknown; unavailable_reason?: unknown };
export type ServicePricingSource = {
  customer_pricing?: CustomerPricing | null;
  enquiry_only?: unknown;
  purchasable?: unknown;
  price?: unknown;
} | null | undefined;

const asFlag = (value: unknown): boolean | undefined => {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === '1') return true;
  if (value === 0 || value === '0') return false;
  return undefined;
};

/** True when the service is taken through the enquiry form ("Get Started") instead of cart or checkout. */
export function isEnquiryService(service: ServicePricingSource): boolean {
  if (!service) return false;
  const pricing = service.customer_pricing || {};

  if (typeof pricing.cta === 'string' && pricing.cta.trim()) return pricing.cta.trim().toLowerCase() === 'enquire';

  const enquiryOnly = asFlag(pricing.enquiry_only) ?? asFlag(service.enquiry_only);
  if (enquiryOnly !== undefined) return enquiryOnly;

  const purchasable = asFlag(pricing.purchasable) ?? asFlag(service.purchasable);
  if (purchasable === false) return true;
  if (purchasable === true) return false;

  // No flag in the response: a missing, empty or zero price is never sold at ₹0.
  const raw = service.price;
  if (raw == null || String(raw).trim() === '') return true;
  const price = Number(raw);
  return !Number.isFinite(price) || price <= 0;
}

/** The text shown in place of a price for an enquiry service. */
export function enquiryPriceLabel(service: ServicePricingSource): string {
  const reason = service?.customer_pricing?.unavailable_reason;
  return typeof reason === 'string' && reason.trim() ? reason.trim() : 'Price on enquiry';
}
