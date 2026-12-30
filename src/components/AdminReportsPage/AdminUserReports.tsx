import { reportReasonKey, isReportReason } from '../../lib/reportReasons';
import { AdminMediaRemoveButton } from './AdminMediaRemoveButton';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { LoadingSpinner } from '../common/LoadingSpinner';

type UserReport = {
  id: string;
  reported_user_id: string;
  reporter_id: string;
  reason: string;
  details: string | null;
  created_at: string;
};

export function AdminUserReports() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [reports, setReports] = useState<UserReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [working, setWorking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const pendingReports = () => supabase.from('user_reports')
        .select('id, reported_user_id, reporter_id, reason, details, created_at')
        .eq('status', 'pending');
      // Query safety reports independently so they cannot be pushed out of the
      // review queue by the general report limit. Keep the oldest first.
      const [safety, general] = await Promise.all([
        pendingReports().eq('reason', 'child_safety').order('created_at', { ascending: true }).limit(50),
        pendingReports().neq('reason', 'child_safety').order('created_at', { ascending: true }).limit(50),
      ]);
      if (safety.error || general.error) throw safety.error || general.error;
      setReports([...(safety.data ?? []), ...(general.data ?? [])] as UserReport[]);
    } catch { setError(true); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timeout);
  }, [load]);

  const update = async (id: string, status: 'resolved' | 'dismissed') => {
    if (working) return;
    setWorking(true);
    setError(false);
    try {
      const { data, error: updateError } = await supabase.from('user_reports')
        .update({ status }).eq('id', id).eq('status', 'pending').select('id').maybeSingle();
      if (updateError || !data) throw new Error('Report status could not be verified');
      await load();
    } catch { setError(true); }
    finally { setWorking(false); }
  };

  return (
    <section className="bw-card" style={{ marginBottom: 12 }}>
      <h3 style={{ margin: '0 0 8px' }}>{t('legal.adminUserReports')}</h3>
      {error && <p role="alert">{t('legal.adminReportsError')}</p>}
      <button type="button" className="bw-btn bw-btn-ghost" onClick={() => void load()} disabled={loading || working}>{t('legal.adminRefresh')}</button>
      {loading ? <LoadingSpinner /> : !error && reports.length === 0 ? <p className="bw-helper">{t('legal.adminNoReports')}</p> : null}
      {!loading && reports.map(report => (
        <article className="bw-card" key={report.id} style={{ marginTop: 8, padding: 10, overflowWrap: 'anywhere' }}>
          <strong>{isReportReason(report.reason) ? t(reportReasonKey(report.reason)) : report.reason}</strong>
          {report.reason === 'child_safety' && <p className="bw-helper">{t('legal.childReportText')}</p>}
          <p className="bw-helper">{new Date(report.created_at).toLocaleString()}</p>
          <p>{t('legal.adminReportedUser')}: {report.reported_user_id}</p>
          <p>{t('legal.adminReporter')}: {report.reporter_id}</p>
          <AdminMediaRemoveButton kind="avatar" id={report.reported_user_id} />
          {report.details && <p>{t('legal.adminReportDetails')}: {report.details}</p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="bw-btn bw-btn-ghost" onClick={() => navigate(`/users/${report.reported_user_id}`, { state: { returnTo: '/admin/reports', adminView: true } })}>
              {t('legal.adminReviewProfile')}
            </button>
            <button type="button" className="bw-btn bw-btn-primary" disabled={working} onClick={() => void update(report.id, 'resolved')}>{t('legal.adminResolve')}</button>
            <button type="button" className="bw-btn bw-btn-ghost" disabled={working} onClick={() => void update(report.id, 'dismissed')}>{t('legal.adminDismiss')}</button>
          </div>
        </article>
      ))}
    </section>
  );
}
