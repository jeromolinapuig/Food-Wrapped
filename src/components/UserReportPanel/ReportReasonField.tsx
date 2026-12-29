import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { REPORT_REASONS, reportReasonKey, isReportReason, type ReportReason } from '../../lib/reportReasons';
import { SUPPORT_EMAIL } from '../../lib/legal';
import './UserReportPanel.css';

type Props = {
  reason: ReportReason | '';
  onChange: (reason: ReportReason | '') => void;
  disabled: boolean;
  autofocus?: boolean;
};

export function ReportReasonField({ reason, onChange, disabled, autofocus = false }: Readonly<Props>) {
  const { t } = useTranslation();
  const id = useId();
  return <>
    <div className="bw-field">
      <label htmlFor={id} className="bw-label">{t('legal.reportReason')}</label>
      <select id={id} className="bw-input" value={reason} onChange={event => {
        const value = event.target.value;
        onChange(isReportReason(value) ? value : '');
      }} disabled={disabled} autoFocus={autofocus} required>
        <option value="">{t('legal.reportSelectReason')}</option>
        {REPORT_REASONS.map(value => <option key={value} value={value}>{t(reportReasonKey(value))}</option>)}
      </select>
    </div>
    {reason === 'child_safety' && <SafetyReportContact />}
  </>;
}

export function SafetyReportContact() {
  const { t } = useTranslation();
  return <p className="bw-helper">{t('legal.childReportText')} <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>;
}
