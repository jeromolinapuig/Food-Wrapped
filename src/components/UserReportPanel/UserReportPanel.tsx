import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import FlagOutlined from '@mui/icons-material/FlagOutlined';
import { supabase } from '../../lib/supabaseClient';
import type { ReportOutcome, ReportReason } from '../../lib/reportReasons';
import { ReportDialog } from './ReportDialog';
import './UserReportPanel.css';

type ReportTarget = { reportedUserId: string; commentId?: never } | { commentId: string; reportedUserId: string };
type ReportProps = ReportTarget & { viewerId: string; dialogControl?: { open: boolean; onClose: () => void } };

export function UserReportPanel({ reportedUserId, viewerId, commentId, dialogControl }: Readonly<ReportProps>) {
  const titleKey = commentId ? 'legal.reportComment' : 'legal.reportUser';
  const { t } = useTranslation();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = dialogControl?.open ?? internalOpen;
  const close = () => { if (dialogControl) dialogControl.onClose(); else setInternalOpen(false); };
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
    <>
      {!dialogControl && <div className={commentId ? 'bw-comment-report' : 'bw-profile-safety-action'}>
      <button type="button" className="bw-btn bw-btn-ghost bw-safety-button" aria-haspopup="dialog" onClick={() => setInternalOpen(true)}>
        <FlagOutlined aria-hidden="true" fontSize="small" />
        <span>{t(titleKey)}</span>
      </button></div>}
      <ReportDialog key={`${commentId ?? reportedUserId}:${viewerId}`} open={open} onClose={close} titleKey={titleKey} includeDetails onSubmit={submit} />
    </>
  );
}
