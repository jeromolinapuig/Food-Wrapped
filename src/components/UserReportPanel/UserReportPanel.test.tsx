import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserReportPanel } from './UserReportPanel';

const { insert } = vi.hoisted(() => ({ insert: vi.fn() }));
vi.mock('../../lib/supabaseClient', () => ({ supabase: { from: () => ({ insert }) } }));

beforeEach(() => insert.mockReset());

describe('profile reports', () => {
  async function fill() {
    const user = userEvent.setup();
    render(<UserReportPanel viewerId="reporter" reportedUserId="subject" />);
    await user.click(screen.getByRole('button', { name: 'legal.reportUser' }));
    expect(screen.getByRole('button', { name: 'legal.reportSend' })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('legal.reportReason'), 'child_safety');
    await user.type(screen.getByLabelText('legal.reportDetails'), 'Please review this profile.');
    return user;
  }

  it('sends a reason and details without a caller-controlled reporter id', async () => {
    insert.mockResolvedValue({ error: null });
    const user = await fill();
    await user.click(screen.getByRole('button', { name: 'legal.reportSend' }));
    expect(insert).toHaveBeenCalledWith({ reported_user_id: 'subject', reason: 'child_safety', details: 'Please review this profile.' });
    expect(await screen.findByRole('status')).toHaveTextContent('legal.reportUserStatus.success');
  });

  it('explains duplicate pending reports', async () => {
    insert.mockResolvedValue({ error: { code: '23505' } });
    const user = await fill();
    await user.click(screen.getByRole('button', { name: 'legal.reportSend' }));
    expect(await screen.findByRole('status')).toHaveTextContent('legal.reportUserStatus.duplicate');
  });

  it('retains the report on failure for retry', async () => {
    insert.mockResolvedValueOnce({ error: { code: '500' } }).mockResolvedValueOnce({ error: null });
    const user = await fill();
    await user.click(screen.getByRole('button', { name: 'legal.reportSend' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('legal.reportUserStatus.error');
    expect(screen.getByLabelText('legal.reportDetails')).toHaveValue('Please review this profile.');
    await user.click(screen.getByRole('button', { name: 'legal.reportSend' }));
    expect(await screen.findByRole('status')).toHaveTextContent('legal.reportUserStatus.success');
  });

  it('does not present a self-report action', () => {
    render(<UserReportPanel viewerId="same" reportedUserId="same" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
