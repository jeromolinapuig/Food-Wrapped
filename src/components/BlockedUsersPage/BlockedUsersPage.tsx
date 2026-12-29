import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import BlockOutlined from '@mui/icons-material/BlockOutlined';
import { supabase } from '../../lib/supabaseClient';
import { notifyUserBlocksChanged } from '../../lib/userBlockEvents';
import { AppShell } from '../common/AppShell';
import { PageHeader } from '../common/PageHeader';
import { BackButton } from '../common/BackButton';
import { Avatar } from '../common/Avatar';
import { LoadingSpinner } from '../common/LoadingSpinner';
import '../../styles/layout.css';
import '../../styles/shared.css';
import './BlockedUsersPage.css';

type BlockedUser = { blocked_user_id: string; label: string | null };

export function BlockedUsersPage({ viewerId }: Readonly<{ viewerId: string }>) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [items, setItems] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const submitting = useRef(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data, error } = await supabase.from('user_blocks').select('blocked_user_id,label')
          .eq('blocker_id', viewerId).order('created_at', { ascending: false });
        if (error) throw error;
        if (active) setItems((data ?? []) as BlockedUser[]);
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [viewerId, refresh]);

  const retry = () => {
    setLoading(true);
    setLoadError(false);
    setRefresh(value => value + 1);
  };

  const unblock = async (target: string) => {
    if (submitting.current) return;
    submitting.current = true;
    setBusyId(target);
    setActionError(false);
    try {
      const result = await supabase.from('user_blocks').delete()
        .eq('blocker_id', viewerId).eq('blocked_user_id', target).select('blocked_user_id').maybeSingle();
      if (result.error || !result.data) throw new Error('Unblock not confirmed');
      setItems(current => current.filter(item => item.blocked_user_id !== target));
      notifyUserBlocksChanged('unblocked');
    } catch {
      setActionError(true);
    } finally {
      submitting.current = false;
      setBusyId(null);
    }
  };

  return (
    <AppShell>
      <PageHeader
        title={t('legal.blockedUsers')}
        subtitle={t('legal.blockedUsersDescription')}
        leading={<BackButton onClick={() => navigate('/profile/settings')} ariaLabel={t('common.back')} />}
      />
      <main className="bw-main">
        <section className="bw-blocked-users" aria-busy={loading}>
          {loading ? (
            <div className="bw-card bw-blocked-users-state"><LoadingSpinner label={t('common.loading')} /></div>
          ) : loadError ? (
            <div className="bw-card bw-blocked-users-state">
              <p className="bw-error-text" role="alert">{t('legal.blockError')}</p>
              <button type="button" className="bw-btn bw-btn-ghost" onClick={retry}>{t('legal.adminRefresh')}</button>
            </div>
          ) : items.length === 0 ? (
            <div className="bw-card bw-blocked-users-state">
              <span className="bw-blocked-users-empty-icon"><BlockOutlined aria-hidden="true" /></span>
              <p>{t('legal.noBlockedUsers')}</p>
            </div>
          ) : (
            <>
              {actionError && <p className="bw-error-text" role="alert">{t('legal.blockError')}</p>}
              <ul className="bw-card bw-blocked-users-list">
                {items.map(item => {
                  const name = item.label?.trim() || t('legal.blockedUnknownUser');
                  const initial = item.label?.trim().replace(/^@/, '').charAt(0).toUpperCase() || '?';
                  const labelId = `blocked-user-${item.blocked_user_id}`;
                  return (
                    <li key={item.blocked_user_id} className="bw-blocked-user-row">
                      <span className="bw-blocked-user-avatar" aria-hidden="true"><Avatar initial={initial} /></span>
                      <span className="bw-blocked-user-name" id={labelId}>{name}</span>
                      <button
                        type="button"
                        className="bw-btn bw-btn-ghost bw-blocked-user-unblock"
                        aria-describedby={labelId}
                        disabled={busyId !== null}
                        onClick={() => void unblock(item.blocked_user_id)}
                      >
                        {busyId === item.blocked_user_id ? <LoadingSpinner inline label={t('common.loading')} /> : t('legal.unblockUser')}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      </main>
    </AppShell>
  );
}
