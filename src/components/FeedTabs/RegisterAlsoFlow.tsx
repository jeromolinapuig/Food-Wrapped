import { useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, ThemeProvider } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { AddEntryModal } from '../AddEntryModal/AddEntryModal';
import type { RegistrationSeed } from '../AddEntryModal/registrationSeed';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { createAppTheme } from '../../theme';
import { loadRegistrationSeed } from './loadRegistrationSeed';

type Props = {
  entryId: string;
  session: Session;
  theme: 'light' | 'dark';
  onClose: () => void;
  onSaved: () => void;
};

export function RegisterAlsoFlow({ entryId, session, theme, onClose, onSaved }: Readonly<Props>) {
  const { t } = useTranslation();
  const { muiTheme } = useMemo(() => createAppTheme(theme), [theme]);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<RegistrationSeed | 'error' | 'unavailable' | null>(null);
  const viewerId = session.user.id;

  useEffect(() => {
    let active = true;
    void loadRegistrationSeed(entryId, viewerId)
      .then(seed => { if (active) setResult(seed ?? 'unavailable'); })
      .catch(() => { if (active) setResult('error'); });
    return () => { active = false; };
  }, [entryId, viewerId, attempt]);

  if (result && typeof result !== 'string') {
    return <AddEntryModal open mode="create" session={session} theme={theme}
      initialRegistration={result} onSaved={onSaved} onClose={onClose} />;
  }

  return <ThemeProvider theme={muiTheme}>
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="bw-register-also-title">
      <DialogTitle id="bw-register-also-title">{t('feed.registerAlso')}</DialogTitle>
      <DialogContent>
        {result === null ? <LoadingSpinner label={t('common.loading')} /> :
          <p role="alert">{t(result === 'error' ? 'feed.registerAlsoError' : 'feed.registerAlsoUnavailable')}</p>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
        {result === 'error' && <Button variant="contained" onClick={() => { setResult(null); setAttempt(value => value + 1); }}>
          {t('feed.registerAlsoRetry')}
        </Button>}
      </DialogActions>
    </Dialog>
  </ThemeProvider>;
}
