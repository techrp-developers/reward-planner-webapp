import api, { type AuthenticatedRequestConfig } from './client';
import { ENDPOINTS } from './endpoints';
import { invoiceFilename } from './invoiceFilename';

type Id = string | number;
type DocumentSubmissionFields = {
  documents_submitted?: boolean | number | string;
  documents_submitted_at?: string;
  status?: string;
};

export type OrderItem = DocumentSubmissionFields & {
  id?: Id;
  order_id?: Id;
  child_id?: Id;
  service_order_id?: Id;
  service_id?: Id;
  serviceId?: Id;
  variant_id?: Id;
  service_name?: string;
  variant_name?: string;
  service_image?: string;
  image_url?: string | null;
  reward_coins_earned?: string | number | null;
  reward_coins_used?: string | number | null;
  price?: string | number;
  total_amount?: string | number;
  updated_at?: string;
  payment_status?: string;
  order_ref?: string;
  title?: string;
  documents?: DocumentRequirement[];
  timeline?: ServiceOrderTimelineEvent[];
};

export type ServiceOrderTimelineEvent = { status: string; completed: boolean };

export type ServiceOrder = {
  parent_order_id?: Id;
  order_id?: Id;
  order_number?: string;
  payment_status?: string;
  status?: string;
  total_amount?: string | number;
  amount_paid?: string | number;
  paid_amount?: string | number;
  redeem_coins?: string | number;
  rewards?: { earned?: string | number | null };
  created_at?: string;
  payment_method?: string;
  item_total?: string | number;
  subtotal?: string | number;
  delivery_fee?: string | number;
  reward_discount?: string | number;
  summary?: {
    item_total?: string | number;
    subtotal?: string | number;
    delivery_fee?: string | number;
    reward_discount?: string | number;
  };
  address?: string | {
    name?: string; contact_name?: string; phone?: string; contact_phone?: string;
    address1?: string; address2?: string; address_line_1?: string; address_line_2?: string;
    landmark?: string; locality?: string; city?: string; state?: string; zipcode?: string; postal_code?: string;
  };
  items?: OrderItem[];
  orders?: OrderItem[];
  services?: OrderItem[];
  service_orders?: OrderItem[];
} & OrderItem;

export type DocumentRequirement = {
  id?: Id;
  document_id?: Id;
  service_document_id?: Id;
  document_name?: string;
  document_key?: string;
  is_mandatory?: boolean | number;
  is_expirable?: boolean;
  uploaded?: boolean;
  uploaded_document_id?: Id | null;
  file_url?: string | null;
  status?: string;
};

export type UploadedServiceDocument = {
  id?: Id;
  document_id: Id;
  service_document_id?: Id;
  document_name?: string;
  file_name?: string;
  file_url?: string | null;
  status?: string;
  remarks?: string;
  uploaded?: boolean;
};

const routes = ENDPOINTS.services.serviceOrders;

function payload<T>(response: { success?: boolean; data?: T } & Partial<T>): T {
  const envelope = response as { success?: boolean; message?: string };
  if (!response || response.success === false) throw new Error(envelope?.message || 'The service request was rejected.');
  const result = response.data as { success?: boolean; message?: string } | undefined;
  if (result?.success === false) throw new Error(result.message || 'The service request was rejected.');
  return (response.data ?? response) as T;
}

const documentFlag = (value: unknown) => value === true || value === 1 || value === '1';

