import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminUserReports } from './AdminUserReports';

const { from, safetyLoad, generalLoad, safetyFilter, generalFilter, change, update, eq } = vi.hoisted(() => ({
  from: vi.fn(), safetyLoad: vi.fn(), generalLoad: vi.fn(), safetyFilter: vi.fn(), generalFilter: vi.fn(),
  change: vi.fn(), update: vi.fn(), eq: vi.fn(),
}));
vi.mock('../../lib/supabaseClient', () => ({ supabase: { from } }));

const report = { id: 'one', reported_user_id: 'target', reporter_id: 'reporter', reason: 'child_safety', details: 'Please review', created_at: '2026-12-28T00:00:00Z' };

beforeEach(() => {
  vi.clearAllMocks();
  safetyLoad.mockReset().mockResolvedValue({ data: [report], error: null });
  generalLoad.mockReset().mockResolvedValue({ data: [], error: null });
  safetyFilter.mockReturnValue({ order: () => ({ limit: safetyLoad }) });
  generalFilter.mockReturnValue({ order: () => ({ limit: generalLoad }) });
  change.mockResolvedValue({ data: { id: 'one' }, error: null });
  eq.mockReturnValue({ select: () => ({ maybeSingle: change }) });
  update.mockReturnValue({ eq: () => ({ eq }) });
  from.mockReturnValue({
    select: () => ({ eq: () => ({ eq: safetyFilter, neq: generalFilter }) }),
    update,
  });
});

describe('admin user report queue', () => {
  it('loads pending reports and resolves only an acknowledged update', async () => {
    safetyLoad.mockResolvedValueOnce({ data: [report], error: null }).mockResolvedValue({ data: [], error: null });
    render(<MemoryRouter><AdminUserReports /></MemoryRouter>);
    expect(await screen.findByText('legal.reportReason_child_safety')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'legal.adminResolve' }));
    expect(update).toHaveBeenCalledWith({ status: 'resolved' });
    expect(eq).toHaveBeenCalledWith('status', 'pending');
    expect(await screen.findByText('legal.adminNoReports')).toBeInTheDocument();
  });

  it('puts child-safety reports first even when a general report is older', async () => {
    generalLoad.mockResolvedValue({ data: [{ ...report, id: 'two', reason: 'spam', created_at: '2026-01-01T00:00:00Z' }], error: null });
    render(<MemoryRouter><AdminUserReports /></MemoryRouter>);
    await screen.findByText('legal.reportReason_spam');
    const cards = screen.getAllByRole('article');
    expect(cards[0]).toHaveTextContent('legal.reportReason_child_safety');
    expect(cards[1]).toHaveTextContent('legal.reportReason_spam');
    expect(safetyFilter).toHaveBeenCalledWith('reason', 'child_safety');
    expect(generalFilter).toHaveBeenCalledWith('reason', 'child_safety');
  });

  it('does not present an empty queue on a failed safety query', async () => {
    safetyLoad.mockResolvedValue({ data: null, error: { message: 'not available' } });
    render(<MemoryRouter><AdminUserReports /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('legal.adminReportsError');
    expect(screen.queryByText('legal.adminNoReports')).not.toBeInTheDocument();
  });

  it('retains the report and shows an error when the update affected no row', async () => {
    change.mockResolvedValueOnce({ data: null, error: null });
    render(<MemoryRouter><AdminUserReports /></MemoryRouter>);
    await screen.findByText('legal.reportReason_child_safety');
    fireEvent.click(screen.getByRole('button', { name: 'legal.adminDismiss' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('legal.adminReportsError');
    await waitFor(() => expect(screen.getByText('legal.reportReason_child_safety')).toBeInTheDocument());
  });
});
