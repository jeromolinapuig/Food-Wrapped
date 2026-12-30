import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabaseClient';
import { LoadingSpinner } from '../common/LoadingSpinner';

export async function removeModeratedMedia(kind: 'entry' | 'avatar', id: string) {
  const { data, error } = await supabase.functions.invoke('moderate-media', { body: { kind, id } });
  if (error || data?.removed !== true) throw new Error('Moderation removal not verified');
}

export function AdminMediaRemoveButton({ kind, id }: Readonly<{ kind: 'entry' | 'avatar'; id: string }>) {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'success' | 'error' | null>(null);
  const remove = async () => {
    if (busy) return;
    setBusy(true); setStatus(null);
    try { await removeModeratedMedia(kind, id); setStatus('success'); setConfirm(false); }
    catch { setStatus('error'); }
    finally { setBusy(false); }
  };
  return <div>
    {!confirm && <button type="button" className="bw-btn bw-btn-danger-outline" onClick={() => setConfirm(true)}>
      {t(kind === 'entry' ? 'legal.removeEntryMedia' : 'legal.removeAvatar')}
    </button>}
    {confirm && <>
      <p className="bw-helper">{t('legal.removeMediaConfirm')}</p>
      <button type="button" className="bw-btn bw-btn-ghost" disabled={busy} onClick={() => setConfirm(false)}>{t('common.cancel')}</button>
      <button type="button" className="bw-btn bw-btn-danger" disabled={busy} onClick={() => void remove()}>
        {busy ? <LoadingSpinner inline /> : t('legal.removeMediaAction')}
      </button>
    </>}
    {status === 'success' && <p role="status">{t('legal.mediaRemoved')}</p>}
    {status === 'error' && <p role="alert">{t('legal.mediaRemoveError')}</p>}
  </div>;
}
