import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import Dialog from '@mui/material/Dialog';
import Snackbar from '@mui/material/Snackbar';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { reportStatusKey, type ReportOutcome, type ReportReason } from '../../lib/reportReasons';
import { ReportReasonField, SafetyReportContact } from './ReportReasonField';
import './UserReportPanel.css';

type ReportDialogProps = {
  open: boolean;
  onClose: () => void;
  titleKey: 'legal.reportPost' | 'legal.reportUser' | 'legal.reportComment';
  includeDetails?: boolean;
  onSubmit: (reason: ReportReason, details: string | null) => Promise<ReportOutcome>;
};

type ReportNotice = { outcome: ReportOutcome; showSafetyContact: boolean };

export function ReportDialog({ open, onClose, titleKey, includeDetails = false, onSubmit }: Readonly<ReportDialogProps>) {
  const { t } = useTranslation();
  const id = useId();
  const submitting = useRef(false);
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<ReportNotice | null>(null);
  const [dialogExited, setDialogExited] = useState(!open);

  const reset = () => { setReason(''); setDetails(''); setError(false); };
  const cancel = () => {
    if (submitting.current) return;
    reset();
    setNotice(null);
    onClose();
  };

  const submit = async () => {
    if (!open || !reason || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(false);
    setNotice(null);
    try {
      const outcome = await onSubmit(reason, includeDetails ? details.trim() || null : null);
      setNotice({ outcome, showSafetyContact: outcome === 'duplicate' && reason === 'child_safety' });
      reset();
      onClose();
    } catch {
      // Keep the selected reason and details so a failed submission can be retried.
      setError(true);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return <>
    <Dialog
      open={open}
      onClose={cancel}
      disableEscapeKeyDown={busy}
      onTransitionEnter={() => setDialogExited(false)}
      onTransitionExited={() => setDialogExited(true)}
      aria-labelledby={`${id}-title`}
      fullWidth
      maxWidth="xs"
      slotProps={{ paper: { className: 'bw-report-dialog-paper' } }}
    >
      <form className="bw-user-report-form" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <h2 id={`${id}-title`} className="bw-confirm-title">{t(titleKey)}</h2>
        <ReportReasonField reason={reason} onChange={setReason} disabled={busy} autofocus />
        {includeDetails && <div className="bw-field">
          <label htmlFor={`${id}-details`} className="bw-label">{t('legal.reportDetails')}</label>
          <textarea id={`${id}-details`} className="bw-textarea" value={details} onChange={event => setDetails(event.target.value)} maxLength={500} disabled={busy} rows={3} />
        </div>}
        {error && <p className="bw-error-text" role="alert">{t(reportStatusKey('error'))}</p>}
        <div className="bw-user-report-actions">
          <button type="button" className="bw-btn bw-btn-ghost" disabled={busy} onClick={cancel}>{t('common.cancel')}</button>
          <button type="submit" className="bw-btn bw-btn-primary" disabled={busy || !reason}>
            {busy ? <LoadingSpinner inline label={t('common.loading')} /> : t('legal.reportSend')}
          </button>
        </div>
      </form>
    </Dialog>
    {notice && !open && dialogExited && createPortal(
      <Snackbar
        open
        autoHideDuration={notice.showSafetyContact ? null : 5000}
        onClose={(_event, closeReason) => { if (closeReason !== 'clickaway') setNotice(null); }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ '&.MuiSnackbar-root': { bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))', '@media (min-width: 900px)': { bottom: 24 } } }}
      >
        <div className="bw-report-snackbar" role="status" aria-live="polite">
          <div>
            <span>{t(reportStatusKey(notice.outcome))}</span>
            {notice.showSafetyContact && <SafetyReportContact />}
          </div>
          <button type="button" className="bw-btn bw-btn-ghost" onClick={() => setNotice(null)}>{t('common.close')}</button>
        </div>
      </Snackbar>, document.body
    )}
  </>;
}
