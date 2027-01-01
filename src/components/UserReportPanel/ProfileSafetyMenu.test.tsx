import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileSafetyMenu } from './ProfileSafetyMenu';

const { insert } = vi.hoisted(() => ({ insert: vi.fn() }));
vi.mock('../../lib/supabaseClient', () => ({ supabase: { from: (table: string) => ({ insert: (row: unknown) => insert(table, row) }) } }));
vi.mock('../../lib/userBlockEvents', () => ({ notifyUserBlocksChanged: vi.fn() }));

describe('ProfileSafetyMenu', () => {
  beforeEach(() => insert.mockReset());

  it('opens the report dialog from the menu, submits and preserves the snackbar', async () => {
    insert.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<ProfileSafetyMenu viewerId="me" targetId="other" onBlocked={vi.fn()} />);
    const trigger = screen.getByRole('button', { name: 'legal.profileOptions' });
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
    await user.click(trigger);
    await user.click(screen.getByRole('menuitem', { name: 'legal.reportUser' }));
    expect(await screen.findByRole('dialog', { name: 'legal.reportUser' })).toBeVisible();
    await user.selectOptions(screen.getByLabelText('legal.reportReason'), 'spam');
    await user.click(screen.getByRole('button', { name: 'legal.reportSend' }));
    expect(await screen.findByRole('status')).toHaveTextContent('legal.reportStatus_success');
    expect(insert).toHaveBeenCalledWith('user_reports', { reported_user_id: 'other', reason: 'spam', details: null });
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('keeps blocking behind a confirmation, supports cancellation and only writes after confirming', async () => {
    insert.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    const onBlocked = vi.fn();
    render(<ProfileSafetyMenu viewerId="me" targetId="other" label="Someone" onBlocked={onBlocked} />);
    const trigger = screen.getByRole('button', { name: 'legal.profileOptions' });
    const openBlock = async () => {
      await user.click(trigger);
      await user.click(screen.getByRole('menuitem', { name: 'legal.blockUser' }));
      await screen.findByRole('dialog', { name: 'legal.blockUser' });
    };
    await openBlock();
    expect(insert).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'common.cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(insert).not.toHaveBeenCalled();
    await openBlock();
    await user.click(screen.getByRole('button', { name: 'legal.blockConfirm' }));
    expect(insert).toHaveBeenCalledWith('user_blocks', { blocked_user_id: 'other', label: 'Someone' });
    expect(onBlocked).toHaveBeenCalledOnce();
  });

  it('does not render a menu for self or guest', () => {
    const { rerender } = render(<ProfileSafetyMenu viewerId="me" targetId="me" onBlocked={vi.fn()} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    rerender(<ProfileSafetyMenu viewerId="" targetId="other" onBlocked={vi.fn()} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
