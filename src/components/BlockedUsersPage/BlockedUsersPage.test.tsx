import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { BlockedUsersPage } from './BlockedUsersPage';

const { from, readEq, order, deleteRow, deleteOwner, deleteTarget, maybeSingle, navigate } = vi.hoisted(() => ({
  from: vi.fn(), readEq: vi.fn(), order: vi.fn(), deleteRow: vi.fn(),
  deleteOwner: vi.fn(), deleteTarget: vi.fn(), maybeSingle: vi.fn(), navigate: vi.fn(),
}));
vi.mock('../../lib/supabaseClient', () => ({ supabase: { from } }));
vi.mock('react-router-dom', async importOriginal => ({
  ...await importOriginal<typeof import('react-router-dom')>(),
  useNavigate: () => navigate,
}));

const rows = [{ blocked_user_id: 'target', label: 'Someone' }, { blocked_user_id: 'opaque-id', label: null }];
const renderPage = () => render(<MemoryRouter><BlockedUsersPage viewerId="owner" /></MemoryRouter>);

beforeEach(() => {
  vi.resetAllMocks();
  from.mockReturnValue({ select: () => ({ eq: readEq }), delete: deleteRow });
  readEq.mockReturnValue({ order });
  deleteRow.mockReturnValue({ eq: deleteOwner });
  deleteOwner.mockReturnValue({ eq: deleteTarget });
  deleteTarget.mockReturnValue({ select: () => ({ maybeSingle }) });
  order.mockResolvedValue({ data: rows, error: null });
});

describe('blocked users settings page', () => {
  it('loads the signed-in user’s list, uses readable names, and links back to settings', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByRole('heading', { name: 'legal.blockedUsers' })).toBeVisible();
    const list = await screen.findByRole('list');
    expect(readEq).toHaveBeenCalledWith('blocker_id', 'owner');
    expect(order).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('Someone')).toBeVisible();
    expect(within(list).getByText('legal.blockedUnknownUser')).toBeVisible();
    expect(within(list).queryByText('opaque-id')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'common.back' }));
    expect(navigate).toHaveBeenCalledWith('/profile/settings');
  });

  it('shows an empty state when no users are blocked', async () => {
    order.mockResolvedValue({ data: [], error: null });
    renderPage();
    expect(await screen.findByText('legal.noBlockedUsers')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'legal.unblockUser' })).not.toBeInTheDocument();
  });

  it('allows retrying a failed list request', async () => {
    order.mockResolvedValueOnce({ data: null, error: { code: '500' } });
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('legal.blockError');
    await user.click(screen.getByRole('button', { name: 'legal.adminRefresh' }));
    expect(await screen.findByText('Someone')).toBeVisible();
  });

  it('keeps a block visible if the server does not acknowledge the removal', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const user = userEvent.setup();
    renderPage();
    const row = (await screen.findByText('Someone')).closest('li')!;
    await user.click(within(row).getByRole('button', { name: 'legal.unblockUser' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('legal.blockError');
    expect(screen.getByText('Someone')).toBeInTheDocument();
  });

  it('removes only the confirmed target and signals global refresh', async () => {
    maybeSingle.mockResolvedValue({ data: { blocked_user_id: 'target' }, error: null });
    const refreshed = vi.fn();
    window.addEventListener('bw-user-blocks-updated', refreshed);
    try {
      const user = userEvent.setup();
      renderPage();
      const row = (await screen.findByText('Someone')).closest('li')!;
      await user.click(within(row).getByRole('button', { name: 'legal.unblockUser' }));
      expect(deleteOwner).toHaveBeenCalledWith('blocker_id', 'owner');
      expect(deleteTarget).toHaveBeenCalledWith('blocked_user_id', 'target');
      expect(screen.queryByText('Someone')).not.toBeInTheDocument();
      expect(screen.getByText('legal.blockedUnknownUser')).toBeVisible();
      expect(refreshed).toHaveBeenCalledTimes(1);
      expect(refreshed.mock.calls[0][0].detail).toBe('unblocked');
    } finally { window.removeEventListener('bw-user-blocks-updated', refreshed); }
  });
});
