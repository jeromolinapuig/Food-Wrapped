import { useId, useRef, useState } from 'react';
import BlockOutlined from '@mui/icons-material/BlockOutlined';
import Dialog from '@mui/material/Dialog';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabaseClient';
import { LoadingSpinner } from '../common/LoadingSpinner';
import '../UserReportPanel/UserReportPanel.css';

export const USER_BLOCKS_CHANGED = 'bw-user-blocks-updated';

type BlockedUser = { blocked_user_id: string; label: string | null };

export function UserBlockPanel({ viewerId, targetId, label, onBlocked }: Readonly<{
  viewerId: string; targetId: string; label?: string | null; onBlocked: () => void;
}>) {
  const { t } = useTranslation();
  const dialogId = useId();
  const submitting = useRef(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!viewerId || viewerId === targetId) return null;
  const cancel = () => {
    if (submitting.current) return;
    setConfirm(false);
    setError(false);
  };
  const block = async () => {
    if (!confirm || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(false);
    try {
      const result = await supabase.from('user_blocks').insert({
        blocked_user_id: targetId, label: label?.trim().slice(0, 80) || null,
      });
      if (result.error && result.error.code !== '23505') throw result.error;
      window.dispatchEvent(new Event(USER_BLOCKS_CHANGED));
      setConfirm(false);
      onBlocked();
    } catch { setError(true); }
    finally { submitting.current = false; setBusy(false); }
  };
  return <div className="bw-profile-safety-action">
    <button type="button" className="bw-btn bw-btn-ghost bw-safety-button" aria-haspopup="dialog" onClick={() => setConfirm(true)}>
      <BlockOutlined aria-hidden="true" fontSize="small" />
      <span>{t('legal.blockUser')}</span>
    </button>
    <Dialog
      open={confirm}
      onClose={cancel}
      disableEscapeKeyDown={busy}
      aria-labelledby={`${dialogId}-title`}
      aria-describedby={`${dialogId}-description`}
      fullWidth
      maxWidth="xs"
      slotProps={{ paper: { className: 'bw-report-dialog-paper' } }}
    >
      <div className="bw-user-report-form">
        <h2 id={`${dialogId}-title`} className="bw-confirm-title">{t('legal.blockUser')}</h2>
        <p id={`${dialogId}-description`} className="bw-helper">{t('legal.blockExplanation')}</p>
        {error && <p className="bw-error-text" role="alert">{t('legal.blockError')}</p>}
        <div className="bw-user-report-actions">
          <button type="button" className="bw-btn bw-btn-ghost" autoFocus onClick={cancel} disabled={busy}>{t('common.cancel')}</button>
          <button type="button" className="bw-btn bw-btn-danger" onClick={() => void block()} disabled={busy}>
            {busy ? <LoadingSpinner inline label={t('common.loading')} /> : t('legal.blockConfirm')}
          </button>
        </div>
      </div>
    </Dialog>
  </div>;
}

export function BlockedUsers({ viewerId }: Readonly<{ viewerId: string }>) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<BlockedUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const load = async () => {
    setOpen(true); setBusy(true); setError(false);
    try {
      const result = await supabase.from('user_blocks').select('blocked_user_id,label')
        .eq('blocker_id', viewerId).order('created_at', { ascending: false });
      if (result.error) throw result.error;
      setItems((result.data ?? []) as BlockedUser[]);
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  const unblock = async (target: string) => {
    if (busy) return;
    setBusy(true); setError(false);
    try {
      const result = await supabase.from('user_blocks').delete()
        .eq('blocker_id', viewerId).eq('blocked_user_id', target).select('blocked_user_id').maybeSingle();
      if (result.error || !result.data) throw new Error('Unblock not confirmed');
      setItems(current => current.filter(item => item.blocked_user_id !== target));
      window.dispatchEvent(new Event(USER_BLOCKS_CHANGED));
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  return <section className="bw-card">
    <button type="button" className="bw-btn bw-btn-ghost" aria-expanded={open} disabled={busy}
      onClick={() => open ? setOpen(false) : void load()}>{t('legal.blockedUsers')}</button>
    {open && <>
      {busy && <LoadingSpinner inline />}
      {error && <p role="alert">{t('legal.blockError')}</p>}
      {!busy && !error && !items.length && <p className="bw-helper">{t('legal.noBlockedUsers')}</p>}
      {items.map(item => <article key={item.blocked_user_id} className="bw-card" style={{ marginTop: 8, overflowWrap: 'anywhere' }}>
        <p>{item.label || item.blocked_user_id}</p>
        <button type="button" className="bw-btn bw-btn-ghost" disabled={busy} onClick={() => void unblock(item.blocked_user_id)}>
          {t('legal.unblockUser')}
        </button>
      </article>)}
      <button type="button" className="bw-btn bw-btn-ghost" disabled={busy} onClick={() => void load()}>{t('legal.adminRefresh')}</button>
    </>}
  </section>;
}
