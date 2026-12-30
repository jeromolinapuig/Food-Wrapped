import { useTranslation } from 'react-i18next';
import { reportReasonKey, isReportReason } from '../../lib/reportReasons';
import { AdminCommentReports } from './AdminCommentReports';
import { AdminAccountDeletionRequests } from './AdminAccountDeletionRequests';
import { AdminMediaRemoveButton } from './AdminMediaRemoveButton';
import { AdminUserReports } from './AdminUserReports';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { AppShell } from '../common/AppShell';
import { PageHeader } from '../common/PageHeader';
import '../../styles/layout.css';
import '../../styles/shared.css';

type AdminReportsPageProps = {
  session: Session;
};

type PendingReport = {
  id: string;
  entryId: string;
  reason: string | null;
  reporterId: string;
  createdAt: string | null;
};

export function AdminReportsPage({ session }: Readonly<AdminReportsPageProps>) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [reports, setReports] = useState<PendingReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState(false);

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    setReportsError(false);
    const pending = () => supabase.from('entry_reports')
      .select('id, entry_id, reporter_id, reason, created_at, status').eq('status', 'pending');
    const [safety, general] = await Promise.all([
      pending().eq('reason', 'child_safety').order('created_at', { ascending: true }).limit(50),
      pending().or('reason.neq.child_safety,reason.is.null').order('created_at', { ascending: false }).limit(50),
    ]);
    if (safety.error || general.error) { setReportsError(true); setReportsLoading(false); return; }
    const data = [...(safety.data ?? []), ...(general.data ?? [])];
    const mapped = ((data ?? []) as {
      id: string;
      entry_id: string;
      reporter_id: string;
      reason: string | null;
      created_at: string | null;
    }[]).map((row) => ({
      id: row.id,
      entryId: row.entry_id,
      reporterId: row.reporter_id,
      reason: row.reason,
      createdAt: row.created_at,
    }));

    setReports(mapped);
    setReportsLoading(false);
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadReports();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [loadReports]);

  const handleReportStatus = async (reportId: string, status: 'resolved' | 'dismissed') => {
    const { data, error } = await supabase
      .from('entry_reports')
      .update({
        status,
        resolved_at: new Date().toISOString(),
        resolved_by: session.user.id,
      })
      .eq('id', reportId).eq('status', 'pending').select('id').maybeSingle();
    if (error || !data) { setReportsError(true); return; }

    await loadReports();
  };

  return (
    <AppShell>
      <PageHeader
        title="Admin · Reportes"
        subtitle="Moderacion por reportes de usuarios"
      />

      <main className="bw-main">
        <section className="bw-card" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: '0 0 8px' }}>Reportes pendientes</h3>
          {reportsLoading && <LoadingSpinner />}
          {reportsError && <p role="alert">No se pudo completar la operación. Reintenta.</p>}
          {!reportsLoading && !reportsError && reports.length === 0 && <p className="bw-helper">No hay reportes pendientes.</p>}
          {!reportsLoading && reports.length > 0 && (
            <div style={{ display: 'grid', gap: 8 }}>
              {reports.map((report) => (
                <div key={report.id} className="bw-card" style={{ padding: 10 }}>
                  <div style={{ fontSize: 13, marginBottom: 6 }}>
                    {isReportReason(report.reason) ? t(reportReasonKey(report.reason)) : report.reason || 'Sin motivo'} · {report.createdAt ? new Date(report.createdAt).toLocaleString() : 'sin fecha'}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="bw-btn bw-btn-ghost"
                      onClick={() => navigate(`/posts/${report.entryId}`, { state: { returnTo: '/admin/reports' } })}
                    >
                      Ver post
                    </button>
                    <button
                      type="button"
                      className="bw-btn bw-btn-primary"
                      onClick={() => void handleReportStatus(report.id, 'resolved')}
                    >
                      Resolver
                    </button>
                    <button
                      type="button"
                      className="bw-btn bw-btn-ghost"
                      onClick={() => void handleReportStatus(report.id, 'dismissed')}
                    >
                      Descartar
                    </button>
                  </div>
                  <AdminMediaRemoveButton kind="entry" id={report.entryId} />
                </div>
              ))}
            </div>
          )}
        </section>
        <AdminCommentReports />
        <AdminUserReports />
        <AdminAccountDeletionRequests />
      </main>
    </AppShell>
  );
}
