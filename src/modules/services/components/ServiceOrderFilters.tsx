import { useState } from 'react';
import Dialog from '@mui/material/Dialog';
import { SlidersHorizontal, X } from 'lucide-react';

const timeOptions = [
  { value: 'all', label: 'All time' },
  { value: '30d', label: 'Last 30 days' },
  { value: '3m', label: 'Last 3 months' },
  { value: '6m', label: 'Last 6 months' },
] as const;
const statusOptions = [
  { value: 'all', label: 'All' },
  { value: 'in-progress', label: 'In Progress' },
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Completed / Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
] as const;

export type OrderFilters = {
  time: typeof timeOptions[number]['value'];
  status: typeof statusOptions[number]['value'];
};

const defaults: OrderFilters = { time: 'all', status: 'all' };
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]';
const primary = 'bg-linear-to-r from-[#047857] to-[#065f46] text-white';
const pendingStatuses = ['pending', 'pending_payment', 'payment_pending', 'awaiting_payment', 'documents_pending', 'pending_documents', 'awaiting_documents'];
const statusGroups = {
  'in-progress': ['in_progress', 'processing', 'under_verification'],
  pending: pendingStatuses,
  completed: ['completed', 'delivered'],
  cancelled: ['cancelled', 'canceled'],
};

export function readOrderFilters(params: URLSearchParams): OrderFilters {
  return {
    time: timeOptions.find(({ value }) => value === params.get('time'))?.value ?? defaults.time,
    status: statusOptions.find(({ value }) => value === params.get('status'))?.value ?? defaults.status,
  };
}

export function orderTimeCutoff(time: OrderFilters['time'], now: Date) {
  if (time === 'all') return undefined;
  const start = new Date(now);
  if (time === '30d') {
    start.setDate(start.getDate() - 30);
  } else {
    const day = start.getDate();
    start.setDate(1);
    start.setMonth(start.getMonth() - (time === '3m' ? 3 : 6));
    const lastDay = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    start.setDate(Math.min(day, lastDay));
  }
  return start.getTime();
}

export function matchesOrderStatus(filter: OrderFilters['status'], processing?: string, payment?: string) {
  if (filter === 'all') return true;
  if (processing) return statusGroups[filter].includes(processing);
  return filter === 'pending' && pendingStatuses.includes(payment);
}

export function orderStatusTone(status?: string, payment = false) {
  if (payment && ['paid', 'captured', 'verified', 'success'].includes(status)) return 'bg-emerald-50 text-emerald-800 ring-emerald-100';
  if (['failed', 'rejected', ...statusGroups.cancelled].includes(status)) return 'bg-rose-50 text-rose-800 ring-rose-100';
  if (pendingStatuses.includes(status)) return 'bg-amber-50 text-amber-900 ring-amber-100';
  if (payment) return 'bg-gray-100 text-gray-700 ring-gray-100';
  if (statusGroups.completed.includes(status)) return 'bg-emerald-50 text-emerald-800 ring-emerald-100';
  if (statusGroups['in-progress'].includes(status)) return 'bg-blue-50 text-blue-800 ring-blue-100';
  if (['confirmed', 'order_confirmed'].includes(status)) return 'bg-amber-50 text-amber-900 ring-amber-100';
  return 'bg-[#f4edf9] text-[#4B0082] ring-[#eee3f4]';
}

