import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabaseClient';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { SUPPORT_EMAIL } from '../../lib/legal';
import './UserReportPanel.css';

const REASONS = ['harassment', 'spam', 'illegal', 'child_safety', 'other'] as const;
type Reason = typeof REASONS[number];

type ReportTarget = { reportedUserId: string; commentId?: never } | { commentId: string; reportedUserId: string };
type ReportProps = ReportTarget & { viewerId: string };

export function UserReportPanel({ reportedUserId, viewerId, commentId }: Readonly<ReportProps>) {
  const titleKey = commentId ? 'legal.reportComment' : 'legal.reportUser';
  const { t } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Reason | ''>('');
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
          <p role="status">{t(`legal.reportUserStatus.${status}`)}</p>
          {status === 'duplicate' && reason === 'child_safety' && (
            <p className="bw-helper">{t('legal.childReportText')} <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>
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
          <div className="bw-field">
            <label htmlFor={`${id}-reason`} className="bw-label">{t('legal.reportReason')}</label>
            <select id={`${id}-reason`} className="bw-input" value={reason} onChange={(event) => setReason(event.target.value as Reason | '')} disabled={busy} required>
              <option value="">{t('legal.reportSelectReason')}</option>
              {REASONS.map(value => <option key={value} value={value}>{t(`legal.reportReason.${value}`)}</option>)}
            </select>
          </div>
          {reason === 'child_safety' && (
            <p className="bw-helper">{t('legal.childReportText')} <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>
          )}
          <div className="bw-field">
            <label htmlFor={`${id}-details`} className="bw-label">{t('legal.reportDetails')}</label>
            <textarea id={`${id}-details`} className="bw-textarea" value={details} onChange={(event) => setDetails(event.target.value)} maxLength={500} disabled={busy} rows={3} />
          </div>
          {status === 'error' && <p role="alert">{t('legal.reportUserStatus.error')}</p>}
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
