import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminUserReports } from './AdminUserReports';

const { from, load, change, update, eq } = vi.hoisted(() => ({
  from: vi.fn(), load: vi.fn(), change: vi.fn(), update: vi.fn(), eq: vi.fn(),
}));
vi.mock('../../lib/supabaseClient', () => ({ supabase: { from } }));

const report = { id: 'one', reported_user_id: 'target', reporter_id: 'reporter', reason: 'child_safety', details: 'Please review', created_at: '2026-12-28T00:00:00Z' };

beforeEach(() => {
  vi.clearAllMocks();
  load.mockResolvedValue({ data: [report], error: null });
  change.mockResolvedValue({ data: { id: 'one' }, error: null });
  eq.mockReturnValue({ select: () => ({ maybeSingle: change }) });
  update.mockReturnValue({ eq: () => ({ eq }) });
  from.mockReturnValue({
    select: () => ({ eq: () => ({ order: () => ({ limit: load }) }) }),
    update,
  });
});

describe('admin user report queue', () => {
  it('loads pending reports and resolves only an acknowledged update', async () => {
    load.mockResolvedValueOnce({ data: [report], error: null }).mockResolvedValue({ data: [], error: null });
    render(<MemoryRouter><AdminUserReports /></MemoryRouter>);
    expect(await screen.findByText('legal.reportReason.child_safety')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'legal.adminResolve' }));
    expect(update).toHaveBeenCalledWith({ status: 'resolved' });
    expect(eq).toHaveBeenCalledWith('status', 'pending');
    expect(await screen.findByText('legal.adminNoReports')).toBeInTheDocument();
  });

  it('retains the report and shows an error when the update affected no row', async () => {
    change.mockResolvedValueOnce({ data: null, error: null });
    render(<MemoryRouter><AdminUserReports /></MemoryRouter>);
    await screen.findByText('legal.reportReason.child_safety');
    fireEvent.click(screen.getByRole('button', { name: 'legal.adminDismiss' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('legal.adminReportsError');
    await waitFor(() => expect(screen.getByText('legal.reportReason.child_safety')).toBeInTheDocument());
  });
});
