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
    Close: Icon, Edit: Icon, Euro: Icon, LocalDining: Icon, LunchDining: Icon, Star: Icon,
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

const entry = {
  id: 'burger-1', datetime: `${new Date().getFullYear()}-06-10T12:00:00Z`,
  rating: 5, price: 10, currency: 'EUR', is_burger: true,
  burger_origin: 'restaurant', meat_type: 'beef', restaurant_id: 'r1',
  photo_url: 'https://example.com/burger.jpg',
  restaurant: { name: 'Burger Bar' }, burger: { name: 'Double Smash' },
};

function renderWrapped(result: Promise<{ data: typeof entry[]; error: null }>) {
  const query = { select: () => query, eq, gte: () => query, lt: () => query, is };
  from.mockReturnValue(query);
  eq.mockReturnValue(query);
  is.mockReturnValue(result);

  render(
    <MemoryRouter initialEntries={['/wrapped']}>
      <Routes>
        <Route path="/wrapped" element={<WrappedPreviewPage year={new Date().getFullYear()} session={{ user: { id: 'user-1' } } as Session} />} />
        <Route path="/more" element={<p>More tools</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

it('keeps Wrapped locked with four burgers and one non-burger entry', async () => {
  const entries = Array.from({ length: 5 }, (_, index) => ({
    ...entry, id: `entry-${index}`, is_burger: index < 4,
  }));
  renderWrapped(Promise.resolve({ data: entries, error: null }));

  expect(await screen.findByText('wrapped.minimumBurgers')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'wrapped.next' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'wrapped.shareSummary' })).not.toBeInTheDocument();
  expect(captureWrappedSummary).not.toHaveBeenCalled();
});

it('unlocks Wrapped at five burgers, navigates stories and closes back to More', async () => {
  let finish: (data: { data: typeof entry[]; error: null }) => void = () => undefined;
  const result = new Promise<{ data: typeof entry[]; error: null }>((resolve) => { finish = resolve; });
  renderWrapped(result);

  expect(screen.getByRole('status', { name: 'wrapped.loading' })).toBeInTheDocument();
  expect(document.body).toHaveClass('bw-modal-open');
  expect(screen.queryByRole('button', { name: 'wrapped.next' })).not.toBeInTheDocument();
  expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
  expect(is).toHaveBeenCalledWith('deleted_at', null);
  const entries = [entry, ...Array.from({ length: 4 }, (_, index) => ({
    ...entry, id: `home-${index}`, burger_origin: 'homemade', rating: 1,
    burger: { name: `Homemade ${index}` },
  }))];
  await act(async () => finish({ data: entries, error: null }));
  fireEvent.click(screen.getByRole('button', { name: 'wrapped.next' }));
  expect(screen.getByText('Double Smash')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'wrapped.previous' }));
  fireEvent.click(screen.getByRole('button', { name: 'wrapped.previous' }));

  const summaryArticle = screen.getByRole('article', { name: 'wrapped.summaryTitle' });
  const summary = within(summaryArticle);
  expect(summary.queryByText('wrapped.summaryEyebrow')).not.toBeInTheDocument();
  expect(summary.getByText('wrapped.summaryTitle')).toBeInTheDocument();
  const ranking = summary.getByRole('list');
  expect(within(ranking).getByText('Double Smash').nextElementSibling).toHaveTextContent('Burger Bar');
  expect(summaryArticle.querySelector('.bw-wrapped-summary-photo.is-1')).toHaveStyle({
    backgroundImage: 'url("https://example.com/burger.jpg")',
  });
  expect(summaryArticle.querySelector('.bw-wrapped-summary-photo img')).not.toBeInTheDocument();
  const decorativeYear = summaryArticle.querySelector('.bw-wrapped-summary-collage .bw-wrapped-summary-year text');
  expect(decorativeYear).toHaveTextContent(String(new Date().getFullYear()));
  expect(decorativeYear).toHaveAttribute('transform', 'translate(49 83) rotate(-90)');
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

  // jsdom implements the dialog element but not its modal methods.
  const editor = screen.getByRole<HTMLDialogElement>('dialog', { hidden: true });
  editor.showModal = () => editor.setAttribute('open', '');
  editor.close = () => editor.removeAttribute('open');
  const edit = screen.getByRole('button', { name: 'wrapped.editSummary' });
  fireEvent.click(edit);
  const spending = within(editor).getByRole('checkbox', { name: 'wrapped.summarySpent' });
  expect(spending).toBeChecked();
  fireEvent.click(spending);
  fireEvent.click(within(editor).getByRole('button', { name: 'common.cancel' }));
  expect(summary.getByText('wrapped.summarySpent')).toBeInTheDocument();

  fireEvent.click(edit);
  expect(spending).toBeChecked();
  fireEvent.click(spending);
  const editedImage = new Blob(['without spending'], { type: 'image/png' });
  vi.mocked(captureWrappedSummary).mockImplementationOnce(async (page) => {
    expect(within(page).getByRole('article').textContent).not.toContain('wrapped.summarySpent');
    return editedImage;
  });
  fireEvent.click(within(editor).getByRole('button', { name: 'common.save' }));
  expect(summary.queryByText('wrapped.summarySpent')).not.toBeInTheDocument();
  const editedShare = screen.getByRole('button', { name: 'wrapped.shareSummary' });
  expect(editedShare).toBeDisabled();
  await waitFor(() => expect(editedShare).toBeEnabled());
  fireEvent.click(editedShare);
  await waitFor(() => expect(shareImageFile).toHaveBeenLastCalledWith(editedImage, filename));

  fireEvent.click(edit);
  expect(spending).not.toBeChecked();
  fireEvent.click(spending);
  fireEvent.click(within(editor).getByRole('button', { name: 'common.save' }));
  expect(summary.getByText('wrapped.summarySpent')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'wrapped.previous' }));
  const hall = screen.getByRole('list');
  expect(within(hall).getByText('Double Smash').nextElementSibling).toHaveTextContent('Burger Bar');
  fireEvent.click(screen.getByRole('button', { name: 'wrapped.close' }));
  expect(screen.getByText('More tools')).toBeInTheDocument();
  expect(document.body).not.toHaveClass('bw-modal-open');
});