function FilterChips<T extends string>({ title, name, options, selected, onChange }: {
  title: string;
  name: string;
  options: readonly { value: T; label: string }[];
  selected: T;
  onChange: (value: T) => void;
}) {
  return <fieldset className="min-w-0">
    <legend className="mb-2 text-sm leading-5 font-bold text-[#555162] [@media(max-height:450px)]:mb-1">
      {title}
    </legend>
    <div className={`flex flex-wrap gap-1.5 sm:gap-2 ${name === 'order-status' ? 'max-w-[27rem]' : ''}`}>
      {options.map(({ value, label }) => (
        <label key={value} className="relative">
          <input type="radio" name={name} value={value} checked={selected === value} onChange={() => onChange(value)} className="peer sr-only" />
          <span className={`inline-flex min-h-11 items-center justify-center rounded-full border px-3 text-sm leading-5 font-semibold motion-safe:transition-colors sm:px-4
            peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#047857]
            ${selected === value ? `border-transparent shadow-sm shadow-[#065f46]/25 ${primary}` : 'border-[#dbeee4] bg-[#f4faf7] text-[#1c2b24] hover:bg-[#e6f6ee]'}`}>
            {label}
          </span>
        </label>
      ))}
    </div>
  </fieldset>;
}

export default function ServiceOrderFilters({ value, onApply }: { value: OrderFilters; onApply: (value: OrderFilters) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const active = Number(value.time !== 'all') + Number(value.status !== 'all');
  const close = () => setOpen(false);

  return <>
    <button type="button" aria-haspopup="dialog" aria-expanded={open}
      className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-bold sm:gap-2 sm:px-4 ${focus}
        ${active ? 'border-[#a7e3c9] bg-[#e7f8ef] text-[#065f46]' : 'border-[#d5ece0] bg-white text-[#065f46] hover:bg-[#f0faf5]'}`}
      onClick={() => { setDraft(value); setOpen(true); }}>
      <SlidersHorizontal size={17} aria-hidden="true" /> Filters
      {active > 0 && <span aria-label={`${active} active filters`} className="grid size-5 place-items-center rounded-full bg-[#065f46] text-[11px] text-white">{active}</span>}
    </button>
    <Dialog open={open} onClose={close} aria-labelledby="service-order-filter-title" maxWidth={false}
      sx={{ '& .MuiDialog-container': { alignItems: { xs: 'flex-end', sm: 'center' } } }}
      slotProps={{ paper: { sx: {
        m: { xs: 0, sm: 3 }, width: { xs: '100%', sm: 'min(calc(100% - 48px), 35rem)' },
        maxWidth: { xs: '100%', sm: '35rem' },
        maxHeight: { xs: 'calc(100dvh - 8px)', sm: 'calc(100dvh - 48px)' },
        overflow: 'hidden',
        borderRadius: { xs: '24px 24px 0 0', sm: '24px' },
        border: '1px solid #dbeee4', boxShadow: '0 20px 70px #0f3d2e46',
      } } }}>
      <form className="flex min-h-0 flex-col bg-white" onSubmit={(event) => { event.preventDefault(); onApply(draft); close(); }}>
        <div className="shrink-0 border-b border-[#e0f1e8]">
          <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-[#e1dce7] min-[600px]:hidden" aria-hidden="true" />
          <div className="flex items-center gap-1 px-4 sm:gap-2 sm:px-6 sm:py-2">
            <h2 id="service-order-filter-title" className="flex-1 text-lg leading-tight font-bold text-[#10241b]">Filter Orders</h2>
            <button type="button" onClick={() => setDraft(defaults)}
              className={`min-h-11 shrink-0 rounded-xl px-2.5 text-sm font-bold text-[#ad2e43] hover:bg-rose-50 ${focus}`}>Reset</button>
            <button type="button" aria-label="Close filters" autoFocus onClick={close}
              className={`grid size-11 shrink-0 place-items-center rounded-xl text-[#555162] hover:bg-[#ecfdf5] ${focus}`}><X size={20} aria-hidden="true" /></button>
          </div>
        </div>
        <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-4 py-2 sm:space-y-4 sm:px-6 sm:py-4 [@media(max-height:450px)]:space-y-2 [@media(max-height:450px)]:py-1.5">
          <FilterChips title="Order Time" name="order-time" options={timeOptions} selected={draft.time} onChange={(time) => setDraft({ ...draft, time })} />
          <FilterChips title="Order Status" name="order-status" options={statusOptions} selected={draft.status} onChange={(status) => setDraft({ ...draft, status })} />
        </div>
        <div className="shrink-0 border-t border-[#e0f1e8] bg-white px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3">
          <button type="submit" className={`min-h-12 w-full rounded-xl px-3 text-sm font-bold shadow-md shadow-[#065f46]/25 hover:brightness-110 ${primary} ${focus}`}>Apply Filters</button>
        </div>
      </form>
    </Dialog>
  </>;
}
