import api from '../../../api/client';

export type CatalogueItem = {
  id: string;
  code: string;
  name: string;
  imageKey?: string | null;
  iconKey?: string | null;
  imageUrl?: string | null;
  image_url?: string | null;
  description?: string | null;
  shortDescription?: string | null;
  isActive?: boolean | number | string;
  is_active?: boolean | number | string;
  active?: boolean | number | string;
  isAcceptingEnquiries?: boolean | number | string;
  is_accepting_enquiries?: boolean | number | string;
  short_description?: string | null;
  icon_key?: string | null;
  sort_order?: number;
  /** Live catalogue pricing: the headline price and every priced service option. */
  pricing?: Pricing | null;
  pricingOptions?: Pricing[] | null;
};

/** Pricing as the live API sends it, for a category or one of its service options. */
export type Pricing = {
  available?: boolean;
  optionId?: string;
  serviceCode?: string;
  serviceName?: string;
  priceRole?: string;
  pricingType?: string;
  unit?: string;
  currency?: string;
  standardPrice?: number | null;
  rpPrice?: number | null;
  displayText?: string | null;
  remarks?: string | null;
  requiresInspection?: boolean;
  treatmentCode?: string | null;
  isDefault?: boolean;
  selectionRequired?: boolean;
  optionCount?: number;
  directSavings?: number | null;
  applicableCoins?: number | null;
  employeePays?: number | null;
};

export type CategoryForm = { fields: FormField[]; pricing: Pricing | null; pricingOptions: Pricing[] };

export type FormField = {
  fieldKey: string;
  label: string;
  inputType: 'TEXT' | 'NUMBER' | 'BOOLEAN' | 'SELECT' | 'RADIO' | 'MULTI_SELECT' | 'CHECKBOX';
  isRequired: boolean;
  isActive?: boolean | number | string;
  is_active?: boolean | number | string;
  options: { code: string; label: string }[] | null;
  fieldGroup?: string | null;
  helpText?: string | null;
};

export type Answer = string | number | boolean | string[];

export type EnquiryPayload = {
  providerId?: string;
  serviceTypeId: string;
  customerName: string;
  customerMobile: string;
  cityArea: string;
  pincode: string;
  addressId?: string;
  pickupRequired: boolean;
  partnerShareConsent?: boolean;
  customerNotes?: string;
  items: {
    categoryId: string;
    itemName: string;
    quantity: number;
    answers: Record<string, Answer>;
    itemNotes?: string;
    photos?: string[];
  }[];
};

export type EnquiryResult = {
  enquiryId: string | number;
  enquiryNo: string;
  status: string;
  createdAt?: string;
  providerName?: string;
  serviceTypeName?: string;
};

export type CustomerEnquiry = {
  id: string;
  enquiryNo: string;
  status: string;
  statusLabel?: string;
  createdAt: string;
  serviceTypeName?: string;
  providerName?: string;
  itemCount?: number;
  /** The service attaches each enquiry's items to the customer list. */
  items?: { id?: string; categoryName?: string; itemName?: string; quantity?: number }[];
};

export type CustomerEnquiriesPage = {
  items: CustomerEnquiry[];
  page: number;
  limit: number;
  total?: number;
  hasMore: boolean;
};

export type CustomerEnquiryDetail = {
  id: string;
  enquiryNo: string;
  status: string;
  statusLabel?: string;
  createdAt: string;
  customerName: string;
  customerMobile: string;
  cityArea: string;
  pincode: string;
  pickupRequired: boolean;
  customerNotes?: string | null;
  addressSnapshot?: Record<string, unknown> | null;
  providerId?: string;
  providerName?: string;
  serviceTypeId?: string;
  serviceTypeName?: string;
  activity?: { id?: string; title?: string; description?: string; status?: string; createdAt?: string }[];
  history?: { id?: string; title?: string; description?: string; status?: string; createdAt?: string }[];
  items: {
    id: string;
    categoryName: string;
    itemName: string;
    quantity: number;
    notes?: string | null;
    answers: Record<string, { label: string; type: string; value: Answer; valueLabels?: string[] }>;
    photos: { url: string }[];
  }[];
};

