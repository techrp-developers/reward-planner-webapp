import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Dialog from '@mui/material/Dialog';
import useMediaQuery from '@mui/material/useMediaQuery';
import { CheckCircle2, ClipboardList, FileText, Headset, History, Paperclip, Send, X } from 'lucide-react';
import { getApiSession, type AuthenticatedRequestConfig } from '../../../api/client';
import {
  createServiceSupportTicket, getServiceSupportTickets, getSupportCategories, type ServiceSupportTicket,
} from '../../../api/serviceOrdersApi';

export type SupportOrderOption = { parentId: string; reference?: string; names: string[] };

type Tab = 'raise' | 'history';
type Filter = 'all' | 'open' | 'in_progress' | 'closed';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]';
const control = `block min-h-11 w-full rounded-xl border border-[#cfe5d9] bg-white px-3 py-2 text-sm text-[#10241b] shadow-[inset_0_1px_2px_#0f3d2e0d] hover:border-[#a7e3c9] focus:border-[#34d399] disabled:opacity-50 motion-safe:transition-colors ${focus}`;
const softButton = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[linear-gradient(135deg,#effaf4,#dff5ea)] px-4 py-2 text-sm font-semibold text-[#065f46] ring-1 ring-inset ring-[#c8ebd8] hover:ring-[#a7e3c9] disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const primaryButton = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[linear-gradient(135deg,#065f46_0%,#047857_100%)] px-5 py-2 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_#065f46b3,inset_0_1px_0_#ffffff33] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none ${focus}`;
const badge = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset';

// Mirrors the backend upload filter (serviceSupportUpload): these types, up to 25 MB, one file.
const attachmentTypes = [
  'image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/plain', 'video/mp4', 'video/quicktime', 'video/webm',
];
const maxAttachmentBytes = 25 * 1024 * 1024;

const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'open', label: 'Open' }, { id: 'in_progress', label: 'In Progress' }, { id: 'closed', label: 'Closed' },
];
// Backend statuses: open, in_progress, resolved, closed. "Closed" covers resolved and closed.
const statusGroup = (status?: string): Exclude<Filter, 'all'> | undefined =>
  status === 'open' ? 'open' : status === 'in_progress' ? 'in_progress' : status === 'resolved' || status === 'closed' ? 'closed' : undefined;
