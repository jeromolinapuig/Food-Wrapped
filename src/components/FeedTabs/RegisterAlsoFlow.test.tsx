import type { ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RegisterAlsoFlow } from './RegisterAlsoFlow';
import type { RegistrationSeed } from '../AddEntryModal/registrationSeed';

const { loadSeed } = vi.hoisted(() => ({ loadSeed: vi.fn() }));
vi.mock('./loadRegistrationSeed', () => ({ loadRegistrationSeed: loadSeed }));
vi.mock('../../theme', () => ({ createAppTheme: () => ({ muiTheme: {} }) }));
vi.mock('@mui/material', () => ({
  ThemeProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Dialog: ({ children }: { children: ReactNode }) => <div role="dialog">{children}</div>,
  DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
  DialogContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Button: ({ children, onClick }: { children: ReactNode; onClick: () => void }) => <button onClick={onClick}>{children}</button>,
}));
vi.mock('../AddEntryModal/AddEntryModal', () => ({
  AddEntryModal: ({ initialRegistration, mode, session, onSaved }: { initialRegistration: RegistrationSeed; mode: string; session: Session; onSaved: () => void }) =>
    <div>{mode}:{session.user.id}:{initialRegistration.burger.name}<button onClick={onSaved}>publish</button></div>,
}));

const seed: RegistrationSeed = {
  restaurant: { id: 'r1', name: 'Hundred' }, burger: { id: 'b1', name: 'Classic', meat_type: 'beef' },
  datetime: '2026-02-01T10:00:00Z', price: 12, currency: 'EUR',
  visit: { is_delivery: false, restaurant_place_id: null, restaurant_city: null, restaurant_country_code: null },
};
const props = { entryId: 'post', session: { user: { id: 'viewer' } } as Session, theme: 'dark' as const, onClose: vi.fn(), onSaved: vi.fn() };

beforeEach(() => loadSeed.mockReset());

describe('RegisterAlsoFlow', () => {
  it('loads the authorized source and opens the new-entry wizard for the viewer', async () => {
    loadSeed.mockResolvedValue(seed);
    render(<RegisterAlsoFlow {...props} />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(await screen.findByText('create:viewer:Classic')).toBeVisible();
    expect(loadSeed).toHaveBeenCalledExactlyOnceWith('post', 'viewer');
    expect(props.onSaved).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'publish' }));
    expect(props.onSaved).toHaveBeenCalledOnce();
  });
  it('shows an unavailable message instead of opening the wizard for a hidden or deleted source', async () => {
    loadSeed.mockResolvedValue(null);
    render(<RegisterAlsoFlow {...props} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('feed.registerAlsoUnavailable');
    expect(screen.queryByText('create:viewer:Classic')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(props.onClose).toHaveBeenCalledOnce();
  });
  it('allows retry after a transient source lookup error', async () => {
    loadSeed.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(seed);
    render(<RegisterAlsoFlow {...props} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('feed.registerAlsoError');
    fireEvent.click(screen.getByRole('button', { name: 'feed.registerAlsoRetry' }));
    await waitFor(() => expect(screen.getByText('create:viewer:Classic')).toBeVisible());
    expect(loadSeed).toHaveBeenCalledTimes(2);
  });
  it('ignores a result after the workflow has been closed', async () => {
    let finish!: (value: RegistrationSeed) => void;
    loadSeed.mockReturnValue(new Promise<RegistrationSeed>(resolve => { finish = resolve; }));
    const { unmount } = render(<RegisterAlsoFlow {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    unmount();
    await act(async () => finish(seed));
    expect(props.onSaved).not.toHaveBeenCalled();
    expect(screen.queryByText('create:viewer:Classic')).not.toBeInTheDocument();
  });
});
