import { Check, Circle, CircleDot } from 'lucide-react';
import type { ServiceOrderTimelineEvent } from '../../../api/serviceOrdersApi';

export const orderStatusKey = (value?: string) => String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');

export function timelineCompletion(timeline: ServiceOrderTimelineEvent[] | undefined, stage: string) {
  if (!Array.isArray(timeline)) return undefined;
  const events = timeline.filter((event) => orderStatusKey(event?.status) === stage);
  return events.length ? events.some((event) => event.completed === true) : undefined;
}

export default function ServiceOrderProgress({ status, paid, documentsSubmitted, timeline }: {
  status?: string; paid: boolean; documentsSubmitted: boolean; timeline?: ServiceOrderTimelineEvent[];
}) {
  const key = orderStatusKey(status);
  if (['cancelled', 'canceled', 'rejected', 'failed', 'refunded'].includes(key)) return null;

  const complete = key === 'completed';
  const processing = ['processing', 'in_progress', 'under_verification'].includes(key);
  const stages = [
    { label: 'Order Confirmed', state: paid || ['confirmed', 'order_confirmed'].includes(key) ? 'done' : 'unknown' },
    { label: 'Documents Submitted', state: documentsSubmitted ? 'done' : 'unknown' },
    { label: 'In Progress', state: processing ? 'current' : 'unknown' },
    { label: 'Completed', state: complete ? 'done' : 'unknown' },
  ];
  return <ol aria-label="Service progress" className="grid gap-3 pt-1 sm:grid-cols-4 sm:gap-0">
    {stages.map(({ label, state: fallback }) => {
      const completed = timelineCompletion(timeline, orderStatusKey(label));
      const state = completed === undefined ? fallback : completed ? 'done' : 'unknown';
      const Icon = state === 'done' ? Check : state === 'current' ? CircleDot : Circle;
      return <li key={label} aria-current={state === 'current' ? 'step' : undefined}
        className={`relative flex min-w-0 items-center gap-3 text-xs leading-snug font-semibold
          after:absolute after:top-8 after:bottom-[-12px] after:left-[15px] after:w-0.5 after:rounded-full last:after:hidden
          sm:flex-col sm:gap-2.5 sm:px-1 sm:text-center sm:after:top-[15px] sm:after:right-[-50%] sm:after:bottom-auto sm:after:left-1/2 sm:after:h-0.5 sm:after:w-auto
          ${state === 'done' ? 'text-[#064e3b] after:bg-[linear-gradient(180deg,#059669,#6ee7b7)] sm:after:bg-[linear-gradient(90deg,#059669,#6ee7b7)]'
            : state === 'current' ? 'font-bold text-[#065f46] after:bg-[#dbe9e2]' : 'text-[#55685e] after:bg-[#dbe9e2]'}`}>
        <span className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full border
          ${state === 'done' ? 'border-transparent bg-[linear-gradient(135deg,#065f46,#059669)] text-white shadow-[0_6px_14px_-6px_#059669aa] ring-4 ring-[#047857]/12' :
            state === 'current' ? 'border-[#047857] bg-white text-[#065f46] shadow-[0_4px_12px_-6px_#05966999] ring-4 ring-[#047857]/15' : 'border-[#cfe3d9] bg-white text-[#5f7a6d] shadow-[inset_0_1px_2px_#0f3d2e0d]'}`}>
          <Icon size={15} aria-hidden="true" />
        </span>
        <span>{label}<span className="sr-only">{state === 'done' ? ' confirmed' : state === 'current' ? ' current stage' : ' no update recorded'}</span></span>
      </li>;
    })}
  </ol>;
}