export type UploadedPhoto = { reference: string; url: string };

// The backend's documented customer route (production: /api/crm/v1/external-services). The older
// /v1/essential/clean-and-restoration alias returns the same data, but enquiries are documented here.
export const CLEANING_RESTORATION_API_ROOT = '/v1/external-services';
const segment = (id: string) => encodeURIComponent(id);
const isFalse = (value: boolean | number | string | undefined) =>
  value === false || value === 0 || (typeof value === 'string' && ['0', 'false', 'inactive', 'closed', 'no'].includes(value.trim().toLowerCase()));

export const isCatalogueItemActive = (item: CatalogueItem) =>
  !isFalse(item.isActive ?? item.is_active ?? item.active);

export const isAcceptingEnquiries = (item: CatalogueItem) =>
  !isFalse(item.isAcceptingEnquiries ?? item.is_accepting_enquiries);
export const isFormFieldActive = (field: FormField) =>
  !isFalse(field.isActive ?? field.is_active);

function responseError(response: any, fallback: string): Error {
  const message = response?.data?.message;
  const error = new Error(typeof message === 'string' && message.trim() ? message : fallback);
  Object.assign(error, {
    response: {
      status: response?.status,
      data: response?.data,
    },
  });
  return error;
}

function requireList<T>(response: any, label: string): T[] {
  if (response.data?.success !== true) {
    throw responseError(response, `Could not load ${label}.`);
  }
  const data = response.data.data;
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === 'object') {
    for (const key of ['items', 'enquiries', 'results']) {
      if (Array.isArray(data[key])) return data[key] as T[];
    }
  }
  throw new Error(`The ${label} response was not in the expected format.`);
}

export const getProviders = async () =>
  requireList<CatalogueItem>(
    await api.get(`${CLEANING_RESTORATION_API_ROOT}/providers`),
    'service providers',
  );

export const getProviderTypes = async (providerId: string) =>
  requireList<CatalogueItem>(
    await api.get(`${CLEANING_RESTORATION_API_ROOT}/providers/${segment(providerId)}/types`),
    'provider service types',
  );

export const getProviderCategories = async (providerId: string, typeId: string) =>
  requireList<CatalogueItem>(
    await api.get(`${CLEANING_RESTORATION_API_ROOT}/providers/${segment(providerId)}/types/${segment(typeId)}/categories`),
    'provider categories',
  );

export const getTypes = async () =>
  requireList<CatalogueItem>(
    await api.get(`${CLEANING_RESTORATION_API_ROOT}/types`),
    'service types',
  );

export const getTypeCategories = async (typeId: string) =>
  requireList<CatalogueItem>(
    await api.get(`${CLEANING_RESTORATION_API_ROOT}/types/${segment(typeId)}/categories`),
    'service categories',
  );

function normalizeFormField(raw: any): FormField {
  const fieldKey = raw?.fieldKey ?? raw?.field_key;
  const rawType = String(raw?.inputType ?? raw?.input_type ?? raw?.type ?? '').toUpperCase();
  const inputType = ({
    DROPDOWN: 'SELECT',
    SINGLE_SELECT: 'SELECT',
    MULTISELECT: 'MULTI_SELECT',
    CHECKBOXES: 'CHECKBOX',
  } as Record<string, string>)[rawType] || rawType;
  const options = raw?.options;
  if (!fieldKey || !['TEXT', 'NUMBER', 'BOOLEAN', 'SELECT', 'RADIO', 'MULTI_SELECT', 'CHECKBOX'].includes(inputType)) {
    throw new Error('The category form contains an unsupported field.');
  }
  return {
    fieldKey: String(fieldKey),
    label: String(raw.label ?? raw.name ?? fieldKey),
    inputType: inputType as FormField['inputType'],
    isRequired: !isFalse(raw.isRequired ?? raw.is_required ?? raw.required ?? false),
    isActive: raw.isActive ?? raw.is_active ?? raw.active,
    options: Array.isArray(options)
      ? options.map((option: any) => ({
          code: String(option.code ?? option.value ?? option.id ?? ''),
          label: String(option.label ?? option.name ?? option.value ?? ''),
        })).filter((option: { code: string; label: string }) => option.code !== '')
      : null,
    fieldGroup: raw.fieldGroup ?? raw.field_group ?? null,
    helpText: raw.helpText ?? raw.help_text ?? null,
  };
}

