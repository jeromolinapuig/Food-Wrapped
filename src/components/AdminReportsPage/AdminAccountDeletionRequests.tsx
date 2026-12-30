import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabaseClient';
import { LoadingSpinner } from '../common/LoadingSpinner';

type Request = { user_id: string; requested_at: string };
export function AdminAccountDeletionRequests() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Request[]>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const load = async () => {
    setOpen(true); setBusy(true); setError(false);
    try {
      const result = await supabase.from('account_deletion_requests').select('user_id,requested_at')
        .order('requested_at', { ascending: true }).limit(50);
      if (result.error) throw result.error;
      setItems((result.data ?? []) as Request[]);
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  const fulfill = async (id: string) => {
    if (busy || confirm !== id) return;
    setBusy(true); setError(false); setDone(false);
    try {
      const { data, error } = await supabase.functions.invoke('fulfill-account-deletion', {
        body: { userId: id, confirm: 'VERIFIED_ACCOUNT_DELETION' },
      });
      if (error || data?.deleted !== true) throw new Error('Deletion not verified');
      setItems(current => current.filter(item => item.user_id !== id));
      setConfirm(null); setDone(true);
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  return <section className="bw-card">
    <button type="button" className="bw-btn bw-btn-ghost" aria-expanded={open} disabled={busy}
      onClick={() => open ? setOpen(false) : void load()}>{t('legal.deletionRequests')}</button>
    {open && <>
      {busy && <LoadingSpinner inline />}
      {error && <p role="alert">{t('legal.deletionAdminError')}</p>}
      {done && <p role="status">{t('legal.deletionAdminDone')}</p>}
      {!busy && !error && !items.length && <p className="bw-helper">{t('legal.adminNoReports')}</p>}
      {items.map(item => <article key={item.user_id} className="bw-card" style={{ overflowWrap: 'anywhere', marginTop: 8 }}>
        <p>{item.user_id}</p><p className="bw-helper">{new Date(item.requested_at).toLocaleString()}</p>
        {confirm !== item.user_id ? <button type="button" className="bw-btn bw-btn-danger-outline" disabled={busy}
          onClick={() => setConfirm(item.user_id)}>{t('legal.reviewDeletion')}</button> : <>
          <p>{t('legal.confirmDeletionAdmin')}</p>
          <button type="button" className="bw-btn bw-btn-ghost" disabled={busy} onClick={() => setConfirm(null)}>{t('common.cancel')}</button>
          <button type="button" className="bw-btn bw-btn-danger" disabled={busy} onClick={() => void fulfill(item.user_id)}>{t('legal.executeDeletion')}</button>
        </>}
      </article>)}
      <button type="button" className="bw-btn bw-btn-ghost" disabled={busy} onClick={() => void load()}>{t('legal.adminRefresh')}</button>
    </>}
  </section>;
}