export function hasServiceDocumentsSubmission(record?: DocumentSubmissionFields) {
  const timestamp = record?.documents_submitted_at;
  return documentFlag(record?.documents_submitted) ||
    (typeof timestamp === 'string' && /^\d{4}-\d{2}-\d{2}/.test(timestamp) && Number.isFinite(Date.parse(timestamp))) ||
    String(record?.status ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_') === 'documents_submitted';
}

type PaidAmountFields = { amount_paid?: string | number; paid_amount?: string | number };

export function getExplicitServicePaidAmount(...records: (PaidAmountFields | undefined)[]) {
  for (const record of records) {
    for (const value of [record?.amount_paid, record?.paid_amount]) {
      const numeric = typeof value === 'number' ? value :
        typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
      if (Number.isFinite(numeric) && numeric >= 0) return numeric;
    }
  }
  return undefined;
}

const requirement = (doc: DocumentRequirement): DocumentRequirement => ({
  ...doc,
  id: doc.id ?? doc.service_document_id ?? doc.document_id,
  document_id: doc.document_id ?? doc.service_document_id ?? doc.id,
  is_mandatory: doc.is_mandatory == null ? undefined : documentFlag(doc.is_mandatory),
});

export async function getServiceOrders(config: AuthenticatedRequestConfig) {
  const { data } = await api.get(routes.myOrders, config);
  const result = payload<ServiceOrder[] | { orders?: ServiceOrder[] }>(data);
  const orders = Array.isArray(result) ? result : result?.orders;
  if (!Array.isArray(orders)) throw new Error('Service order history format is unavailable.');
  return orders.filter((order) => order && typeof order === 'object');
}

export async function getServiceOrder(parentId: string, config: AuthenticatedRequestConfig) {
  const { data } = await api.get(routes.orderDetails(encodeURIComponent(parentId)), config);
  const result = payload<ServiceOrder & { order?: ServiceOrder }>(data);
  const order = result?.order ?? result;
  if (!order || typeof order !== 'object' || Array.isArray(order) ||
    (order.parent_order_id != null && String(order.parent_order_id) !== parentId) ||
    !['parent_order_id', 'order_id', 'order_number', 'items', 'orders', 'service_id'].some((field) => field in order)) {
    throw new Error('Service order details format is unavailable.');
  }
  return {
    ...order,
    documents_submitted: [order, result, data].some(hasServiceDocumentsSubmission) || order.documents_submitted,
    amount_paid: getExplicitServicePaidAmount(order, result, data),
  };
}

export class InvoiceNotPdfError extends Error {}

export type InvoiceProgress = { loaded: number; total?: number };

/**
 * Downloads the backend-generated invoice PDF for a parent order through the shared authenticated
 * client (same session and Authorization header as the order details). Neither the token nor the
 * file content is logged.
 */
export async function getServiceOrderInvoice(
  parentId: string,
  config: AuthenticatedRequestConfig,
  options: { reference?: string | number; onProgress?: (progress: InvoiceProgress) => void } = {},
): Promise<{ pdf: Blob; filename: string }> {
  const { data, headers } = await api.get<Blob>(routes.invoiceDetails(encodeURIComponent(parentId)), {
    ...config,
    responseType: 'blob',
    // Invoices are about 1 MB; allow slow connections more than the client's default 30 s.
    timeout: 120_000,
    onDownloadProgress: options.onProgress
      ? ({ loaded, total }) => options.onProgress({ loaded, total: total && total > 0 ? total : undefined })
      : undefined,
  });
  const mediaType = String(headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (!(data instanceof Blob) || data.size < 5 || !['application/pdf', 'application/octet-stream'].includes(mediaType) ||
    await data.slice(0, 5).text() !== '%PDF-') {
    throw new InvoiceNotPdfError('The invoice response was not a PDF.');
  }
  const pdf = data.type === 'application/pdf' ? data : new Blob([data], { type: 'application/pdf' });
  return { pdf, filename: invoiceFilename(headers['content-disposition'], options.reference ?? parentId) };
}

export async function getServiceDocumentRequirements(
  orderId: number,
  serviceId: Id | undefined,
  config: AuthenticatedRequestConfig,
  initialDocuments?: DocumentRequirement[]
) {
  if (Array.isArray(initialDocuments) && initialDocuments.length > 0) {
    let documents = initialDocuments.map(requirement);
    if (serviceId && documents.some((doc) => !doc.document_name || doc.is_mandatory == null)) {
      try {
        const { data } = await api.get(ENDPOINTS.services.documents(encodeURIComponent(serviceId)), config);
        const catalogue = payload<DocumentRequirement[]>(data);
        if (Array.isArray(catalogue)) {
          const metadata = new Map(catalogue.map(requirement).map((doc) => [String(doc.document_id), doc]));
          documents = documents.map((doc) => {
            const entry = metadata.get(String(doc.document_id));
            return {
              ...doc,
              document_name: doc.document_name || entry?.document_name,
              is_mandatory: doc.is_mandatory ?? entry?.is_mandatory,
            };
          });
        }
      } catch (error) {
        if (error?.code === 'ERR_CANCELED' || [401, 403].includes(error?.response?.status)) throw error;
      }
    }
    return { documents, forOrder: true };
  }

  try {
    const { data } = await api.get(routes.requiredDocuments(orderId), config);
    const result = payload<DocumentRequirement[] | { required_documents?: DocumentRequirement[] }>(data);
    const documents = Array.isArray(result) ? result : result?.required_documents;
    if (!Array.isArray(documents)) throw new Error('Order document requirements format is unavailable.');
    return {
      documents: documents.map(requirement),
      forOrder: true,
    };
  } catch (error) {
    if (error?.response?.status !== 404) throw error;
    if (serviceId) {
      const { data } = await api.get(ENDPOINTS.services.documents(encodeURIComponent(serviceId)), config);
      const documents = payload<DocumentRequirement[]>(data);
      if (Array.isArray(documents)) return { documents: documents.map(requirement), forOrder: false };
    }
    throw error;
  }
}

export async function getUploadedServiceDocuments(orderId: number, config: AuthenticatedRequestConfig) {
  const { data } = await api.get(routes.orderDocuments(orderId), config);
  type DocRow = UploadedServiceDocument & { uploaded_document_id?: Id };
  const result = payload<DocRow[] | (DocumentSubmissionFields & { data?: DocRow[]; uploaded_documents?: DocRow[] })>(data);
  const submitted = hasServiceDocumentsSubmission(data) || (!Array.isArray(result) && hasServiceDocumentsSubmission(result));
  const uploads = Array.isArray(result) ? data?.uploaded_documents : result?.uploaded_documents ?? data?.uploaded_documents;
  const explicitUploads = Array.isArray(uploads);
  const rawList = explicitUploads ? uploads : Array.isArray(result) ? result : result?.data;
  if (!Array.isArray(rawList)) {
    if (submitted) return { documents: undefined, submitted };
    throw new Error('Uploaded documents format is unavailable.');
  }

  const documents: UploadedServiceDocument[] = [];
  for (const doc of rawList) {
    if (!doc || typeof doc !== 'object') continue;
    const docId = doc.document_id ?? doc.service_document_id ?? doc.id;
    if (docId == null) continue;

    const hasUpload = Boolean(
      explicitUploads && doc.uploaded !== false ||
      documentFlag(doc.uploaded) ||
      doc.uploaded_document_id != null ||
      doc.file_name ||
      doc.file_url
    );

    if (hasUpload) {
      documents.push({
        id: doc.id ?? doc.uploaded_document_id,
        document_id: docId,
        document_name: doc.document_name,
        file_name: doc.file_name,
        file_url: doc.file_url,
        status: doc.status,
        remarks: doc.remarks,
        uploaded: true,
      });
    }
  }

  return { documents, submitted };
}

export async function uploadServiceOrderDocument(
  orderId: number | string,
  documentId: Id,
  file: File,
  config: AuthenticatedRequestConfig,
) {
  if (file.size === 0) throw new Error('Select a file that is not empty.');
  const body = new FormData();
  body.append('document_id', String(documentId));
  body.append('file', file);
  const { data } = await api.post(routes.uploadDocument(orderId), body, config);
  return serviceWriteMessage(data);
}

function serviceWriteMessage(response: { success?: boolean; message?: string; data?: { message?: string } }) {
  const result = payload<{ message?: string }>(response);
  return response.message ?? result.message;
}

export async function submitServiceOrderDocuments(
  orderId: number | string,
  config: AuthenticatedRequestConfig,
  parentId?: string
) {
  try {
    const { data } = await api.post(routes.submitDocuments(orderId), undefined, config);
    return serviceWriteMessage(data);
  } catch (err: any) {
    if (err?.response?.status === 404 && parentId && String(parentId) !== String(orderId)) {
      const { data } = await api.post(routes.submitDocuments(parentId), undefined, config);
      return serviceWriteMessage(data);
    }
    throw err;
  }
}

export async function getServiceOrderActionOptions(kind: 'support' | 'cancel', config: AuthenticatedRequestConfig) {
  type Reason = { issue_id?: number; issue_text?: string; reason_id?: number; reason_text?: string };
  const { data } = await api.get(kind === 'support' ? routes.issueTypes : routes.cancellationReasons, config);
  const result = payload<{ reasons?: Reason[] }>(data);
  if (!Array.isArray(result.reasons)) throw new Error('Request options are unavailable.');
  return result.reasons.flatMap((option) => {
    const id = kind === 'support' ? option.issue_id : option.reason_id;
    const label = kind === 'support' ? option.issue_text : option.reason_text;
    return typeof id === 'number' && typeof label === 'string' ? [{ id, label }] : [];
  });
}

type OrderRequest = {
  status?: string;
  created_at?: string;
  issue_text?: string;
  reason_text?: string;
};

export async function getServiceOrderActionHistory(kind: 'support' | 'cancel', orderId: number, config: AuthenticatedRequestConfig) {
  const { data } = await api.get(kind === 'support' ? routes.supportRequests(orderId) : routes.cancellationDetails(orderId), config);
  const result = payload<OrderRequest[] | OrderRequest | { requests?: OrderRequest[] }>(data);
  if (data?.data === null) return [];
  if (Array.isArray(result)) return result;
  if (result && typeof result === 'object') {
    if ('requests' in result && Array.isArray(result.requests)) return result.requests;
    if ('status' in result && typeof result.status === 'string') return [result];
  }
  throw new Error('Request history format is unavailable.');
}

export async function requestServiceOrderAction(
  kind: 'support' | 'cancel', orderId: number, optionId: number, text: string, config: AuthenticatedRequestConfig,
) {
  if (kind === 'cancel') {
    const { data } = await api.post(routes.cancelOrderRequest, {
      service_order_id: orderId, reason_id: optionId, ...(text && { comment: text }),
    }, config);
    return serviceWriteMessage(data);
  }
  const body = new FormData();
  body.append('service_order_id', String(orderId));
  body.append('issue_id', String(optionId));
  if (text) body.append('description', text);
  const { data } = await api.post(routes.orderHelp, body, config);
  return serviceWriteMessage(data);
}

// ── Service support tickets (/v1/support, support_module "services") ──────────────────────────
// Contract from the backend's supportController: categories are { category_id, name }; a ticket
// may reference one service order by its parent_order_id; my-tickets returns every module, so
// callers keep only support_module "services". No fallback data: failures are reported as errors.
const supportRoutes = ENDPOINTS.support;

export type SupportCategory = { id: number; name: string };
export type ServiceSupportTicket = {
  ticket_id: number;
  subject?: string;
  description?: string;
  category_name?: string;
  support_module?: string;
  reference_label?: string | null;
  reference_id?: string | null;
  attachment_url?: string | null;
  status?: string;
  created_at?: string;
};

export async function getSupportCategories(config: AuthenticatedRequestConfig): Promise<SupportCategory[]> {
  const { data } = await api.get(supportRoutes.categories, config);
  const result = payload<{ category_id?: number; name?: string }[]>(data);
  if (!Array.isArray(result)) throw new Error('Support categories are unavailable.');
  return result.flatMap(({ category_id, name }) =>
    typeof category_id === 'number' && typeof name === 'string' && name.trim() ? [{ id: category_id, name: name.trim() }] : []);
}

export async function getServiceSupportTickets(config: AuthenticatedRequestConfig): Promise<ServiceSupportTicket[]> {
  const { data } = await api.get(supportRoutes.myTickets, config);
  const result = payload<ServiceSupportTicket[]>(data);
  if (!Array.isArray(result)) throw new Error('Support tickets are unavailable.');
  return result.filter((ticket) => typeof ticket?.ticket_id === 'number' && ticket.support_module === 'services');
}

/** created: false means an active ticket already exists (existingTicketId); nothing new was stored. */
export type ServiceTicketResult = { created: boolean; ticketId?: number; existingTicketId?: number; message?: string };

export async function createServiceSupportTicket(
  input: { categoryId: number; description: string; order?: { parentId: string; label?: string }; attachment?: File },
  config: AuthenticatedRequestConfig,
): Promise<ServiceTicketResult> {
  const body = new FormData();
  body.append('category_id', String(input.categoryId));
  body.append('description', input.description);
  body.append('support_module', 'services');
  if (input.order) {
    body.append('reference_type', 'order');
    body.append('reference_id', input.order.parentId);
    if (input.order.label) body.append('reference_label', input.order.label);
  }
  if (input.attachment) body.append('attachment', input.attachment);
  const { data } = await api.post(supportRoutes.createTicket, body, config);
  // An open or in-progress ticket for the same category and order is answered with success: false.
  if (data?.success === false && typeof data.existing_ticket_id === 'number') {
    return { created: false, existingTicketId: data.existing_ticket_id, message: data.message || 'You already have an active request for this issue.' };
  }
  if (!data || data.success !== true) throw new Error(data?.message || 'The support ticket was not created.');
  return { created: true, ticketId: typeof data.ticket_id === 'number' ? data.ticket_id : undefined, message: data.message };
}