export async function getCategoryForm(categoryId: string): Promise<CategoryForm> {
  const response = await api.get(`${CLEANING_RESTORATION_API_ROOT}/categories/${segment(categoryId)}/form`);
  const fields = requireList<any>(response, 'category form').map(normalizeFormField);
  const pricing = response.data?.pricing;
  const options = response.data?.pricingOptions;
  return {
    fields,
    pricing: pricing && typeof pricing === 'object' ? pricing as Pricing : null,
    pricingOptions: Array.isArray(options) ? options as Pricing[] : [],
  };
}

/** The API's own price text, or null when it gives no usable price (then the page says "Price on enquiry"). */
export function priceText(pricing?: Pricing | null): string | null {
  const text = pricing?.available === true ? pricing.displayText?.trim() : '';
  return text || null;
}

/** The headline part of the API's price text, before any " · " note. */
export const shortPrice = (pricing?: Pricing | null) => priceText(pricing)?.split(' · ')[0] || null;

/** Formats an amount the API sent, in the API's currency; null when there is no amount. */
export function money(amount: number | null | undefined, currency?: string): string | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return null;
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', maximumFractionDigits: 0 }).format(amount);
  } catch { return null; }
}

/** The API's standard price when it is above the Reward Planners price, formatted in the API's currency. */
export function standardPrice(pricing?: Pricing | null): string | null {
  const standard = pricing?.standardPrice, rp = pricing?.rpPrice;
  if (!priceText(pricing) || typeof standard !== 'number' || typeof rp !== 'number' || standard <= rp) return null;
  return money(standard, pricing?.currency);
}

/** Service options to choose from: the API's BASE options (its optionCount counts these; ADD_ON entries are not choices). */
export const serviceOptions = (options: Pricing[]) =>
  options.filter((o) => o.priceRole !== 'ADD_ON' && o.available === true && !!priceText(o));

export const optionKey = (o: Pricing) => o.optionId || o.serviceCode || o.serviceName || '';

export async function getCustomerEnquiries(page = 1, limit = 20): Promise<CustomerEnquiriesPage> {
  const response = await api.get(`${CLEANING_RESTORATION_API_ROOT}/enquiries`, {
    params: { page, limit },
  });
  const data = response.data?.data;
  const items = requireList<CustomerEnquiry>(response, 'enquiries');
  const meta = response.data?.pagination ?? response.data?.meta ??
    (data && !Array.isArray(data) ? data.pagination ?? data.meta ?? data : {});
  const currentPage = Number(meta?.page ?? page);
  const currentLimit = Number(meta?.limit ?? limit);
  const total = Number(meta?.total ?? meta?.totalItems);
  const hasMore = typeof meta?.hasMore === 'boolean'
    ? meta.hasMore
    : Number.isFinite(total)
      ? currentPage * currentLimit < total
      : items.length === currentLimit;

  return {
    items,
    page: currentPage,
    limit: currentLimit,
    ...(Number.isFinite(total) ? { total } : {}),
    hasMore,
  };
}

export async function getCustomerEnquiry(id: string): Promise<CustomerEnquiryDetail> {
  const response = await api.get(`${CLEANING_RESTORATION_API_ROOT}/enquiries/${segment(id)}`);
  const data = response.data?.data;
  if (response.data?.success !== true || !data || typeof data !== 'object') {
    throw responseError(response, 'The enquiry response was not in the expected format.');
  }
  return data as CustomerEnquiryDetail;
}

