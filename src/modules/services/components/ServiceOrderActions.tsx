import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CircleHelp, CircleX } from 'lucide-react';
import { getApiSession, type AuthenticatedRequestConfig } from '../../../api/client';
import { getServiceOrderActionHistory, getServiceOrderActionOptions, requestServiceOrderAction } from '../../../api/serviceOrdersApi';

type Kind = 'support' | 'cancel';
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]';
const control = `min-h-11 rounded-xl border border-[#cfe5d9] bg-white px-3 py-2 text-sm shadow-[inset_0_1px_2px_#0f3d2e0d] hover:border-[#a7e3c9] focus:border-[#34d399] disabled:opacity-50 motion-safe:transition-colors ${focus}`;
const button = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[linear-gradient(135deg,#effaf4,#dff5ea)] px-4 py-2 text-sm font-semibold text-[#065f46] ring-1 ring-inset ring-[#c8ebd8] hover:bg-[linear-gradient(135deg,#dff5ea,#cfeedf)] hover:ring-[#a7e3c9] disabled:cursor-not-allowed disabled:opacity-50 motion-safe:transition-[background-color,box-shadow] ${focus}`;
const warning = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2 text-sm font-semibold text-rose-800 shadow-[0_4px_12px_-8px_#e11d4866] hover:border-rose-300 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 motion-safe:transition-colors ${focus}`;

export default function ServiceOrderActions({ orderId, session, cancellationAvailable, refresh }: {
  orderId: number; session: number; cancellationAvailable: boolean; refresh: () => Promise<unknown>;
}) {
  const [kind, setKind] = useState<Kind | null>(null);
  const [option, setOption] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancellationSent, setCancellationSent] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error: boolean }>();
  const writing = useRef(false);
  const config = (signal?: AbortSignal): AuthenticatedRequestConfig => ({ authSession: session, requiresSession: true, signal });
  const options = useQuery({
    queryKey: ['service-order-action-options', session, kind], enabled: Boolean(kind),
    queryFn: ({ signal }) => getServiceOrderActionOptions(kind, config(signal)), retry: false, gcTime: 0,
  });
  const history = useQuery({
    queryKey: ['service-order-action-history', session, orderId, kind], enabled: Boolean(kind),
    queryFn: ({ signal }) => getServiceOrderActionHistory(kind, orderId, config(signal)), retry: false, gcTime: 0,
  });
  const cancellationReady = cancellationAvailable && !cancellationSent && history.isSuccess && history.data.length === 0;
  const canSend = Boolean(option) && !busy && options.isSuccess && (kind === 'support' || cancellationReady);

  function open(next: Kind) {
    setKind(next);
    setOption('');
    setDescription('');
    setNotice(undefined);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (writing.current || session !== getApiSession() || !kind || (kind === 'cancel' && !cancellationReady) ||
      !options.data?.some(({ id }) => id === Number(option))) return;
    writing.current = true;
    setBusy(true);
    setNotice(undefined);
    try {
      const message = await requestServiceOrderAction(kind, orderId, Number(option), description.trim(), config());
      if (session !== getApiSession()) return;
      if (kind === 'cancel') setCancellationSent(true);
      setKind(null);
      setNotice({ message: message || (kind === 'cancel' ? 'Cancellation request sent.' : 'Support request sent.'), error: false });
      await refresh();
    } catch (error) {
      const response = error as { response?: { data?: { message?: string } } };
      setNotice({ message: response.response?.data?.message || (error instanceof Error ? error.message : 'Could not send the request.'), error: true });
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  return <section className="space-y-3 border-t border-[#e3f1ea] pt-4" aria-label="Service order actions">
    <div className="flex flex-col flex-wrap gap-2 sm:flex-row">
      <button type="button" className={button} disabled={busy} aria-expanded={kind === 'support'} onClick={() => open('support')}><CircleHelp size={16} aria-hidden="true" /> Get order help</button>
      {cancellationAvailable && !cancellationSent && (
        <button type="button" className={warning} disabled={busy} aria-expanded={kind === 'cancel'} onClick={() => open('cancel')}><CircleX size={16} aria-hidden="true" /> Request cancellation</button>
      )}
    </div>
    {notice && <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'text-sm text-red-700' : 'text-sm text-gray-700'}>{notice.message}</p>}
    {kind && <form className={`space-y-3.5 rounded-2xl border p-4 sm:p-5 ${kind === 'cancel' ? 'border-rose-100 bg-[linear-gradient(135deg,#fffafb,#fff1f3)]' : 'border-[#c8ebd8] bg-[linear-gradient(135deg,#f7fcf9,#e3f5ec)]'}`} onSubmit={(event) => void submit(event)}>
      <h3 className="text-sm font-bold text-[#10241b]">{kind === 'support' ? 'Contact Service support' : 'Request service cancellation'}</h3>
      {history.isPending && <p role="status" className="text-sm">Loading previous requests…</p>}
      {history.isError && <p role="alert" className="text-sm">Request history is unavailable.{' '}
        <button type="button" className={button} onClick={() => void history.refetch()}>Retry history</button>
      </p>}
      {history.data?.length > 0 && <ul aria-label="Previous requests" className="space-y-1 text-sm">
        {history.data.map((entry, index) => <li key={index} className="rounded-lg border border-emerald-100 bg-white p-2">
          {entry?.issue_text || entry?.reason_text || 'Request on record'}
          {entry?.status && <span className="ml-2 text-gray-600">{entry.status.replaceAll('_', ' ')}</span>}
          {entry?.created_at && <span className="ml-2 text-xs text-gray-600">{entry.created_at}</span>}
        </li>)}
      </ul>}
      {options.isPending && <p role="status" className="text-sm">Loading request options…</p>}
      {options.isError && <p role="alert" className="text-sm">Request options are unavailable.{' '}
        <button type="button" className={button} onClick={() => void options.refetch()}>Retry options</button>
      </p>}
      {options.isSuccess && options.data.length === 0 && <p className="text-sm">The backend returned no request options.</p>}
      {options.isSuccess && options.data.length > 0 && <>
        <label className="block space-y-1 text-xs font-semibold">
          <span>{kind === 'support' ? 'Issue' : 'Cancellation reason'}</span>
          <select aria-label={kind === 'support' ? 'Issue' : 'Cancellation reason'} className={`block w-full ${control}`}
            required value={option} onChange={(event) => setOption(event.target.value)} disabled={busy}>
            <option value="">Select an option</option>
            {options.data.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-xs font-semibold">
          <span>Additional details <span className="font-normal">(optional)</span></span>
          <textarea className={`block w-full ${control}`} rows={2} value={description} onChange={(event) => setDescription(event.target.value)} disabled={busy} />
        </label>
      </>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={kind === 'cancel' ? warning : button} disabled={!canSend}>{busy ? 'Sending…' : 'Send request'}</button>
        <button type="button" className={control} disabled={busy} onClick={() => setKind(null)}>Close</button>
      </div>
    </form>}
  </section>;
}
