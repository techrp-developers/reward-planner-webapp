import { useState } from 'react';
import Dialog from '@mui/material/Dialog';
import { SlidersHorizontal, X } from 'lucide-react';
import { bbpsTimeOptions, bbpsStatusOptions, defaultBbpsFilters, type BbpsFilters } from './bbpsOrderData';

export const bbpsFocus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]';
const gradient = 'bg-linear-to-r from-[#c2410c] to-[#9a3412] text-white';
// Amber focus for the BBPS list's filters (bbpsFocus stays as exported for BBPS Order Details).
const amberFocus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b45309]';

function Chips<T extends string>({ name, title, options, selected, choose }: {
  name: string; title: string; options: readonly { value: T; label: string }[]; selected: T; choose: (value: T) => void;
}) {
  return <fieldset className="min-w-0">
    <legend className="mb-2 text-sm font-bold text-[#555162]">{title}</legend>
    <div className="flex flex-wrap gap-2">
      {options.map(({ value, label }) => <label key={value} className="relative">
        <input className="peer sr-only" type="radio" name={name} value={value} checked={selected === value} onChange={() => choose(value)} />
        <span className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sm font-semibold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#b45309] sm:px-4
          ${selected === value ? `border-transparent shadow-sm ${gradient}` : 'border-[#f1e2cf] bg-[#fdf8f1] text-[#2a1f14] hover:bg-[#fcefdc]'}`}>
          {label}
        </span>
      </label>)}
    </div>
  </fieldset>;
}

export default function BbpsOrderFilters({ value, apply }: { value: BbpsFilters; apply: (filters: BbpsFilters) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const count = Number(value.time !== 'all') + Number(value.status !== 'all');
  const close = () => setOpen(false);
  return <>
    <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setDraft(value); setOpen(true); }}
      className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-bold text-[#9a3412] shadow-[0_2px_8px_#b453090f] hover:border-[#f3cf9c] hover:bg-[#fff7ed] motion-safe:transition-colors sm:px-4 ${count ? 'border-[#f3cf9c] bg-[#fff1df]' : 'border-[#efdfc9] bg-white'} ${amberFocus}`}>
      <SlidersHorizontal size={17} aria-hidden="true" /> Filters
      {count > 0 && <span aria-label={`${count} active filters`} className="grid size-5 place-items-center rounded-full bg-[linear-gradient(135deg,#9a3412,#c2410c)] text-[11px] text-white shadow-[0_2px_6px_#9a341266]">{count}</span>}
    </button>
    <Dialog open={open} onClose={close} aria-labelledby="bbps-filter-title" maxWidth={false}
      sx={{ '& .MuiDialog-container': { alignItems: { xs: 'flex-end', sm: 'center' } } }}
      slotProps={{ paper: { sx: {
        m: { xs: 0, sm: 3 }, width: { xs: '100%', sm: 'min(calc(100% - 48px), 35rem)' },
        maxWidth: { xs: '100%', sm: '35rem' }, maxHeight: { xs: 'calc(100dvh - 8px)', sm: 'calc(100dvh - 48px)' },
        overflow: 'hidden', borderRadius: { xs: '24px 24px 0 0', sm: '24px' }, border: '1px solid #f1e2cf',
      } } }}>
      <form className="flex min-h-0 flex-col bg-white" onSubmit={(event) => { event.preventDefault(); apply(draft); close(); }}>
        <header className="shrink-0 border-b border-[#f5eadc]">
          <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-[#e1dce7] min-[600px]:hidden" aria-hidden="true" />
          <div className="flex items-center gap-1 px-4 sm:px-6 sm:py-2">
            <h2 id="bbps-filter-title" className="flex-1 text-lg font-bold text-[#2a1a0e]">Filter Orders</h2>
            <button type="button" onClick={() => setDraft(defaultBbpsFilters)} className={`min-h-11 rounded-xl px-3 text-sm font-bold text-[#ad2e43] hover:bg-rose-50 ${amberFocus}`}>Reset</button>
            <button type="button" aria-label="Close filters" autoFocus onClick={close}
              className={`grid size-11 place-items-center rounded-xl text-[#555162] hover:bg-[#fff7ed] ${amberFocus}`}><X size={20} aria-hidden="true" /></button>
          </div>
        </header>
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-3 sm:px-6 sm:py-4">
          <Chips title="Order Time" name="bbps-time" options={bbpsTimeOptions} selected={draft.time} choose={(time) => setDraft({ ...draft, time })} />
          <Chips title="Transaction Status" name="bbps-status" options={bbpsStatusOptions} selected={draft.status} choose={(status) => setDraft({ ...draft, status })} />
        </div>
        <footer className="shrink-0 border-t border-[#f5eadc] px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3">
          <button type="submit" className={`min-h-12 w-full rounded-xl text-sm font-bold shadow-md shadow-[#9a3412]/25 hover:brightness-110 ${gradient} ${amberFocus}`}>Apply Filters</button>
        </footer>
      </form>
    </Dialog>
  </>;
}
