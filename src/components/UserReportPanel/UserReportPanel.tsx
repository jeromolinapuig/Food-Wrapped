import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabaseClient';
import type { ReportOutcome, ReportReason } from '../../lib/reportReasons';
import { ReportDialog } from './ReportDialog';
import './UserReportPanel.css';

type ReportTarget = { reportedUserId: string; commentId?: never } | { commentId: string; reportedUserId: string };
type ReportProps = ReportTarget & { viewerId: string };

export function UserReportPanel({ reportedUserId, viewerId, commentId }: Readonly<ReportProps>) {
  const titleKey = commentId ? 'legal.reportComment' : 'legal.reportUser';
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!reportedUserId || !viewerId || reportedUserId === viewerId) return null;

  const submit = async (reason: ReportReason, details: string | null): Promise<ReportOutcome> => {
    // The reporter identity is derived from auth.uid() in the database, not the client.
    const { error } = await supabase.from(commentId ? 'comment_reports' : 'user_reports').insert({
      ...(commentId ? { comment_id: commentId } : { reported_user_id: reportedUserId }),
      reason,
      details,
    });
    if (error?.code === '23505') return 'duplicate';
    if (error) throw error;
    return 'success';
  };

  return (
    <div className="bw-user-report">
      <button type="button" className="bw-btn bw-btn-ghost" onClick={() => setOpen(true)}>{t(titleKey)}</button>
      <ReportDialog key={`${commentId ?? reportedUserId}:${viewerId}`} open={open} onClose={() => setOpen(false)} titleKey={titleKey} includeDetails onSubmit={submit} />
    </div>
  );
}
