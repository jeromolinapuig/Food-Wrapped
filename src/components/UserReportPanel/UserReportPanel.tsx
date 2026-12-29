import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabaseClient';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { reportStatusKey, type ReportReason } from '../../lib/reportReasons';
import { ReportReasonField, SafetyReportContact } from './ReportReasonField';
import './UserReportPanel.css';

type ReportTarget = { reportedUserId: string; commentId?: never } | { commentId: string; reportedUserId: string };
type ReportProps = ReportTarget & { viewerId: string };

export function UserReportPanel({ reportedUserId, viewerId, commentId }: Readonly<ReportProps>) {
  const titleKey = commentId ? 'legal.reportComment' : 'legal.reportUser';
  const { t } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'success' | 'duplicate' | 'error' | null>(null);
  if (!reportedUserId || !viewerId || reportedUserId === viewerId) return null;

  const submit = async () => {
    if (!reason || busy) return;
    setBusy(true);
    setStatus(null);
    try {
      // The reporter identity is derived from auth.uid() in the database, not the client.
      const { error } = await supabase.from(commentId ? 'comment_reports' : 'user_reports').insert({
        ...(commentId ? { comment_id: commentId } : { reported_user_id: reportedUserId }),
        reason,
        details: details.trim() || null,
      });
      if (error?.code === '23505') {
        setStatus('duplicate');
        setOpen(false);
        return;
      }
      if (error) throw error;
      setStatus('success');
      setOpen(false);
      setReason('');
      setDetails('');
    } catch {
      setStatus('error');
    } finally { setBusy(false); }
  };

  return (
    <div className="bw-user-report">
      {status === 'success' || status === 'duplicate' ? (
        <div>
          <p role="status">{t(reportStatusKey(status))}</p>
          {status === 'duplicate' && reason === 'child_safety' && (
            <SafetyReportContact />
          )}
          <button type="button" className="bw-btn bw-btn-ghost" onClick={() => {
            setStatus(null); setReason(''); setDetails(''); setOpen(true);
          }}>{t(titleKey)}</button>
        </div>
      ) : !open ? (
        <button type="button" className="bw-btn bw-btn-ghost" onClick={() => setOpen(true)}>
          {t(titleKey)}
        </button>
      ) : (
        <form className="bw-user-report-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <h3>{t(titleKey)}</h3>
          <ReportReasonField reason={reason} onChange={setReason} disabled={busy} />
          <div className="bw-field">
            <label htmlFor={`${id}-details`} className="bw-label">{t('legal.reportDetails')}</label>
            <textarea id={`${id}-details`} className="bw-textarea" value={details} onChange={(event) => setDetails(event.target.value)} maxLength={500} disabled={busy} rows={3} />
          </div>
          {status === 'error' && <p role="alert">{t(reportStatusKey('error'))}</p>}
          <div className="bw-user-report-actions">
            <button type="button" className="bw-btn bw-btn-ghost" disabled={busy} onClick={() => { setOpen(false); setStatus(null); }}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="bw-btn bw-btn-primary" disabled={busy || !reason}>
              {busy ? <LoadingSpinner inline label={t('common.loading')} /> : t('legal.reportSend')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
