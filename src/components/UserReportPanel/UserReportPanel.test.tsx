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
    const trigger = screen.getByRole('button', { name: 'legal.reportUser' });
    expect(trigger).toHaveClass('bw-safety-button');
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'legal.reportUser' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'legal.reportSend' })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('legal.reportReason'), 'child_safety');
    expect(screen.getByText('legal.childReportText', { exact: false })).toBeVisible();
    expect(screen.getByRole('link', { name: 'burgerwrapped@gmail.com' })).toHaveAttribute('href', 'mailto:burgerwrapped@gmail.com');
    await user.type(screen.getByLabelText('legal.reportDetails'), 'Please review this profile.');
    return user;
  }

  it('sends a reason and details without a caller-controlled reporter id', async () => {
    insert.mockResolvedValue({ error: null });
    const user = await fill();
    await user.click(screen.getByRole('button', { name: 'legal.reportSend' }));
    expect(insert).toHaveBeenCalledWith({ reported_user_id: 'subject', reason: 'child_safety', details: 'Please review this profile.' });
    expect(await screen.findByRole('status')).toHaveTextContent('legal.reportStatus_success');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveClass('bw-report-snackbar');
  });

  it('explains duplicate pending reports', async () => {
    insert.mockResolvedValue({ error: { code: '23505' } });
    const user = await fill();
    await user.click(screen.getByRole('button', { name: 'legal.reportSend' }));
    expect(await screen.findByRole('status')).toHaveTextContent('legal.reportStatus_duplicate');
    expect(screen.getByRole('link', { name: 'burgerwrapped@gmail.com' })).toBeVisible();
  });

  it('retains the report on failure for retry', async () => {
    insert.mockResolvedValueOnce({ error: { code: '500' } }).mockResolvedValueOnce({ error: null });
    const user = await fill();
    await user.click(screen.getByRole('button', { name: 'legal.reportSend' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('legal.reportStatus_error');
    expect(screen.getByLabelText('legal.reportDetails')).toHaveValue('Please review this profile.');
    await user.click(screen.getByRole('button', { name: 'legal.reportSend' }));
    expect(await screen.findByRole('status')).toHaveTextContent('legal.reportStatus_success');
  });

  it('allows reporting a different concern without remounting the profile', async () => {
    insert.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<UserReportPanel viewerId="reporter" reportedUserId="subject" />);
    await user.click(screen.getByRole('button', { name: 'legal.reportUser' }));
    await user.selectOptions(screen.getByLabelText('legal.reportReason'), 'spam');
    await user.click(screen.getByRole('button', { name: 'legal.reportSend' }));
    expect(await screen.findByRole('status')).toHaveTextContent('legal.reportStatus_success');
    await user.click(screen.getByRole('button', { name: 'legal.reportUser' }));
    await user.selectOptions(screen.getByLabelText('legal.reportReason'), 'child_safety');
    await user.click(screen.getByRole('button', { name: 'legal.reportSend' }));
    expect(await screen.findByRole('status')).toHaveTextContent('legal.reportStatus_success');
    expect(insert).toHaveBeenNthCalledWith(1, { reported_user_id: 'subject', reason: 'spam', details: null });
    expect(insert).toHaveBeenNthCalledWith(2, { reported_user_id: 'subject', reason: 'child_safety', details: null });
  });

  it('does not present a self-report action', () => {
    render(<UserReportPanel viewerId="same" reportedUserId="same" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('comment reports',()=>{
  it('submits the comment identifier rather than an arbitrary reported user',async()=>{
    insert.mockResolvedValue({error:null});
    const user=userEvent.setup();
    render(<UserReportPanel viewerId="reporter" reportedUserId="author" commentId="comment-id" />);
    await user.click(screen.getByRole('button',{name:'legal.reportComment'}));
    expect(screen.getByRole('dialog', { name: 'legal.reportComment' })).toBeVisible();
    await user.selectOptions(screen.getByLabelText('legal.reportReason'),'child_safety');
    await user.click(screen.getByRole('button',{name:'legal.reportSend'}));
    expect(insert).toHaveBeenCalledWith({comment_id:'comment-id',reason:'child_safety',details:null});
    expect(await screen.findByRole('status')).toHaveTextContent('legal.reportStatus_success');
  });
});