const statusTone: Record<Exclude<Filter, 'all'>, string> = {
  open: 'bg-amber-50 text-amber-800 ring-amber-200',
  in_progress: 'bg-sky-50 text-sky-800 ring-sky-200',
  closed: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
};
const statusText = (status?: string) => status ? status.replaceAll('_', ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Status unavailable';
const dateText = (value?: string) => {
  const date = value ? new Date(value) : undefined;
  return date && Number.isFinite(date.getTime())
    ? date.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : undefined;
};
const errorMessage = (error: unknown, fallback: string) => {
  const response = (error as { response?: { status?: number; data?: { message?: unknown } } })?.response;
  if (response?.status === 401 || response?.status === 403) return 'Your session has ended. Sign in again to continue.';
  return typeof response?.data?.message === 'string' && response.data.message.trim() ? response.data.message : fallback;
};
const safeUrl = (value?: string | null) => {
  try {
    const url = new URL(value ?? '');
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
};
const orderLabel = (order: SupportOrderOption) =>
  [order.reference ? `#${order.reference}` : `Order ${order.parentId}`, order.names.join(', ')].filter(Boolean).join(' · ');

/** Help & Support for service orders: raise a ticket about an order and follow its status. */
export default function ServiceSupportCenter({ session, orders, ordersState }: {
  session: number; orders: SupportOrderOption[]; ordersState: 'loading' | 'error' | 'ready';
}) {
  const fullScreen = useMediaQuery('(max-width: 639px)');
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('raise');
  const [filter, setFilter] = useState<Filter>('all');
  const [orderId, setOrderId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [attachment, setAttachment] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; tone: 'error' | 'success' | 'info' }>();
  const fileInput = useRef<HTMLInputElement>(null);
  const writing = useRef(false);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  // Submitting disables the button and drops focus to the page; keep it in the dialog on the result.
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  const config = (signal?: AbortSignal): AuthenticatedRequestConfig => ({ authSession: session, requiresSession: true, signal });

  const categories = useQuery({
    queryKey: ['support-categories', session], enabled: open,
    queryFn: ({ signal }) => getSupportCategories(config(signal)), retry: false, staleTime: 5 * 60_000,
  });
  const tickets = useQuery({
    queryKey: ['service-support-tickets', session], enabled: open,
    queryFn: ({ signal }) => getServiceSupportTickets(config(signal)), retry: false, gcTime: 0,
  });
  const counts = Object.fromEntries(filters.map(({ id }) =>
    [id, (tickets.data ?? []).filter((ticket) => id === 'all' || statusGroup(ticket.status) === id).length])) as Record<Filter, number>;
  const shown = (tickets.data ?? []).filter((ticket) => filter === 'all' || statusGroup(ticket.status) === filter);
  const trimmed = description.trim();
  const canSubmit = !busy && categories.isSuccess && Boolean(categoryId) && Boolean(orderId) && trimmed.length > 0;

  function resetForm() {
    setOrderId(orders.length === 1 ? orders[0].parentId : '');
    setCategoryId('');
    setDescription('');
    setAttachment(undefined);
    if (fileInput.current) fileInput.current.value = '';
  }

  function openCenter(next: Tab) {
    resetForm();
    setNotice(undefined);
    setTab(next);
    setOpen(true);
  }

  function chooseFile(file?: File) {
    setNotice(undefined);
    if (!file) return setAttachment(undefined);
    const problem = !attachmentTypes.includes(file.type) ? 'This file type is not supported. Use an image, PDF, document, spreadsheet, text file or video.'
      : file.size > maxAttachmentBytes ? 'The attachment must be smaller than 25 MB.' : file.size === 0 ? 'Select a file that is not empty.' : undefined;
    if (problem) {
      setAttachment(undefined);
      if (fileInput.current) fileInput.current.value = '';
      return setNotice({ message: problem, tone: 'error' });
    }
    setAttachment(file);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || writing.current || getApiSession() !== session) return;
    const order = orders.find(({ parentId }) => parentId === orderId);
    if (!order) return;
    writing.current = true;
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await createServiceSupportTicket({
        categoryId: Number(categoryId), description: trimmed, attachment,
        order: { parentId: order.parentId, label: order.reference },
      }, config());
      if (getApiSession() !== session) return;
      void client.invalidateQueries({ queryKey: ['service-support-tickets', session] });
      if (result.created) {
        resetForm();
        setFilter('all');
        setTab('history');
        setNotice({ message: result.ticketId ? `Ticket #${result.ticketId} has been raised. Our team will get back to you.` : (result.message || 'Your ticket has been raised.'), tone: 'success' });
      } else {
        const message = result.message || 'You already have an active request for this issue.';
        setNotice({ message: result.existingTicketId ? `${message} (Ticket #${result.existingTicketId})` : message, tone: 'info' });
      }
    } catch (error) {
      if (getApiSession() === session) setNotice({ message: errorMessage(error, "Your ticket couldn't be raised. Please try again."), tone: 'error' });
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const noticeBox = notice && <p ref={noticeRef} tabIndex={-1} role={notice.tone === 'error' ? 'alert' : 'status'} className={`outline-none flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-sm ring-1 ring-inset ${
    notice.tone === 'error' ? 'bg-rose-50 text-rose-800 ring-rose-200' : notice.tone === 'success' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-sky-50 text-sky-800 ring-sky-200'}`}>
    {notice.tone === 'success' && <CheckCircle2 size={17} className="mt-0.5 shrink-0" aria-hidden="true" />}{notice.message}
  </p>;

  return <>
    <button type="button" aria-label="Help & Support" onClick={() => openCenter('raise')}
      className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-4 py-2 text-sm font-semibold text-white shadow-[inset_0_1px_0_#ffffff40] backdrop-blur-sm hover:bg-white/25 motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`}>
      <Headset size={17} aria-hidden="true" /><span className="sm:hidden">Help</span><span className="hidden sm:inline">Help &amp; Support</span>
    </button>
    <Dialog open={open} onClose={() => { if (!busy) setOpen(false); }} fullScreen={fullScreen} fullWidth maxWidth="sm"
      aria-labelledby="service-support-title" slotProps={{ paper: { sx: { borderRadius: fullScreen ? 0 : '22px', overflow: 'hidden', bgcolor: '#f5faf7' } } }}>
      <div className="flex min-h-0 flex-1 flex-col text-gray-900">
        <header className="relative isolate overflow-hidden bg-[linear-gradient(118deg,#022c22_0%,#064e3b_45%,#047857_78%,#059669_100%)] px-5 pt-5 pb-4 text-white sm:px-6">
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -bottom-20 -z-10 size-56 rounded-full bg-[#34d399] opacity-30 blur-3xl" />
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-white/30 bg-white/15"><Headset size={21} aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <h2 id="service-support-title" className="text-lg font-bold tracking-tight">Help &amp; Support</h2>
              <p className="text-xs text-white/80">Raise a ticket about a service order and track its status.</p>
            </div>
            <button type="button" aria-label="Close help and support" disabled={busy} onClick={() => setOpen(false)}
              className="grid size-10 shrink-0 place-items-center rounded-xl text-white/90 hover:bg-white/15 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-white">
              <X size={19} aria-hidden="true" />
            </button>
          </div>
          <div role="tablist" aria-label="Help and support sections" className="mt-4 grid grid-cols-2 gap-1 rounded-2xl bg-black/20 p-1">
            {([['raise', 'Raise Ticket', Send], ['history', 'Ticket History', History]] as const).map(([id, text, Icon]) =>
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setNotice(undefined); }}
                className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-white ${
                  tab === id ? 'bg-white text-[#065f46] shadow-sm' : 'text-white/85 hover:bg-white/10'}`}>
                <Icon size={15} aria-hidden="true" />{text}
              </button>)}
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
          {noticeBox}
          {tab === 'raise' && (ordersState !== 'ready' || orders.length === 0
            ? <p role={ordersState === 'error' ? 'alert' : 'status'} className="rounded-2xl border border-[#dceee5] bg-white p-4 text-sm text-[#52645b]">
              {ordersState === 'loading' ? 'Loading your service orders…' : ordersState === 'error'
                ? 'Your service orders could not be loaded. Close this window and retry the order history.'
                : 'You have no service orders to raise a ticket about yet.'}</p>
            : <form className="space-y-4" onSubmit={(event) => void submit(event)} noValidate>
              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#10241b]">Select order</span>
                <select className={control} required value={orderId} disabled={busy} onChange={(event) => setOrderId(event.target.value)}>
                  <option value="">Choose the order you need help with</option>
                  {orders.map((order) => <option key={order.parentId} value={order.parentId}>{orderLabel(order)}</option>)}
                </select>
              </label>

              <fieldset className="space-y-1.5">
                <legend className="text-xs font-bold text-[#10241b]">Category</legend>
                {categories.isPending && <p role="status" className="text-sm text-[#52645b]">Loading categories…</p>}
                {categories.isError && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-rose-800">Categories are unavailable.
                  <button type="button" className={softButton} onClick={() => void categories.refetch()}>Retry</button></p>}
                {categories.isSuccess && categories.data.length === 0 && <p className="text-sm text-[#52645b]">No support categories are available right now.</p>}
                {categories.isSuccess && categories.data.length > 0 && <div className="flex flex-wrap gap-2">
                  {categories.data.map(({ id, name }) => {
                    const selected = categoryId === String(id);
                    return <label key={id} className={`inline-flex min-h-10 cursor-pointer items-center rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ring-inset motion-safe:transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#047857] ${
                      selected ? 'bg-[#065f46] text-white ring-[#065f46]' : 'bg-white text-[#29453a] ring-[#cfe5d9] hover:ring-[#a7e3c9]'}`}>
                      <input type="radio" name="support-category" className="sr-only" value={id} checked={selected} disabled={busy}
                        onChange={() => setCategoryId(String(id))} />{name}
                    </label>;
                  })}
                </div>}
              </fieldset>

              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-[#10241b]">Describe your issue</span>
                <textarea className={`${control} resize-y`} rows={5} required value={description} disabled={busy}
                  placeholder="Tell us what went wrong so our team can help quickly."
                  onChange={(event) => setDescription(event.target.value)} />
              </label>

              <div className="space-y-1.5">
                <span className="text-xs font-bold text-[#10241b]">Attachment <span className="font-normal text-[#52645b]">(optional, up to 25 MB)</span></span>
                <input ref={fileInput} id="service-support-attachment" type="file" className="sr-only" disabled={busy}
                  accept={attachmentTypes.join(',')} onChange={(event) => chooseFile(event.target.files?.[0])} />
                {attachment
                  ? <div className="flex min-w-0 items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-[#d9ede3]">
                    <FileText size={16} className="shrink-0 text-[#4d7c68]" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate font-medium">{attachment.name}</span>
                    <button type="button" aria-label="Remove attachment" disabled={busy} onClick={() => chooseFile(undefined)}
                      className={`grid size-8 shrink-0 place-items-center rounded-lg text-[#4d7c68] hover:bg-[#ecfdf5] ${focus}`}><X size={15} aria-hidden="true" /></button>
                  </div>
                  : <label htmlFor="service-support-attachment" className={`${softButton} cursor-pointer has-[:focus-visible]:outline-2`}><Paperclip size={16} aria-hidden="true" /> Add attachment</label>}
              </div>

              <button type="submit" className={`${primaryButton} w-full`} disabled={!canSubmit}>
                <Send size={16} aria-hidden="true" />{busy ? 'Submitting…' : 'Submit ticket'}
              </button>
            </form>)}

          {tab === 'history' && <section aria-label="Ticket history" className="space-y-3.5">
            <div role="group" aria-label="Filter tickets by status" className="flex gap-2 overflow-x-auto pb-1">
              {filters.map(({ id, label }) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}
                className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold ring-1 ring-inset motion-safe:transition-colors ${focus} ${
                  filter === id ? 'bg-[#065f46] text-white ring-[#065f46]' : 'bg-white text-[#29453a] ring-[#cfe5d9] hover:ring-[#a7e3c9]'}`}>
                {label}{tickets.isSuccess && <span className={`rounded-full px-1.5 text-xs ${filter === id ? 'bg-white/20' : 'bg-[#ecfdf5] text-[#065f46]'}`}>{counts[id]}</span>}
              </button>)}
            </div>
            {tickets.isPending && <p role="status" className="text-sm text-[#52645b]">Loading your tickets…</p>}
            {tickets.isError && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-rose-800">
              {errorMessage(tickets.error, 'Your tickets could not be loaded.')}
              <button type="button" className={softButton} onClick={() => void tickets.refetch()}>Retry</button></p>}
            {tickets.isSuccess && shown.length === 0 && <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-[#cfe5d9] bg-white px-4 py-8 text-center">
              <ClipboardList size={26} className="text-[#6b8f7e]" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#29453a]">{filter === 'all' ? 'No service support tickets yet.' : 'No tickets with this status.'}</p>
            </div>}
            {shown.length > 0 && <ul className="space-y-3">{shown.map((ticket) => <TicketCard key={ticket.ticket_id} ticket={ticket} />)}</ul>}
          </section>}
        </div>
      </div>
    </Dialog>
  </>;
}

function TicketCard({ ticket }: { ticket: ServiceSupportTicket }) {
  const group = statusGroup(ticket.status);
  const created = dateText(ticket.created_at);
  const attachment = safeUrl(ticket.attachment_url);
  return <li className="space-y-2 rounded-2xl border border-[#e2efe8] bg-white p-4 shadow-[0_6px_20px_-14px_#0f3d2e33]">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-[#55685e]">Ticket #{ticket.ticket_id}{ticket.reference_label ? ` · Order #${ticket.reference_label}` : ''}</p>
        <h3 className="mt-0.5 text-sm font-bold break-words text-[#10241b]">{ticket.category_name || ticket.subject || 'Support ticket'}</h3>
      </div>
      <span className={`${badge} ${group ? statusTone[group] : 'bg-gray-50 text-gray-700 ring-gray-200'}`}>
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current opacity-75" />{statusText(ticket.status)}
      </span>
    </div>
    {ticket.description && <p className="text-sm break-words whitespace-pre-line text-[#29453a]">{ticket.description}</p>}
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#55685e]">
      {created && <span>Raised {created}</span>}
      {attachment && <a href={attachment} target="_blank" rel="noreferrer"
        className={`inline-flex items-center gap-1 rounded font-semibold text-[#065f46] hover:underline ${focus}`}><Paperclip size={13} aria-hidden="true" />View attachment</a>}
    </div>
  </li>;
}