export async function uploadEnquiryPhoto(file: File): Promise<UploadedPhoto> {
  if (file.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPEG, PNG or WebP photo up to 5 MB.');
  }
  const form = new FormData();
  form.append('photo', file);
  const response = await api.post(`${CLEANING_RESTORATION_API_ROOT}/photos`, form, { timeout: 90000 });
  const photo = response.data?.data;
  if (![200, 201].includes(response.status) || response.data?.success !== true || !photo?.reference || !photo?.url) {
    throw responseError(response, 'The photo upload response was not in the expected format.');
  }
  return photo as UploadedPhoto;
}

export function getCleaningRestorationError(error: unknown): {
  status?: number;
  code?: string;
  message?: string;
  errors?: Record<string, unknown>;
} {
  const candidate = error as {
    response?: { status?: number; data?: { code?: string; message?: string; errors?: Record<string, unknown> } };
    code?: string;
    message?: string;
  };
  return {
    status: candidate?.response?.status,
    code: candidate?.response?.data?.code,
    message: candidate?.response?.data?.message || candidate?.message,
    errors: candidate?.response?.data?.errors,
  };
}

/** Server limits from the enquiry contract. */
export const ENQUIRY_LIMITS = { name: 150, city: 150, itemName: 150, notes: 4000, text: 1000, quantity: 99, photos: 5, seatCount: 99 } as const;

/**
 * Answers in the shape the server checks: only the form's own keys, TEXT trimmed strings, NUMBER numbers,
 * BOOLEAN booleans, single-select one option code, MULTI_SELECT an array of codes. Empty values are left out.
 */
export function cleanAnswers(fields: FormField[], answers: Record<string, Answer>): Record<string, Answer> {
  const out: Record<string, Answer> = {};
  for (const field of fields) {
    const value = answers[field.fieldKey];
    if (value === undefined || value === null) continue;
    const codes = new Set((field.options || []).map((option) => option.code));
    if (field.inputType === 'TEXT') {
      const text = String(value).trim();
      if (text) out[field.fieldKey] = text;
    } else if (field.inputType === 'NUMBER') {
      const number = typeof value === 'number' ? value : String(value).trim() === '' ? NaN : Number(value);
      if (Number.isFinite(number)) out[field.fieldKey] = number;
    } else if (field.inputType === 'BOOLEAN' || (field.inputType === 'CHECKBOX' && !codes.size)) {
      if (typeof value === 'boolean') out[field.fieldKey] = value;
    } else if (field.inputType === 'MULTI_SELECT' || field.inputType === 'CHECKBOX') {
      const list = [...new Set((Array.isArray(value) ? value : [value]).map(String))].filter((code) => codes.has(code));
      if (list.length) out[field.fieldKey] = list;
    } else {
      const code = Array.isArray(value) ? String(value[0] ?? '') : String(value);
      if (codes.has(code)) out[field.fieldKey] = code;
    }
  }
  return out;
}

/** The first answer the server would reject, as a message; null when all are fine. */
export function answerProblem(fields: FormField[], answers: Record<string, Answer>): string | null {
  for (const field of fields) {
    const value = answers[field.fieldKey];
    if (field.inputType === 'NUMBER' && value !== undefined && value !== '') {
      const number = Number(value);
      if (!Number.isFinite(number)) return `${field.label} must be a number.`;
      if (field.fieldKey === 'seat_count' && (!Number.isInteger(number) || number < 1 || number > ENQUIRY_LIMITS.seatCount)) {
        return `${field.label} must be a whole number from 1 to ${ENQUIRY_LIMITS.seatCount}.`;
      }
    }
    if (field.inputType === 'TEXT' && typeof value === 'string' && value.trim().length > ENQUIRY_LIMITS.text) {
      return `${field.label} can be up to ${ENQUIRY_LIMITS.text} characters.`;
    }
  }
  return null;
}

export async function submitEnquiry(payload: EnquiryPayload): Promise<EnquiryResult> {
  const response = await api.post(`${CLEANING_RESTORATION_API_ROOT}/enquiries`, payload);
  if (response.status !== 201 || response.data?.success !== true || !response.data?.data?.enquiryNo || !response.data?.data?.enquiryId || !response.data?.data?.status) {
    throw responseError(response, 'The enquiry could not be confirmed by the service.');
  }
  return response.data.data as EnquiryResult;
}
