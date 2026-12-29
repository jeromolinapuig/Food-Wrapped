export const REPORT_REASONS = ['harassment', 'spam', 'illegal', 'child_safety', 'other'] as const;
export type ReportReason = typeof REPORT_REASONS[number];
export type ReportOutcome = 'success' | 'duplicate';
export const isReportReason = (value: string | null): value is ReportReason =>
  REPORT_REASONS.some(reason => reason === value);

// The app uses '.' as the namespace separator and keySeparator=false.
// Keys inside a namespace must not contain additional dots.
export const reportReasonKey = (reason: ReportReason) => `legal.reportReason_${reason}`;
export const reportStatusKey = (status: ReportOutcome | 'error') => `legal.reportStatus_${status}`;
