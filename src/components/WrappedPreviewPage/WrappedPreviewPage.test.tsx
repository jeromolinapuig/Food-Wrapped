import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { WrappedPreviewPage } from './WrappedPreviewPage';
import { captureWrappedSummary } from '../../utils/captureWrappedSummary';
import { downloadImageFile, shareImageFile } from '../../utils/imageSharing';

const { from, eq, is } = vi.hoisted(() => ({ from: vi.fn(), eq: vi.fn(), is: vi.fn() }));
vi.mock('@mui/icons-material', () => {
  const Icon = () => null;
  return {
    ArrowBackIosNew: Icon, ArrowForwardIos: Icon, CalendarToday: Icon,
    Close: Icon, Euro: Icon, LocalDining: Icon, LunchDining: Icon, Star: Icon,
  };
});
vi.mock('../../lib/supabaseClient', () => ({ supabase: { from } }));
vi.mock('../../utils/captureWrappedSummary', () => ({
  captureWrappedSummary: vi.fn().mockResolvedValue(new Blob(['image'], { type: 'image/png' })),
}));
vi.mock('../../utils/imageSharing', () => ({
  shareImageFile: vi.fn().mockResolvedValue(true),
  downloadImageFile: vi.fn(),
}));
vi.mock('../../context/PreferencesContext', () => ({
  usePreferences: () => ({
    language: 'en',
    currency: 'EUR',
    formatCurrency: (amount: number) => `€${amount}`,
    convertAmount: (amount: number) => amount,
  }),
}));

it('loads the signed-in user’s annual entries, navigates stories and closes back to More', async () => {
  const entry = {
    id: 'burger-1', datetime: `${new Date().getFullYear()}-06-10T12:00:00Z`,
    rating: 5, price: 10, currency: 'EUR', is_burger: true,
    burger_origin: 'restaurant', meat_type: 'beef', restaurant_id: 'r1',
    restaurant: { name: 'Burger Bar' }, burger: { name: 'Double Smash' },
  };
  let finish: (data: { data: typeof entry[]; error: null }) => void = () => undefined;
  const result = new Promise<{ data: typeof entry[]; error: null }>((resolve) => { finish = resolve; });
  const query = { select: () => query, eq, gte: () => query, lt: () => query, is };
  from.mockReturnValue(query);
  eq.mockReturnValue(query);
  is.mockReturnValue(result);

  render(
    <MemoryRouter initialEntries={['/wrapped']}>
      <Routes>
        <Route path="/wrapped" element={<WrappedPreviewPage session={{ user: { id: 'user-1' } } as Session} />} />
        <Route path="/more" element={<p>More tools</p>} />
      </Routes>
    </MemoryRouter>,
  );

  expect(screen.getByRole('status', { name: 'wrapped.loading' })).toBeInTheDocument();
  expect(document.body).toHaveClass('bw-modal-open');
  expect(screen.queryByRole('button', { name: 'wrapped.next' })).not.toBeInTheDocument();
  expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
  expect(is).toHaveBeenCalledWith('deleted_at', null);
  await act(async () => finish({ data: [entry], error: null }));
  fireEvent.click(screen.getByRole('button', { name: 'wrapped.next' }));
  expect(screen.getByText('Double Smash')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'wrapped.previous' }));
  fireEvent.click(screen.getByRole('button', { name: 'wrapped.previous' }));

  const summary = within(screen.getByRole('article', { name: 'wrapped.summaryTitle' }));
  const ranking = summary.getByRole('list');
  expect(within(ranking).getByText('Double Smash').nextElementSibling).toHaveTextContent('Burger Bar');
  const share = screen.getByRole('button', { name: 'wrapped.shareSummary' });
  await waitFor(() => expect(share).toBeEnabled());
  expect(captureWrappedSummary).toHaveBeenCalledWith(screen.getByRole('main'));
  fireEvent.click(share);
  const filename = `burger-wrapped-${new Date().getFullYear()}.png`;
  await waitFor(() => expect(shareImageFile).toHaveBeenCalledWith(expect.any(Blob), filename));
  expect(downloadImageFile).not.toHaveBeenCalled();
  await waitFor(() => expect(share).toBeEnabled());
  vi.mocked(shareImageFile).mockResolvedValueOnce(false);
  fireEvent.click(share);
  await waitFor(() => expect(downloadImageFile).toHaveBeenCalledWith(expect.any(Blob), filename));

  fireEvent.click(screen.getByRole('button', { name: 'wrapped.previous' }));
  const hall = screen.getByRole('list');
  expect(within(hall).getByText('Double Smash').nextElementSibling).toHaveTextContent('Burger Bar');
  fireEvent.click(screen.getByRole('button', { name: 'wrapped.close' }));
  expect(screen.getByText('More tools')).toBeInTheDocument();
  expect(document.body).not.toHaveClass('bw-modal-open');
});
