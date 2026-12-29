import { type ReactNode, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { Browser } from '@capacitor/browser';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabaseClient';
import { unregisterCurrentPushSubscription } from '../../lib/pushNotifications';
import { COMMUNITY_TERMS_VERSION, SUPPORT_EMAIL, accountDeletionMailto, hasAcceptedCommunityTerms } from '../../lib/legal';
import { isNativeApp, PUBLIC_WEB_ORIGIN } from '../../lib/platform';
import { AppShell } from '../common/AppShell';
import { PageHeader } from '../common/PageHeader';
import { LoadingSpinner } from '../common/LoadingSpinner';
import './LegalPages.css';

function LegalLayout({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  const { t } = useTranslation();
  return (
    <AppShell>
      <PageHeader title={title} logoAlt="Burger Wrapped" />
      <main className="bw-main">
        <article className="bw-card bw-legal-card">
          {children}
          <nav className="bw-legal-nav" aria-label={t('legal.documents')}>
            <Link to="/">{t('common.home')}</Link>
            <Link to="/privacy">{t('legal.privacyTitle')}</Link>
            <Link to="/terms">{t('legal.termsTitle')}</Link>
            <Link to="/community-guidelines">{t('legal.guidelinesTitle')}</Link>
            <Link to="/delete-account">{t('legal.deleteTitle')}</Link>
          </nav>
        </article>
      </main>
    </AppShell>
  );
}

function LegalSection({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return <section><h2>{title}</h2><p>{children}</p></section>;
}

export function PrivacyPage() {
  const { t } = useTranslation();
  return (
    <LegalLayout title={t('legal.privacyTitle')}>
      <p>{t('legal.privacyIntro')}</p>
      <LegalSection title={t('legal.dataTitle')}>{t('legal.dataText')}</LegalSection>
      <LegalSection title={t('legal.purposeTitle')}>{t('legal.purposeText')}</LegalSection>
      <LegalSection title={t('legal.visibilityTitle')}>{t('legal.visibilityText')}</LegalSection>
      <LegalSection title={t('legal.providersTitle')}>{t('legal.providersText')}</LegalSection>
      <LegalSection title={t('legal.retentionTitle')}>{t('legal.retentionText')}</LegalSection>
      <section>
        <h2>{t('legal.rightsTitle')}</h2>
        <p>{t('legal.rightsText')} <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
        <Link className="bw-btn bw-btn-danger-outline" to="/delete-account">{t('legal.deleteTitle')}</Link>
      </section>
    </LegalLayout>
  );
}

export function DeleteAccountPage({ viewerId }: Readonly<{ viewerId?: string }> = {}) {
  const { t } = useTranslation();
  const [openError, setOpenError] = useState(false);
  const [opening, setOpening] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [requestBusy, setRequestBusy] = useState(false);
  const [requestStatus, setRequestStatus] = useState<'sent' | 'error' | null>(null);
  const requestDeletion = async () => {
    if (!viewerId || !confirmed || requestBusy) return;
    setRequestBusy(true); setRequestStatus(null);
    try {
      const result = await supabase.from('account_deletion_requests').insert({ user_id: viewerId });
      if (result.error && result.error.code !== '23505') throw result.error;
      setRequestStatus('sent');
    } catch { setRequestStatus('error'); }
    finally { setRequestBusy(false); }
  };
  const openWeb = async () => {
    setOpenError(false);
    setOpening(true);
    try {
      await Browser.open({ url: `${PUBLIC_WEB_ORIGIN}/delete-account` });
    } catch {
      setOpenError(true);
    } finally { setOpening(false); }
  };
  return (
    <LegalLayout title={t('legal.deleteTitle')}>
      <p>{t('legal.deleteIntro')}</p>
      <section>
        <h2>{t('legal.deleteStepsTitle')}</h2>
        <ol>
          <li>{t('legal.deleteStep1')} <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</li>
          <li>{t('legal.deleteStep2')}</li>
          <li>{t('legal.deleteStep3')}</li>
        </ol>
        <p>{t('legal.deleteNoPassword')}</p>
      </section>
      <section>
        <h2>{t('legal.deleteScopeTitle')}</h2>
        <p>{t('legal.deleteScopeText')}</p>
        <p>{t('legal.deleteTiming')}</p>
      </section>
      {viewerId && <section>
        <label><input type="checkbox" checked={confirmed} disabled={requestBusy || requestStatus === 'sent'}
          onChange={event => setConfirmed(event.target.checked)} /> {t('legal.deleteRequestConfirm')}</label>
        <button type="button" className="bw-btn bw-btn-danger-outline"
          disabled={!confirmed || requestBusy || requestStatus === 'sent'} onClick={() => void requestDeletion()}>
          {requestBusy ? <LoadingSpinner inline /> : t('legal.deleteRequestButton')}
        </button>
        {requestStatus === 'sent' && <p role="status">{t('legal.deleteRequestSent')}</p>}
        {requestStatus === 'error' && <p role="alert">{t('legal.deleteRequestError')}</p>}
      </section>}
      <div className="bw-legal-actions">
        {isNativeApp() ? (
          <button type="button" className="bw-btn bw-btn-primary" onClick={() => void openWeb()} disabled={opening}>
            {opening ? <LoadingSpinner inline label={t('common.loading')} /> : t('legal.openWebRequest')}
          </button>
        ) : (
          <a className="bw-btn bw-btn-primary" href={accountDeletionMailto(t('legal.deleteSubject'), t('legal.deleteEmailBody'))}>
            {t('legal.sendRequest')}
          </a>
        )}
        <p className="bw-helper">{t('legal.manualRequest')} <strong>{SUPPORT_EMAIL}</strong></p>
        {openError && <p role="alert" className="bw-legal-error">{t('legal.openError')} {PUBLIC_WEB_ORIGIN}/delete-account</p>}
      </div>
    </LegalLayout>
  );
}

export function TermsPage() {
  const { t } = useTranslation();
  return (
    <LegalLayout title={t('legal.termsTitle')}>
      <p>{t('legal.termsIntro')}</p>
      <LegalSection title={t('legal.accountTitle')}>{t('legal.accountText')}</LegalSection>
      <LegalSection title={t('legal.contentTitle')}>{t('legal.contentText')}</LegalSection>
      <LegalSection title={t('legal.moderationTitle')}>{t('legal.moderationText')}</LegalSection>
      <p>{t('legal.termsContact')} <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    </LegalLayout>
  );
}

export function CommunityGuidelinesPage() {
  const { t } = useTranslation();
  return (
    <LegalLayout title={t('legal.guidelinesTitle')}>
      <p>{t('legal.guidelinesIntro')}</p>
      <LegalSection title={t('legal.prohibitedTitle')}>{t('legal.prohibitedText')}</LegalSection>
      <LegalSection title={t('legal.childSafetyTitle')}>{t('legal.childSafetyText')}</LegalSection>
      <section>
        <h2>{t('legal.reportTitle')}</h2>
        <p>{t('legal.reportText')} <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
        <p>{t('legal.childReportText')}</p>
      </section>
      <LegalSection title={t('legal.actionsTitle')}>{t('legal.actionsText')}</LegalSection>
    </LegalLayout>
  );
}

// The acceptance records the version against the authenticated account. It is not an authorization claim.
export function CommunityConsent({ onAccepted }: Readonly<{ onAccepted: (user: User) => void }>) {
  const { t } = useTranslation();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const accept = async () => {
    if (!checked || busy) return;
    setBusy(true);
    setError(false);
    try {
      const { data, error: saveError } = await supabase.auth.updateUser({ data: {
        community_terms_version: COMMUNITY_TERMS_VERSION,
        community_terms_accepted_at: new Date().toISOString(),
      } });
      if (saveError || !data.user || !hasAcceptedCommunityTerms(data.user.user_metadata)) throw new Error('Terms not saved');
      onAccepted(data.user);
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  const signOut = async () => {
    setBusy(true);
    setError(false);
    try {
      await unregisterCurrentPushSubscription();
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
      if (signOutError) throw signOutError;
      sessionStorage.clear();
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  return (
    <LegalLayout title={t('legal.consentTitle')}>
      <p>{t('legal.consentText')}</p>
      <ul className="bw-legal-consent-links">
        <li><Link to="/terms">{t('legal.termsTitle')}</Link></li>
        <li><Link to="/community-guidelines">{t('legal.guidelinesTitle')}</Link></li>
        <li><Link to="/privacy">{t('legal.privacyTitle')}</Link></li>
      </ul>
      <label className="bw-legal-checkbox">
        <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} disabled={busy} />
        <span>{t('legal.consentLabel')}</span>
      </label>
      {error && <p role="alert" className="bw-legal-error">{t('legal.consentError')}</p>}
      <div className="bw-legal-actions">
        <button type="button" className="bw-btn bw-btn-primary" onClick={() => void accept()} disabled={!checked || busy}>
          {busy ? <LoadingSpinner inline label={t('common.loading')} /> : t('legal.accept')}
        </button>
        <button type="button" className="bw-btn bw-btn-ghost" disabled={busy} onClick={() => void signOut()}>{t('profile.signOut')}</button>
      </div>
    </LegalLayout>
  );
}
