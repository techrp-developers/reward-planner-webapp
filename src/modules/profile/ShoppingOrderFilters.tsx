import { useState } from 'react';
import Dialog from '@mui/material/Dialog';
import { SlidersHorizontal, X } from 'lucide-react';
import { shoppingDateRanges, shoppingStatusFilters, type ShoppingDateRange } from './shoppingOrderData';
import { shoppingFocus } from './ShoppingOrderPresentation';

export type ShoppingFilters = { time: ShoppingDateRange; status: string };
const defaults: ShoppingFilters = { time: 'all', status: 'all' };
const timeOptions = shoppingDateRanges.map((value, index) => ({
  value, label: ['All time', 'Last 30 days', 'Last 3 months', 'Last 6 months'][index],
}));
const primary = 'bg-linear-to-r from-[#6A00FF] to-[#4B0082] text-white';

export function readShoppingFilters(params: URLSearchParams): ShoppingFilters {
  const time = timeOptions.find(({ value }) => value === params.get('time'))?.value ?? defaults.time;
  const status = shoppingStatusFilters.find(({ value }) => value === params.get('status'))?.value ?? defaults.status;
  return { time, status };
}

function Chips<T extends string>({ title, name, options, selected, choose }: {
  title: string; name: string; options: readonly { value: T; label: string }[]; selected: T; choose: (value: T) => void;
}) {
  return <fieldset className="min-w-0">
    <legend className="mb-2 text-sm font-bold text-[#555162]">{title}</legend>
    <div className="flex flex-wrap gap-2">
      {options.map(({ value, label }) => <label key={value} className="relative">
        <input className="peer sr-only" type="radio" name={name} value={value} checked={selected === value} onChange={() => choose(value)} />
        <span className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sm font-semibold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#6A00FF] sm:px-4
          ${selected === value ? `border-transparent shadow-sm shadow-[#4B0082]/25 ${primary}` : 'border-[#e9e1f0] bg-[#f7f4fa] text-[#252132] hover:bg-[#f0e9f7]'}`}>
          {label}
        </span>
      </label>)}
    </div>
  </fieldset>;
}

export default function ShoppingOrderFilters({ value, onApply }: { value: ShoppingFilters; onApply: (filters: ShoppingFilters) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const count = Number(value.time !== 'all') + Number(value.status !== 'all');
  const close = () => setOpen(false);

  return <>
    <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setDraft(value); setOpen(true); }}
      className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-bold text-[#4B0082] shadow-[0_2px_8px_#4b00820f] hover:border-[#d7c4ee] hover:bg-[#f7f0fb] motion-safe:transition-colors sm:px-4 ${count ? 'border-[#d7c4ee] bg-[#f3e9fb]' : 'border-[#e6dcf2] bg-white'} ${shoppingFocus}`}>
      <SlidersHorizontal size={17} aria-hidden="true" /> Filters
      {count > 0 && <span aria-label={`${count} active filters`} className="grid size-5 place-items-center rounded-full bg-[linear-gradient(135deg,#4B0082,#7c3aed)] text-[11px] text-white shadow-[0_2px_6px_#4b008266]">{count}</span>}
    </button>
    <Dialog open={open} onClose={close} aria-labelledby="shopping-filters-title" maxWidth={false}
      sx={{ '& .MuiDialog-container': { alignItems: { xs: 'flex-end', sm: 'center' } } }}
      slotProps={{ paper: { sx: {
        m: { xs: 0, sm: 3 }, width: { xs: '100%', sm: 'min(calc(100% - 48px), 35rem)' },
        maxWidth: { xs: '100%', sm: '35rem' }, maxHeight: { xs: 'calc(100dvh - 8px)', sm: 'calc(100dvh - 48px)' },
        overflow: 'hidden', borderRadius: { xs: '24px 24px 0 0', sm: '24px' }, border: '1px solid #e9e1f0',
      } } }}>
      <form className="flex min-h-0 flex-col bg-white" onSubmit={(event) => { event.preventDefault(); onApply(draft); close(); }}>
        <header className="shrink-0 border-b border-[#eee5f4]">
          <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-[#e1dce7] min-[600px]:hidden" aria-hidden="true" />
          <div className="flex items-center gap-1 px-4 sm:px-6 sm:py-2">
            <h2 id="shopping-filters-title" className="flex-1 text-lg font-bold text-[#241538]">Filter Orders</h2>
            <button type="button" onClick={() => setDraft(defaults)} className={`min-h-11 rounded-xl px-3 text-sm font-bold text-[#ad2e43] hover:bg-rose-50 ${shoppingFocus}`}>Reset</button>
            <button type="button" aria-label="Close filters" autoFocus onClick={close}
              className={`grid size-11 place-items-center rounded-xl text-[#555162] hover:bg-[#f4edf9] ${shoppingFocus}`}><X size={20} aria-hidden="true" /></button>
          </div>
        </header>
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-3 sm:px-6 sm:py-4">
          <Chips title="Order Time" name="shopping-time" options={timeOptions} selected={draft.time} choose={(time) => setDraft({ ...draft, time })} />
          <Chips title="Order Status" name="shopping-status" options={[{ value: 'all', label: 'All' }, ...shoppingStatusFilters]}
            selected={draft.status} choose={(status) => setDraft({ ...draft, status })} />
        </div>
        <footer className="shrink-0 border-t border-[#eee5f4] px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3">
          <button type="submit" className={`min-h-12 w-full rounded-xl text-sm font-bold shadow-md shadow-[#4B0082]/25 hover:brightness-110 ${primary} ${shoppingFocus}`}>Apply Filters</button>
        </footer>
      </form>
    </Dialog>
  </>;
}
