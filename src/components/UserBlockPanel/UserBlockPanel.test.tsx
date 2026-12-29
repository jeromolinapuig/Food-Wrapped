import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserBlockPanel, BlockedUsers } from './UserBlockPanel';
const { from, insert, order, maybeSingle } = vi.hoisted(() => ({ from: vi.fn(), insert: vi.fn(), order: vi.fn(), maybeSingle: vi.fn() }));
vi.mock('../../lib/supabaseClient', () => ({ supabase: { from } }));
beforeEach(() => {
  vi.clearAllMocks();
  from.mockReturnValue({
    insert,
    select: () => ({ eq: () => ({ order }) }),
    delete: () => ({ eq: () => ({ eq: () => ({ select: () => ({ maybeSingle }) }) }) }),
  });
});
describe('user block interface', () => {
  it('only submits after explicit confirmation and signals a refresh', async () => {
    insert.mockResolvedValue({ error: null });
    const callback = vi.fn(), refreshed = vi.fn();
    window.addEventListener('bw-user-blocks-updated', refreshed);
    try {
      render(<UserBlockPanel viewerId="owner" targetId="target" label="Someone" onBlocked={callback} />);
      const trigger = screen.getByRole('button', { name: 'legal.blockUser' });
      expect(trigger).toHaveClass('bw-safety-button');
      expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
      fireEvent.click(trigger);
      expect(screen.getByRole('dialog', { name: 'legal.blockUser' })).toHaveTextContent('legal.blockExplanation');
      expect(insert).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'legal.blockConfirm' }));
      await waitFor(() => expect(callback).toHaveBeenCalled());
      expect(insert).toHaveBeenCalledWith({ blocked_user_id: 'target', label: 'Someone' });
      expect(refreshed).toHaveBeenCalledTimes(1);
      expect(refreshed.mock.calls[0][0].detail).toBe('blocked');
    } finally { window.removeEventListener('bw-user-blocks-updated', refreshed); }
  });
  it('confirms an existing block without pretending there is a new write', async () => {
    insert.mockResolvedValue({ error: { code: '23505' } });
    const callback = vi.fn(), refreshed = vi.fn();
    window.addEventListener('bw-user-blocks-updated', refreshed);
    try {
      render(<UserBlockPanel viewerId="owner" targetId="target" onBlocked={callback} />);
      fireEvent.click(screen.getByRole('button', { name: 'legal.blockUser' }));
      fireEvent.click(screen.getByRole('button', { name: 'legal.blockConfirm' }));
      await waitFor(() => expect(callback).toHaveBeenCalledTimes(1));
      expect(refreshed.mock.calls[0][0].detail).toBe('blocked');
    } finally { window.removeEventListener('bw-user-blocks-updated', refreshed); }
  });
  it('allows cancelling the block dialog without writing anything', async () => {
    render(<UserBlockPanel viewerId="owner" targetId="target" onBlocked={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'legal.blockUser' }));
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(insert).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'legal.blockUser' })).toBeVisible();
  });
  it('does not offer self-blocking', () => {
    render(<UserBlockPanel viewerId="same" targetId="same" onBlocked={vi.fn()} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
  it('does not report success on a failed insert', async () => {
    insert.mockResolvedValue({ error: { code: '42501' } });
    const callback = vi.fn();
    render(<UserBlockPanel viewerId="owner" targetId="target" onBlocked={callback} />);
    fireEvent.click(screen.getByRole('button', { name: 'legal.blockUser' }));
    fireEvent.click(screen.getByRole('button', { name: 'legal.blockConfirm' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('legal.blockError');
    expect(callback).not.toHaveBeenCalled();
  });
  it('keeps a block visible if the server does not acknowledge the removal', async () => {
    order.mockResolvedValue({ data: [{ blocked_user_id: 'target', label: 'Someone' }], error: null });
    maybeSingle.mockResolvedValue({ data: null, error: null });
    render(<BlockedUsers viewerId="owner" />);
    fireEvent.click(screen.getByRole('button', { name: 'legal.blockedUsers' }));
    fireEvent.click(await screen.findByRole('button', { name: 'legal.unblockUser' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('legal.blockError');
    expect(screen.getByText('Someone')).toBeInTheDocument();
  });
});
