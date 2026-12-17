import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Dialog from '@mui/material/Dialog';
import {
  ArrowDown, ArrowLeft, ArrowRight, Camera, CheckCircle2, ChevronRight, ClipboardList, CreditCard, Download, ExternalLink,
  FileText, Files, IdCard, MapPin, Phone, RefreshCw, UserRound,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { applyImagePlaceholder, getApiSession, getImageUrl, type AuthenticatedRequestConfig } from '../../api/client';
import { checkServicePaymentStatus } from '../../api/serviceCartCheckoutApi';
import ServiceOrderActions from './components/ServiceOrderActions';
import ServiceOrderHistory from './ServiceOrderHistory';
import ContinueServicePayment from './components/ContinueServicePayment';
import ServiceOrderProgress, { orderStatusKey as backendState, timelineCompletion } from './components/ServiceOrderProgress';
import { orderPaymentState, serviceOrderItems } from './serviceOrderPayment';
import { formatFullAddress } from '../../constants/addressConstants';
import {
  getServiceOrder, getServiceOrderInvoice, getServiceDocumentRequirements, getUploadedServiceDocuments,
  uploadServiceOrderDocument, submitServiceOrderDocuments, hasServiceDocumentsSubmission,
  InvoiceNotPdfError, type DocumentRequirement, type InvoiceProgress, type OrderItem, type UploadedServiceDocument,
} from '../../api/serviceOrdersApi';

const card = 'space-y-4 rounded-[22px] border border-[#e2efe8] bg-white/95 p-5 shadow-[0_6px_20px_-12px_#0f3d2e33,0_1px_2px_#0f3d2e0a]';
const action = 'inline-flex min-h-11 items-center rounded-xl bg-[#ecfdf5] px-4 py-2 text-sm font-bold text-[#065f46] ring-1 ring-inset ring-[#c8ebd8] hover:bg-[#d1fae5] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]';
const detailCard = 'min-w-0 rounded-[22px] border border-[#e2efe8] bg-white/95 shadow-[0_6px_20px_-12px_#0f3d2e33,0_1px_2px_#0f3d2e0a]';
const detailButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold motion-safe:transition-[background-color,box-shadow,border-color,color,filter] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none';
const softButton = `${detailButton} bg-[linear-gradient(135deg,#effaf4,#dff5ea)] text-[#065f46] ring-1 ring-inset ring-[#c8ebd8] hover:bg-[linear-gradient(135deg,#dff5ea,#cfeedf)] hover:ring-[#a7e3c9]`;
const primaryButton = `${detailButton} bg-[linear-gradient(135deg,#065f46_0%,#047857_100%)] text-white shadow-[0_8px_18px_-8px_#065f46b3,inset_0_1px_0_#ffffff33] hover:shadow-[0_10px_22px_-8px_#065f46cc,inset_0_1px_0_#ffffff40] hover:brightness-110`;
// Decorative/visual helpers (no behaviour).
const sectionIcon = 'grid size-10 shrink-0 place-items-center rounded-xl bg-[linear-gradient(145deg,#e8f8f0,#d1f0e0)] text-[#065f46] ring-1 ring-[#c9ebd9] shadow-[0_6px_14px_-8px_#065f4659]';
const tile = 'rounded-2xl border border-[#dceee5] bg-[#f6fbf8] p-3 sm:p-3.5';
const totalTile = 'rounded-2xl bg-[linear-gradient(135deg,#e6f7ee,#d4f3e4)] p-3 ring-1 ring-[#b2e6cc] sm:p-3.5 [&_dd]:text-lg [&_dd]:font-extrabold [&_dd]:tracking-tight [&_dd]:text-[#065f46] [&_dt]:text-[#065f46]';
const statusDot = <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current opacity-75" />;
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const amount = (value: string | number | undefined) =>
  value != null && String(value).trim() && Number.isFinite(Number(value)) ? money.format(Number(value)) : 'Unavailable';
const statusLabel = (value?: string) => value ? String(value).replaceAll('_', ' ') : 'Unavailable';
const configFor = (session: number, signal?: AbortSignal): AuthenticatedRequestConfig => ({
  authSession: session, requiresSession: true, signal,
});
const inaccessible = (error: unknown) =>
  [401, 403, 404].includes((error as { response?: { status?: number } })?.response?.status);
const orderLink = (parentId: string | number) => `/services/orders/${encodeURIComponent(parentId)}`;
const paidWithPendingServiceRecord = (paid: boolean, status?: string) =>
  paid && ['pending_payment', 'payment_pending'].includes(backendState(status));
const childOrderId = (item: OrderItem) => {
  const id = Number(item.service_order_id ?? item.id ?? item.order_id ?? item.child_id);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
};
const formattedDate = (value?: string) => {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : undefined;
};

type DocumentProgress = { state: 'loading' | 'unavailable' | 'ready'; total: number; uploaded: number; submitted: boolean };

function ServiceThumbnail({ item, overview = false }: { item?: OrderItem; overview?: boolean }) {
  return <span className={`grid shrink-0 place-items-center overflow-hidden ${overview
    ? 'size-14 rounded-2xl bg-white/95 p-1 text-[#065f46] shadow-[0_10px_24px_-10px_#01241acc] ring-1 ring-white/50 sm:size-16'
    : 'size-12 rounded-xl bg-[linear-gradient(145deg,#f6fdf9,#dcf5e9)] p-0.5 text-[#065f46] shadow-[inset_0_1px_0_#ffffff,0_6px_14px_-8px_#065f4659] ring-1 ring-[#cdeedd] sm:size-14'}`}>
    {item?.service_image ? <img src={getImageUrl(item.service_image)} alt="" loading="lazy"
      className="size-full rounded-[inherit] object-contain" onError={applyImagePlaceholder} /> : <ClipboardList size={overview ? 28 : 22} aria-hidden="true" />}
  </span>;
}

function storedFileUrl(value?: string | null) {
  try {
    const url = new URL(value ?? '');
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function FilePreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string>();
  const previewable = /^image\/(png|jpeg|webp|gif)$|^application\/pdf$/.test(file.type);
  useEffect(() => {
    if (!previewable) return;
    const previewUrl = URL.createObjectURL(file);
    setUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [file, previewable]);
  return <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg bg-white px-2.5 py-1.5 text-xs text-[#52645b] ring-1 ring-[#d9ede3]">
    <FileText size={14} className="shrink-0 text-[#6b8f7e]" aria-hidden="true" />
    <span className="break-all font-medium">{file.name}</span>
    {previewable && url && <a href={url} target="_blank" rel="noreferrer" className="rounded font-bold text-[#065f46] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]">Preview selected file</a>}
  </div>;
}

function DetailsRow({ label, value, className }: { label: string; value: string | number; className?: string }) {
  return <div className={className}><dt className="text-xs font-semibold text-[#55685e]">{label}</dt><dd className="mt-1 min-w-0 font-semibold break-words text-[#10241b]">{value}</dd></div>;
}

const invoiceErrorMessage = (error: unknown) => {
  if (error instanceof InvoiceNotPdfError) return "The invoice file couldn't be read. Please try again.";
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 401 || status === 403) return 'Your session has ended. Sign in again to download the invoice.';
  if (status === 404) return "The invoice isn't available for this order yet. Please try again later.";
  const code = (error as { code?: string })?.code;
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') return 'The invoice download took too long. Check your connection and try again.';
  if (code === 'ERR_NETWORK') return "Couldn't reach the server. Check your connection and try again.";
  return "Couldn't download the invoice. Please try again.";
};

const downloadSize = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

function DownloadServiceInvoice({ parentId, reference, session }: { parentId: string; reference?: string; session: number }) {
  const activeDownload = useRef<AbortController | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<InvoiceProgress | null>(null);
  const [error, setError] = useState('');
  const [savedAs, setSavedAs] = useState('');
  useEffect(() => () => activeDownload.current?.abort(), []);

  async function downloadInvoice() {
    if (activeDownload.current || getApiSession() !== session) return;
    const request = new AbortController();
    activeDownload.current = request;
    setDownloading(true);
    setProgress(null);
    setError('');
    setSavedAs('');
    try {
      const { pdf, filename } = await getServiceOrderInvoice(parentId, configFor(session, request.signal), {
        reference: reference || parentId,
        onProgress: (next) => { if (!request.signal.aborted) setProgress(next); },
      });
      if (request.signal.aborted || getApiSession() !== session) return;
      const url = URL.createObjectURL(pdf);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.rel = 'noopener';
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
      setSavedAs(filename);
    } catch (reason) {
      if (!request.signal.aborted && getApiSession() === session) setError(invoiceErrorMessage(reason));
    } finally {
      activeDownload.current = null;
      if (!request.signal.aborted && getApiSession() === session) {
        setDownloading(false);
        setProgress(null);
      }
    }
  }

  const percent = progress?.total ? Math.min(100, Math.round((progress.loaded / progress.total) * 100)) : undefined;
  const progressText = !downloading ? '' : percent !== undefined ? `${percent}%` : progress?.loaded ? downloadSize(progress.loaded) : '';

  return <div className="space-y-2.5 rounded-2xl border border-[#d5eee1] bg-[linear-gradient(135deg,#fbfefc,#e9f8f0)] p-3.5">
    <p className="text-xs font-semibold text-[#55685e]">Save a copy of your order</p>
    <button type="button" className={`${primaryButton} w-full`} onClick={() => void downloadInvoice()} disabled={downloading} aria-busy={downloading || undefined}>
      <Download size={16} aria-hidden="true" />
      {downloading ? `Downloading…${progressText ? ` ${progressText}` : ''}` : 'Download Invoice'}
    </button>
    {downloading && <div role="progressbar" aria-label="Invoice download progress" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={percent} className="h-1.5 w-full overflow-hidden rounded-full bg-[#d1fae5]">
      <div className={`h-full rounded-full bg-[linear-gradient(90deg,#065f46,#10b981)] motion-safe:transition-[width] motion-safe:duration-200 ${percent === undefined ? 'w-1/3 motion-safe:animate-pulse' : ''}`}
        style={percent === undefined ? undefined : { width: `${percent}%` }} />
    </div>}
    {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
    {savedAs && <p role="status" className="text-xs font-semibold break-words text-emerald-800">Invoice downloaded as {savedAs}</p>}
  </div>;
}

function DocumentIcon({ name }: { name: string }) {
  const Icon = /photo/i.test(name) ? Camera : /address/i.test(name) ? MapPin : /aadhaar|identity|passport|licen[cs]e/i.test(name) ? IdCard : FileText;
  return <span className={sectionIcon}>
    <Icon size={19} aria-hidden="true" />
  </span>;
}

function ServiceOrderDocuments({ orderId, serviceId, session, allowUpload, refreshOrder, parentId, initialDocuments, submitted, closed, onSubmitted, reportProgress }: {
  orderId: number; serviceId?: string | number; session: number; allowUpload: boolean; refreshOrder: () => Promise<unknown>;
  parentId?: string; initialDocuments?: DocumentRequirement[]; submitted: boolean; closed: boolean; onSubmitted: (orderId: number) => void;
  reportProgress?: (orderId: number, progress: DocumentProgress) => void;
}) {
  const [files, setFiles] = useState<Record<string, File>>({});
  const [actionInProgress, setActionInProgress] = useState<string>();
  const [acceptedSubmission, setAcceptedSubmission] = useState(false);
  const writing = useRef(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const required = useQuery({
    queryKey: ['service-order-required', session, orderId, serviceId],
    queryFn: ({ signal }) => getServiceDocumentRequirements(orderId, serviceId, configFor(session, signal), initialDocuments),
    gcTime: 0, retry: false,
  });
  const uploaded = useQuery({
    queryKey: ['service-order-uploads', session, orderId],
    queryFn: ({ signal }) => getUploadedServiceDocuments(orderId, configFor(session, signal)),
    gcTime: 0, retry: false,
  });
  const list = required.data?.documents ?? [];
  const documents = uploaded.data?.documents ?? [];
  const uploadsAvailable = uploaded.isSuccess && Array.isArray(uploaded.data.documents);
  const uploadById = new Map<string, UploadedServiceDocument>();
  for (const document of list) {
    if (document.uploaded === true && document.document_id != null) {
      uploadById.set(String(document.document_id), { ...document, document_id: document.document_id });
    }
  }
  for (const document of documents) {
    uploadById.set(String(document.document_id), document);
  }
  const mandatoryKnown = list.every((document) => document.is_mandatory != null);
  const mandatory = list.filter((document) => document.is_mandatory);
  const mandatoryUploads = mandatory.filter((document) => uploadById.has(String(document.document_id ?? document.id)));
  const serverSubmitted = submitted || uploaded.data?.submitted || (mandatory.length > 0 && mandatory.every((document) =>
    backendState(uploadById.get(String(document.document_id ?? document.id))?.status) === 'submitted'));
  const hasRejectedDocument = documents.some((document) => backendState(document.status) === 'rejected');
  const readOnly = serverSubmitted || acceptedSubmission;
  const documentState = required.isError || uploaded.isError || (uploaded.isSuccess && !uploadsAvailable) ? 'unavailable' :
    required.isSuccess && uploadsAvailable ? 'ready' : 'loading';
  const total = new Set(list.map((document) => String(document.document_id ?? document.id ?? document.document_name))).size;
  const countUploaded = new Set(list.filter((document) => uploadById.has(String(document.document_id ?? document.id)))
    .map((document) => String(document.document_id ?? document.id))).size;
  useEffect(() => {
    if (typeof reportProgress === 'function') {
      reportProgress(orderId, { state: documentState, total, uploaded: countUploaded, submitted: readOnly });
    }
  }, [orderId, documentState, total, countUploaded, readOnly, reportProgress]);
  const busy = Boolean(actionInProgress);
  const canSubmit = allowUpload && !closed && required.isSuccess && uploadsAvailable && mandatoryKnown && !readOnly && !hasRejectedDocument && !busy &&
    documents.length > 0 && mandatoryUploads.length === mandatory.length;

  async function save(write: () => Promise<string | undefined>, key?: string) {
    if (writing.current || session !== getApiSession()) return;
    writing.current = true;
    setActionInProgress(key ?? 'submit');
    setNotice(null);
    try {
      const message = await write();
      if (session !== getApiSession()) return;
      if (!key) {
        setAcceptedSubmission(true);
        onSubmitted(orderId);
      }
      if (key) setFiles((previous) => ({ ...previous, [key]: undefined }));
      const [result, requirements] = await Promise.all([uploaded.refetch(), required.refetch(), refreshOrder()]);
      const stale = result.isError || requirements.isError || !Array.isArray(result.data?.documents);
      setNotice({
        text: [message || (key ? 'Upload request accepted.' : 'Document submission accepted.'),
          stale ? 'Refresh to check the latest document records.' : ''].filter(Boolean).join(' '),
        error: stale,
      });
    } catch (error) {
      const response = error as { response?: { data?: { message?: string } } };
      const message = response.response?.data?.message ?? (error instanceof Error ? error.message : undefined);
      const alreadySubmitted = !key && /\balready (?:been )?submitted\b/i.test(message ?? '');
      if (alreadySubmitted) {
        setAcceptedSubmission(true);
        await Promise.all([uploaded.refetch(), required.refetch(), refreshOrder()]);
      }
      setNotice({ text: message || (key ? 'Upload failed. Try again.' : 'Document submission failed. Try again.'), error: !alreadySubmitted });
    } finally {
      writing.current = false;
      setActionInProgress(undefined);
    }
  }

  return (
    <div id={`service-documents-${orderId}`} className="scroll-mt-28 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2.5 text-base font-bold text-[#10241b]"><span aria-hidden="true" className="h-4 w-1 rounded-full bg-[linear-gradient(180deg,#059669,#6ee7b7)]" />Required documents</h3>
        {required.isSuccess && uploadsAvailable && <p className="rounded-full bg-[linear-gradient(135deg,#ecfdf5,#d1fae5)] px-3 py-1.5 text-xs font-semibold text-[#065f46] ring-1 ring-[#b7ebd2]">
          {mandatoryKnown ? `${mandatoryUploads.length} of ${mandatory.length} mandatory documents uploaded` :
            `${countUploaded} of ${total} documents uploaded`}
        </p>}
      </div>
      {(required.isPending || uploaded.isPending) && <p role="status" className="text-sm text-[#52645b]">Loading documents…</p>}
      {documentState === 'unavailable' && (
        <p role="alert">Some document information is unavailable.{' '}
          <button type="button" className={softButton} onClick={() => { void required.refetch(); void uploaded.refetch(); }}>Retry documents</button>
        </p>
      )}
      {required.data && !required.data.forOrder && <p className="text-sm text-gray-600">Showing requirements from the service catalogue.</p>}
      {required.data && list.length === 0 && <p className="text-sm text-gray-600">No documents are listed for this service.</p>}
      {!allowUpload && !closed && list.length > 0 && <p className="text-sm text-gray-600">Uploads become available after payment is verified.</p>}
      {notice && <p role={notice.error ? 'alert' : 'status'} className={`rounded-xl px-3 py-2 text-sm ring-1 ${notice.error ? 'bg-rose-50 text-red-700 ring-rose-100' : 'bg-[#f4faf7] text-gray-700 ring-[#d9ede3]'}`}>{notice.text}</p>}
      {list.map((document) => {
        const id = document.document_id ?? document.id;
        const key = String(id);
        const file = files[key];
        const record = uploadById.get(key);
        const existingUrl = storedFileUrl(record?.file_url);
        const name = document.document_name || record?.document_name || `Document ${id ?? 'details unavailable'}`;
        return (
          <div key={id ?? document.document_name} className="rounded-2xl border border-[#dbede4] bg-white p-3.5 text-sm shadow-[0_4px_14px_-10px_#0f3d2e33] hover:border-[#a7e3c9] motion-safe:transition-colors sm:p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <DocumentIcon name={name} />
              <div className="min-w-0 flex-1 basis-24">
                <p className="font-semibold break-words text-[#10241b]">{name}</p>
                {document.is_mandatory != null && <p className="mt-0.5 text-xs text-[#55685e]">{document.is_mandatory ? 'Required' : 'Optional'}</p>}
              </div>
              {(uploadsAvailable || record) && <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${record ? 'bg-emerald-50 text-emerald-800 ring-emerald-100' : 'bg-[#f1f7f4] text-[#52645b] ring-[#dbeae2]'}`}>
                {record && <CheckCircle2 size={14} aria-hidden="true" />}
                {record ? 'Upload on record' : 'No upload on record'}
              </span>}
            </div>
            {record && (record.file_name || existingUrl || (!readOnly && (record.status || record.remarks))) && <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#e5f2eb] pt-2.5 text-xs text-gray-700">
              {record.file_name && <p className="min-w-0 break-all font-medium">{record.file_name}</p>}
              {existingUrl && <a href={existingUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 font-semibold text-[#065f46] hover:bg-[#ecfdf5] motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-[#047857]">
                Open uploaded document <ExternalLink size={13} aria-hidden="true" />
              </a>}
              {!readOnly && record.status && <p>{statusLabel(record.status)}</p>}
              {!readOnly && record.remarks && <p className="break-words">{record.remarks}</p>}
            </div>}
            {allowUpload && !closed && !readOnly && uploadsAvailable && id != null && !record && (
              <div className="mt-3 flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-[#a9dfc5] bg-[#f7fcf9] p-2.5 sm:p-3">
                <input type="file" aria-label={`Choose ${name}`} disabled={busy} className="min-w-0 max-w-full rounded-lg text-sm text-[#52645b] file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[linear-gradient(135deg,#e2f6ec,#d1f0e0)] file:px-3.5 file:py-2.5 file:font-semibold file:text-[#065f46] hover:file:bg-[linear-gradient(135deg,#d1fae5,#b7ebd2)] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
                  onChange={(event) => {
                    const selected = event.target.files?.[0];
                    event.target.value = '';
                    setFiles((previous) => ({ ...previous, [key]: selected }));
                    if (selected?.size === 0) setNotice({ text: 'Select a file that is not empty.', error: true });
                  }} />
                {file && <FilePreview file={file} />}
                <button type="button" className={`${primaryButton} w-full sm:ml-auto sm:w-auto`} disabled={!file?.size || busy}
                  onClick={() => void save(() => uploadServiceOrderDocument(orderId, id, file, configFor(session)), key)}>
                  {actionInProgress === key ? 'Uploading…' : 'Upload'}
                </button>
              </div>
            )}
          </div>
        );
      })}
      {documents.some((record) => !list.some((entry) => String(entry.document_id ?? entry.id) === String(record.document_id))) && (
        <div className="space-y-2 rounded-2xl border border-[#dbede4] bg-white p-3.5">
          <h3 className="font-bold text-[#10241b]">Uploaded documents</h3>
          <ul className="space-y-1 text-sm">
            {documents.filter((record) => !list.some((entry) => String(entry.document_id ?? entry.id) === String(record.document_id))).map((document, index) => (
              <li key={document.id ?? `${document.document_id}-${index}`}>
                <span>{document.file_name || document.document_name ||
                  list.find((entry) => String(entry.document_id ?? entry.id) === String(document.document_id))?.document_name ||
                  `Document ${document.document_id}`}</span>
                <span className="ml-2 text-gray-600">{statusLabel(document.status)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {(list.length > 0 || documents.length > 0 || readOnly) && (
        <section className={`rounded-2xl border p-4 sm:p-5 ${readOnly ? 'border-emerald-200 bg-[linear-gradient(135deg,#f0fdf6,#e4f8ee)]' : 'space-y-2.5 border-[#c8ebd8] bg-[linear-gradient(135deg,#f7fcf9,#e3f5ec)]'}`}>
          {readOnly ? <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[linear-gradient(145deg,#d1fae5,#a7f3d0)] text-emerald-800 shadow-[0_6px_14px_-8px_#05966999] ring-1 ring-emerald-200"><CheckCircle2 size={20} aria-hidden="true" /></span>
            <div className="min-w-0 space-y-2">
              <h4 className="text-sm font-bold text-emerald-950">Documents submitted for review.</h4>
              {list.map((document) => {
                const id = document.document_id ?? document.id;
                const record = uploadById.get(String(id));
                if ((!record?.status || backendState(record.status) === 'uploaded') && !record?.remarks) return null;
                return <div key={id} className="text-xs leading-relaxed break-words text-emerald-950">
                  <p className="font-semibold">{document.document_name || record.document_name || `Document ${id}`}</p>
                  {record.status && <p>{statusLabel(record.status)}</p>}
                  {record.remarks && <p>{record.remarks}</p>}
                </div>;
              })}
            </div>
          </div> : closed ?
            <p className="text-sm text-gray-700">Document changes are closed for this service.</p> : <>
            <h4 className="text-sm font-bold text-[#10241b]">Document submission</h4>
            {mandatoryUploads.length < mandatory.length && <p className="text-sm text-gray-700">Upload every mandatory document before submitting.</p>}
            {hasRejectedDocument && <p className="text-sm text-gray-700">A document was rejected. Check the review notes or contact Service support.</p>}
            <button type="button" className={`${primaryButton} w-full sm:w-auto`} disabled={!canSubmit}
              onClick={() => { if (canSubmit) void save(() => submitServiceOrderDocuments(orderId, configFor(session), parentId)); }}>
              {actionInProgress === 'submit' ? 'Submitting…' : 'Submit documents for review'}
            </button>
          </>}
        </section>
      )}
    </div>
  );
}

function OrderDetails({ parentId, session }: { parentId: string; session: number }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirmation, setConfirmation] = useState<number>();
  const [documentProgress, setDocumentProgress] = useState<Record<number, DocumentProgress>>({});
  const handleReportProgress = useCallback((childId: number, progress: DocumentProgress) => {
    setDocumentProgress((prev) => {
      const existing = prev[childId];
      if (
        existing &&
        existing.state === progress.state &&
        existing.total === progress.total &&
        existing.uploaded === progress.uploaded &&
        existing.submitted === progress.submitted
      ) {
        return prev;
      }
      return { ...prev, [childId]: progress };
    });
  }, []);
  const details = useQuery({
    queryKey: ['service-order-details', session, parentId],
    queryFn: ({ signal }) => getServiceOrder(parentId, configFor(session, signal)), gcTime: 0, retry: false,
  });
  const payment = useQuery({
    queryKey: ['service-order-payment', session, parentId], enabled: details.isSuccess,
    queryFn: ({ signal }) => checkServicePaymentStatus(parentId, configFor(session, signal)), gcTime: 0, retry: false,
  });
  const refreshOrder = () => Promise.all([details.refetch({ cancelRefetch: false }), payment.refetch({ cancelRefetch: false })]);

  function openSubmittedOrder() {
    if (confirmation == null) return;
    const childId = confirmation;
    setConfirmation(undefined);
    navigate(orderLink(parentId), { replace: true });
    void Promise.all([
      refreshOrder(),
      queryClient.invalidateQueries({ queryKey: ['service-order-required', session, childId] }, { cancelRefetch: false }),
      queryClient.invalidateQueries({ queryKey: ['service-order-uploads', session, childId] }, { cancelRefetch: false }),
    ]);
  }

  const submissionDialog = <Dialog open={confirmation != null} onClose={openSubmittedOrder}
    aria-labelledby="service-documents-confirmed-title" aria-describedby="service-documents-confirmed-body"
    fullWidth maxWidth="xs" slotProps={{ paper: { sx: { borderRadius: 4 } } }}>
    <div className="space-y-4 px-6 py-7 text-center sm:px-8">
      <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-[linear-gradient(145deg,#d1fae5,#a7f3d0)] text-emerald-700 shadow-[0_10px_24px_-10px_#05966999] ring-1 ring-emerald-200"><CheckCircle2 size={30} aria-hidden="true" /></div>
      <h2 id="service-documents-confirmed-title" className="text-xl font-black text-gray-900">Documents Submitted Successfully</h2>
      <p id="service-documents-confirmed-body" className="text-sm leading-relaxed text-gray-600">Your documents have been submitted for review. You can track your service status in Order Details.</p>
      <button type="button" onClick={openSubmittedOrder} autoFocus
        className={`${primaryButton} w-full py-3 font-bold`}>
        View Service Order <ArrowRight size={16} aria-hidden="true" />
      </button>
    </div>
  </Dialog>;

  if (details.isPending) return <p role="status">Loading service order…</p>;
  if (details.isError) return <><div className={card} role="alert">
    <p>{inaccessible(details.error) ? 'This service order is unavailable for this account.' : 'Service order details could not be loaded.'}</p>
    {!inaccessible(details.error) && <button type="button" className={action} onClick={() => void details.refetch()}>Retry order</button>}
  </div>{submissionDialog}</>;

  const order = details.data;
  const paymentRecord = payment.isSuccess ? payment.data : undefined;
  const paymentState = orderPaymentState(order, paymentRecord);
  const { isPaid } = paymentState;
  const items = serviceOrderItems(order);
  const address = order.address;
  const addressText = typeof address === 'string' ? address : formatFullAddress(address);
  const firstService = items[0];
  const completed = items.filter((item) =>
    timelineCompletion(item === order ? undefined : item.timeline, 'completed') ?? (backendState(item.status) === 'completed')).length;
  const documentOrderIds = [...new Set(items.map(childOrderId).filter((id) => id != null))];
  const aggregate = documentOrderIds.reduce((totals, id) => {
    const progress = documentProgress[id];
    return {
      total: totals.total + (progress?.total ?? 0),
      uploaded: totals.uploaded + (progress?.uploaded ?? 0),
      ready: totals.ready && progress?.state === 'ready',
      unavailable: totals.unavailable || progress?.state === 'unavailable',
    };
  }, { total: 0, uploaded: 0, ready: documentOrderIds.length === items.length, unavailable: documentOrderIds.length !== items.length });
  const documentTarget = documentOrderIds.find((id) => documentProgress[id]?.total > documentProgress[id]?.uploaded) ?? documentOrderIds[0];
  const itemTotal = order.item_total ?? order.summary?.item_total ?? order.subtotal ?? order.summary?.subtotal;
  const deliveryFee = amount(order.delivery_fee ?? order.summary?.delivery_fee);
  const rewardDiscount = order.reward_discount ?? order.summary?.reward_discount;
  const pointsRedeemed = order.redeem_coins ?? order.reward_coins_used;
  const paymentMethod = [order.payment_method, paymentRecord?.data?.payment_method, paymentRecord?.payment_method]
    .find((value): value is string => typeof value === 'string' && Boolean(value.trim()))?.trim();
  const orderDate = formattedDate(order.created_at);
  const paymentLabel = payment.isPending && !paymentState.status ? 'Checking…' : statusLabel(paymentState.status);
  const serviceLabel = paidWithPendingServiceRecord(isPaid, order.status) ? 'Awaiting a processing update' : statusLabel(order.status);

  return <>
    <section className={`${detailCard} overflow-hidden`} aria-label="Order summary">
      <div className="relative isolate overflow-hidden bg-[linear-gradient(118deg,#022c22_0%,#064e3b_45%,#047857_78%,#059669_100%)] p-5 text-white sm:p-7 lg:px-9">
        {/* Decorative lighting, dot texture and rings */}
        <div aria-hidden="true" className="pointer-events-none absolute -top-20 -left-16 -z-10 size-72 rounded-full bg-[#a7f3d0] opacity-25 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -bottom-24 -z-10 size-80 rounded-full bg-[#34d399] opacity-30 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,#ffffff1f_0%,transparent_45%)]" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(#ffffff2e_1px,transparent_1.2px)] [background-size:18px_18px] [mask-image:linear-gradient(90deg,transparent_40%,#000_100%)] opacity-70" />
        <div aria-hidden="true" className="pointer-events-none absolute top-1/2 -right-28 -z-10 size-[320px] -translate-y-1/2 rounded-full border border-white/15 sm:-right-12">
          <div className="absolute inset-9 rounded-full border border-white/12" />
          <div className="absolute inset-18 rounded-full border border-dashed border-white/10" />
        </div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <ServiceThumbnail item={firstService} overview />
            <div className="min-w-0">
              <p className="inline-flex rounded-full bg-white/12 px-2.5 py-0.5 text-xs font-semibold text-emerald-50 ring-1 ring-white/20">Order overview</p>
              <h1 className="mt-1.5 text-xl leading-tight font-bold tracking-tight drop-shadow-[0_2px_12px_#01241a66] sm:text-[28px]">{isPaid ? 'Service Order Confirmed' : 'Service Order Details'}</h1>
              {items.length === 1 && <p className="mt-1 text-sm break-words text-emerald-100">
                {[firstService.service_name || firstService.title, firstService.variant_name].filter(Boolean).join(' · ')}
              </p>}
            </div>
          </div>
          <button type="button" className={`${detailButton} w-full shrink-0 border border-white/30 bg-white/12 text-white shadow-[0_8px_20px_-10px_#01241acc,inset_0_1px_0_#ffffff33] backdrop-blur-sm hover:bg-white/20 focus-visible:outline-white sm:w-auto`}
            disabled={details.isFetching || payment.isFetching} onClick={() => void refreshOrder()}>
            <RefreshCw size={16} className={details.isFetching || payment.isFetching ? 'motion-safe:animate-spin' : undefined} aria-hidden="true" />
            Refresh order status
          </button>
        </div>
      </div>
      <div className="space-y-4 p-5 sm:p-7">
        <dl className="grid grid-cols-2 gap-2.5 text-sm sm:grid-cols-4 sm:gap-3">
          <DetailsRow label="Order ID" value={order.parent_order_id ?? parentId} className={`${tile} min-w-0`} />
          <DetailsRow label="Order reference" value={order.order_number || (items.length === 1 ? items[0].order_ref : undefined) || 'Unavailable'} className={`${tile} min-w-0`} />
          <DetailsRow label="Order date" value={orderDate || 'Unavailable'} className={`${tile} min-w-0`} />
          <DetailsRow label="Order total" value={amount(order.total_amount)} className={`${totalTile} min-w-0`} />
        </dl>
        <dl className="flex flex-wrap gap-x-6 gap-y-3 border-t border-[#e3f1ea] pt-4 text-sm">
          <div>
            <dt className="mb-1.5 text-xs font-semibold text-[#55685e]">Payment status</dt>
            <dd className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold capitalize ring-1 ring-inset ${isPaid ? 'bg-emerald-50 text-emerald-800 ring-emerald-100' : 'bg-gray-100 text-gray-800 ring-gray-200'}`}>
              {isPaid ? <CheckCircle2 size={14} aria-hidden="true" /> : statusDot}{paymentLabel}
            </dd>
          </div>
          <div>
            <dt className="mb-1.5 text-xs font-semibold text-[#55685e]">Service status</dt>
            <dd className="inline-flex items-center gap-1.5 rounded-full bg-[#ecfdf5] px-3 py-1.5 text-xs font-bold text-[#065f46] ring-1 ring-inset ring-[#c8ebd8]">{statusDot}{serviceLabel}</dd>
          </div>
        </dl>
        {paidWithPendingServiceRecord(isPaid, order.status) && <p className="text-xs text-gray-600">
          Payment is confirmed. The order record still reports {statusLabel(order.status)} for service processing.
        </p>}
        <ContinueServicePayment parentId={parentId} session={session} available={payment.isSuccess && !details.isFetching && !payment.isFetching && paymentState.canResume} refresh={refreshOrder} />
      </div>
    </section>
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,0.44fr)] lg:gap-6">
    <section aria-label="Purchased services" className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
        <h2 className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#10241b]"><span aria-hidden="true" className="h-4 w-1 rounded-full bg-[linear-gradient(180deg,#059669,#6ee7b7)]" />Purchased services ({items.length})</h2>
        {items.length > 0 && <section aria-label="Order progress" className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#065f46] shadow-[0_2px_8px_#065f460f] ring-1 ring-[#d3ecdf]">
          {completed} of {items.length} services marked complete
        </section>}
      </div>
      {items.length === 0 && <p className={card}>Purchased service information is unavailable.</p>}
      {items.map((item, index) => {
        const childId = childOrderId(item);
        const hasChildOrder = childId != null;
        const childPaid = paymentState.childCanUpload(item.payment_status);
        const staleProcessing = paidWithPendingServiceRecord(childPaid, item.status);
        const closed = ['completed', 'cancelled', 'canceled', 'rejected', 'failed'].includes(backendState(item.status));
        const serviceId = item.service_id ?? item.serviceId ?? order.service_id;
        const initialDocs = Array.isArray(item.documents) ? item.documents : undefined;
        const timeline = item === order ? undefined : item.timeline;
        const submitted = timelineCompletion(timeline, 'documents_submitted') ??
          (hasServiceDocumentsSubmission(item) || (items.length === 1 && hasServiceDocumentsSubmission(order)));
        return <article key={item.service_order_id ?? item.id ?? item.order_id ?? index} className={`${detailCard} relative isolate space-y-5 overflow-hidden p-4 sm:p-6`}>
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,#047857,#34d399)]" />
          <div className="flex items-center gap-3.5">
            <ServiceThumbnail item={item} />
            <h3 className="min-w-0 text-base font-bold tracking-tight break-words text-[#10241b] sm:text-[17px]">{item.service_name || item.title || 'Service name unavailable'}</h3>
          </div>
          <dl className="grid grid-cols-2 gap-2.5 text-sm sm:grid-cols-3 sm:gap-3">
            <DetailsRow label="Package" value={item.variant_name || 'Unavailable'} className={`${tile} min-w-0`} />
            {item.order_ref && <DetailsRow label="Service reference" value={item.order_ref} className={`${tile} min-w-0`} />}
            <DetailsRow label="Service amount" value={amount(item.price ?? item.total_amount)} className={`${tile} min-w-0`} />
          </dl>
          <section className="space-y-4 rounded-2xl border border-[#d5eee1] bg-[linear-gradient(135deg,#fbfefc_0%,#e8f8f0_100%)] p-4 sm:p-5">
            <h4 className="text-sm font-bold text-[#10241b]">Service tracking</h4>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <DetailsRow label="Processing status" value={staleProcessing ? 'Awaiting a processing update' : statusLabel(item.status)} />
              {item.updated_at && <DetailsRow label="Last update" value={item.updated_at} />}
            </dl>
            {staleProcessing && <p className="text-xs text-gray-600">Payment is confirmed. The service record still reports {statusLabel(item.status)}.</p>}
            <ServiceOrderProgress status={item.status} paid={childPaid} timeline={timeline}
              documentsSubmitted={submitted || Boolean(documentProgress[childId]?.submitted)} />
          </section>
          {hasChildOrder ? (
            <ServiceOrderDocuments
              orderId={childId}
              serviceId={serviceId}
              session={session}
              allowUpload={childPaid}
              refreshOrder={refreshOrder}
              parentId={parentId}
              initialDocuments={initialDocs}
              submitted={submitted}
              closed={closed}
              onSubmitted={setConfirmation}
              reportProgress={handleReportProgress}
            />
          ) : <p className="text-sm text-gray-600">Documents are unavailable for this service.</p>}
          {hasChildOrder && <ServiceOrderActions orderId={childId} session={session} refresh={refreshOrder}
            cancellationAvailable={Boolean(item.status) && !closed} />}
        </article>;
      })}
    </section>
    <div className="min-w-0 space-y-4">
    {documentOrderIds.length > 0 && <section aria-label="Documents overview" className={`${detailCard} space-y-3.5 p-4 sm:p-5`}>
      <div className="flex items-center gap-3">
        <span className={sectionIcon}><Files size={19} aria-hidden="true" /></span>
        <div>
          <h2 className="text-base font-bold text-[#10241b]">Documents</h2>
          <p className="text-xs text-[#55685e]">{aggregate.unavailable ? 'Some document counts are unavailable.' : aggregate.ready ?
            (aggregate.total ? `${aggregate.uploaded} of ${aggregate.total} documents uploaded` : 'No documents are listed for this order.') : 'Checking document records…'}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {aggregate.ready && aggregate.total > 0 && aggregate.uploaded === aggregate.total &&
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 ring-1 ring-inset ring-emerald-100">
            <CheckCircle2 size={13} aria-hidden="true" /> Complete
          </span>}
        <a href={`#service-documents-${documentTarget}`} className={`${softButton} grow sm:grow-0`}>View documents <ArrowDown size={15} aria-hidden="true" /></a>
      </div>
    </section>}
    {addressText && <section aria-label="Delivery details" className={`${detailCard} space-y-3.5 p-4 sm:p-5`}>
      <h2 className="flex items-center gap-3 text-base font-bold text-[#10241b]"><span className={sectionIcon}><MapPin size={18} aria-hidden="true" /></span>Delivery details</h2>
      <div className="space-y-2 rounded-2xl border border-[#dceee5] bg-[linear-gradient(135deg,#fbfefc,#e9f8f0)] p-3.5 text-sm break-words text-gray-700">
        {typeof address === 'object' && (address.contact_name || address.name) && <p className="flex items-center gap-2 font-semibold text-gray-900"><UserRound size={15} className="shrink-0 text-emerald-800" aria-hidden="true" />{address.contact_name || address.name}</p>}
        <p className="leading-relaxed">{addressText}</p>
        {typeof address === 'object' && (address.contact_phone || address.phone) && <p className="flex items-center gap-2"><Phone size={15} className="shrink-0 text-emerald-800" aria-hidden="true" />{address.contact_phone || address.phone}</p>}
      </div>
    </section>}
    <section className={`${detailCard} space-y-3.5 p-4 sm:p-5`} aria-label="Payment summary">
      <h2 className="flex items-center gap-3 text-base font-bold text-[#10241b]"><span className={sectionIcon}><CreditCard size={18} aria-hidden="true" /></span>Payment summary</h2>
      <dl className="divide-y divide-[#e3f1ea] text-sm
        [&_dd]:m-0 [&_dd]:text-right [&_div]:flex [&_div]:items-baseline [&_div]:justify-between [&_div]:gap-3 [&_div]:p-2.5">
        <DetailsRow label="Payment status" value={paymentLabel === 'paid' ? 'Paid' : paymentLabel} className={`!items-center [&_dd]:rounded-full [&_dd]:px-2.5 [&_dd]:py-0.5 [&_dd]:text-xs [&_dd]:font-bold [&_dd]:ring-1 [&_dd]:ring-inset ${isPaid ? '[&_dd]:bg-emerald-50 [&_dd]:text-emerald-800 [&_dd]:ring-emerald-100' : '[&_dd]:bg-gray-100 [&_dd]:text-gray-800 [&_dd]:ring-gray-200'}`} />
        {itemTotal != null && <DetailsRow label="Item total" value={amount(itemTotal)} />}
        {deliveryFee !== 'Unavailable' && <DetailsRow label="Delivery fee" value={deliveryFee} />}
        {rewardDiscount != null && <DetailsRow label="Reward discount" value={amount(rewardDiscount)} />}
        <DetailsRow label="Order total" value={amount(order.total_amount)} className="my-1 !items-center rounded-xl bg-[linear-gradient(135deg,#e6f7ee,#d4f3e4)] !py-3 ring-1 ring-[#b2e6cc] [&_dd]:text-xl [&_dd]:font-extrabold [&_dd]:tracking-tight [&_dd]:text-[#065f46] [&_dt]:font-bold [&_dt]:text-[#065f46]" />
        {paymentMethod && <DetailsRow label="Payment method" value={statusLabel(paymentMethod[0].toUpperCase() + paymentMethod.slice(1))} />}
        {pointsRedeemed != null && <DetailsRow label="RP Points Redeemed" value={pointsRedeemed} />}
      </dl>
      {isPaid && <DownloadServiceInvoice parentId={parentId} session={session}
        reference={order.order_number || (items.length === 1 ? items[0].order_ref : undefined)} />}
      {payment.isError && <p role="status" className="text-sm text-gray-600">The separate payment status check is unavailable.</p>}
    </section>
    </div>
    </div>
    {submissionDialog}
  </>;
}

export default function ServiceOrdersPage() {
  const { parentOrderId } = useParams();
  const { isAuthenticated } = useAuth();
  const session = getApiSession();
  if (!isAuthenticated) return null;
  if (parentOrderId) return <div className="relative isolate bg-[#f5faf7] text-gray-900">
    {/* Soft lavender page lighting */}
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_70%_at_12%_0%,#dcf5e8_0%,transparent_70%),radial-gradient(45%_60%_at_95%_8%,#e3f7ec_0%,transparent_70%)]" />
    <div className="mx-auto w-full max-w-[1360px] space-y-5 px-4 pt-3 pb-24 sm:space-y-6 sm:px-7 sm:pt-5 lg:px-10 lg:pb-14">
      <nav aria-label="Service order navigation" className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-[#065f46]">
        <Link to="/services" className="group inline-flex min-h-11 items-center gap-2.5 rounded-xl pr-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] hover:underline">
          <span className="grid size-8 place-items-center rounded-xl border border-[#cfe9dc] bg-white shadow-[0_2px_8px_#065f4614] motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5"><ArrowLeft size={16} aria-hidden="true" /></span> Services
        </Link>
        <ChevronRight size={13} className="text-[#7a9a8b]" aria-hidden="true" />
        <Link to="/services/orders" className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] hover:underline">Service Orders</Link>
        <Link to="/orders" className="ml-auto inline-flex min-h-11 items-center rounded-xl border border-[#d5ece0] bg-white/80 px-4 shadow-[0_2px_8px_#065f460f] hover:border-[#a7e3c9] hover:bg-white motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]">All Orders</Link>
      </nav>
      <OrderDetails key={`${session}:${parentOrderId}`} parentId={parentOrderId} session={session} />
    </div>
  </div>;
  return <ServiceOrderHistory key={session} session={session} />;
}
