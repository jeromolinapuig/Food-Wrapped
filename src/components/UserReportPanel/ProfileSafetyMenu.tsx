import { useId, useRef, useState } from 'react';
import { IconButton, ListItemIcon, ListItemText, Menu, MenuItem } from '@mui/material';
import MoreHoriz from '@mui/icons-material/MoreHoriz';
import FlagOutlined from '@mui/icons-material/FlagOutlined';
import BlockOutlined from '@mui/icons-material/BlockOutlined';
import { useTranslation } from 'react-i18next';
import { UserReportPanel } from './UserReportPanel';
import { UserBlockPanel } from '../UserBlockPanel/UserBlockPanel';
import './UserReportPanel.css';

type Action = 'report' | 'block';

export function ProfileSafetyMenu({ viewerId, targetId, label, onBlocked }: Readonly<{
  viewerId: string; targetId: string; label?: string | null; onBlocked: () => void;
}>) {
  const { t } = useTranslation();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const pendingAction = useRef<Action | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [dialog, setDialog] = useState<Action | null>(null);
  if (!viewerId || !targetId || viewerId === targetId) return null;

  const select = (action: Action) => {
    pendingAction.current = action;
    setAnchor(null);
  };
  const closeDialog = () => setDialog(null);

  return <>
    <IconButton ref={trigger} id={`${id}-trigger`} className="bw-icon-button bw-profile-menu-trigger"
      aria-label={t('legal.profileOptions')} aria-haspopup="menu" aria-controls={anchor ? id : undefined}
      aria-expanded={Boolean(anchor)} onClick={event => setAnchor(event.currentTarget)}>
      <MoreHoriz fontSize="small" />
    </IconButton>
    <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{
        paper: { className: 'bw-profile-menu-paper' },
        list: { id, 'aria-labelledby': `${id}-trigger` },
        transition: { onExited: () => {
          // Restore focus to the trigger before opening a second modal.
          trigger.current?.focus();
          if (pendingAction.current) {
            setDialog(pendingAction.current);
            pendingAction.current = null;
          }
        } },
      }}>
      <MenuItem onClick={() => select('report')}>
        <ListItemIcon><FlagOutlined fontSize="small" /></ListItemIcon>
        <ListItemText>{t('legal.reportUser')}</ListItemText>
      </MenuItem>
      <MenuItem className="bw-profile-menu-block" onClick={() => select('block')}>
        <ListItemIcon><BlockOutlined fontSize="small" /></ListItemIcon>
        <ListItemText>{t('legal.blockUser')}</ListItemText>
      </MenuItem>
    </Menu>
    <UserReportPanel viewerId={viewerId} reportedUserId={targetId} dialogControl={{ open: dialog === 'report', onClose: closeDialog }} />
    <UserBlockPanel viewerId={viewerId} targetId={targetId} label={label} onBlocked={onBlocked}
      dialogControl={{ open: dialog === 'block', onClose: closeDialog }} />
  </>;
}
