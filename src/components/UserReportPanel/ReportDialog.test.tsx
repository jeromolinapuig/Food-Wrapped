import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ReportOutcome } from '../../lib/reportReasons';
import { ReportDialog } from './ReportDialog';

function Harness({ onSubmit }: { onSubmit: () => Promise<ReportOutcome> }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)}>Open report</button>
    <ReportDialog open={open} onClose={() => setOpen(false)} titleKey="legal.reportPost" onSubmit={onSubmit} />
  </>;
}

async function submitReport(reason: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Open report' }));
  fireEvent.change(screen.getByLabelText('legal.reportReason'), { target: { value: reason } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'legal.reportSend' })); });
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
}

describe('ReportDialog', () => {
  it('closes the modal before showing a temporary snackbar', async () => {
    vi.useFakeTimers();
    try {
      const submit = vi.fn().mockResolvedValue('success');
      render(<Harness onSubmit={submit} />);
      await submitReport('spam');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('legal.reportStatus_success');
      expect(submit).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(5500); });
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });

  it('keeps child-safety contact reachable if a duplicate blocks a report', async () => {
    vi.useFakeTimers();
    try {
      render(<Harness onSubmit={vi.fn().mockResolvedValue('duplicate')} />);
      await submitReport('child_safety');
      const notice = screen.getByRole('status');
      expect(notice).toHaveTextContent('legal.reportStatus_duplicate');
      await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
      expect(within(notice).getByRole('link')).toHaveAttribute('href', 'mailto:burgerwrapped@gmail.com');
      fireEvent.click(within(notice).getByRole('button', { name: 'common.close' }));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });

  it('keeps selection and blocks dismissal and double submission while sending', async () => {
    vi.useFakeTimers();
    try {
      let resolve!: (outcome: ReportOutcome) => void;
      const submit = vi.fn().mockImplementation(() => new Promise<ReportOutcome>(done => { resolve = done; }));
      render(<Harness onSubmit={submit} />);
      fireEvent.click(screen.getByRole('button', { name: 'Open report' }));
      fireEvent.change(screen.getByLabelText('legal.reportReason'), { target: { value: 'spam' } });
      fireEvent.click(screen.getByRole('button', { name: 'legal.reportSend' }));
      const modal = screen.getByRole('dialog');
      expect(within(modal).getByRole('button', {name:'common.cancel'})).toBeDisabled();
      fireEvent.keyDown(modal, {key:'Escape'});
      expect(screen.getByRole('dialog')).toBeVisible();
      expect(screen.getByLabelText('legal.reportReason')).toHaveValue('spam');
      fireEvent.submit(modal.querySelector('form')!);
      expect(submit).toHaveBeenCalledTimes(1);
      await act(async () => { resolve('success'); await Promise.resolve(); });
      await act(async () => { await vi.advanceTimersByTimeAsync(500); });
      expect(screen.getByRole('status')).toHaveTextContent('legal.reportStatus_success');
    } finally { vi.useRealTimers(); }
  });
});
