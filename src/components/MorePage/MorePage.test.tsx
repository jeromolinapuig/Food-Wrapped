import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MorePage } from './MorePage';

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: {
    from: vi.fn(),
  },
}));

vi.mock('@mui/icons-material', () => ({
  BookmarksOutlined: () => null,
  CalendarMonthOutlined: () => null,
  ChevronRight: () => null,
  EmojiEventsOutlined: () => null,
  GroupsOutlined: () => null,
  LunchDining: () => null,
  PlaylistAddOutlined: () => null,
  WorkspacePremiumOutlined: () => null,
}));

vi.mock('../../lib/supabaseClient', () => ({
  supabase: supabaseMock,
}));

vi.mock('../../utils/useRevalidateOnFocus', () => ({
  useRevalidateOnFocus: () => {},
}));

vi.mock('../common/AppShell', () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('../common/PageHeader', () => ({
  PageHeader: ({ title }: { title: ReactNode }) => <h1>{title}</h1>,
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

const session = { user: { id: 'user-1' } };

function renderMore(inviteCount = 0) {
  supabaseMock.from.mockReturnValue({
    select: () => ({
      eq: async () => ({ count: inviteCount, error: null }),
    }),
  });

  return render(
    <MemoryRouter initialEntries={['/more']}>
      <MorePage session={session as never} />
      <LocationProbe />
    </MemoryRouter>
  );
}

describe('MorePage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 1));
    supabaseMock.from.mockReset();
    vi.stubEnv('VITE_ANNUAL_WRAPPED_ENABLED', 'true');
  });

  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it('hides Wrapped when its flag is missing', () => {
    vi.stubEnv('VITE_ANNUAL_WRAPPED_ENABLED', undefined);
    renderMore();
    expect(screen.queryByRole('link', { name: /common.wrapped/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /more.calendarTitle/ })).toBeInTheDocument();
  });

  it('renders the personal and social categories with every main access', () => {
    renderMore();

    expect(screen.getByRole('heading', { name: 'more.personalSection' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'more.socialSection' })).toBeInTheDocument();
    [
      'common.wrapped',
      'more.calendarTitle',
      'more.topBurgersTitle',
      'more.wishlistTitle',
      'more.savedTitle',
      'more.groupsTitle',
      'more.rankingTitle',
    ].forEach((name) => {
      expect(screen.getByRole('link', { name: new RegExp(name) })).toBeInTheDocument();
    });

    const links = screen.getAllByRole('link');
    expect(links[5]).toHaveTextContent('more.rankingTitle');
    expect(links[6]).toHaveTextContent('more.groupsTitle');
  });

  it.each([
    ['common.wrapped', '/wrapped'],
    ['more.calendarTitle', '/burger-calendar'],
    ['more.topBurgersTitle', '/my-top-burgers'],
    ['more.wishlistTitle', '/burger-wishlist'],
    ['more.savedTitle', '/saved'],
    ['more.groupsTitle', '/groups'],
    ['more.rankingTitle', '/ranking'],
  ])('navigates from %s to %s', async (name, path) => {
    const user = userEvent.setup();
    renderMore();

    await user.click(screen.getByRole('link', { name: new RegExp(name) }));

    expect(screen.getByTestId('location')).toHaveTextContent(path);
  });

  it('shows pending group invitations on the Groups card', async () => {
    renderMore(3);

    expect(await screen.findByLabelText('more.pendingInvitations')).toHaveTextContent('3');
  });

  it('marks only Wrapped as new', () => {
    renderMore();

    const badges = screen.getAllByText('more.newBadge');
    expect(badges).toHaveLength(1);
    expect(badges[0].closest('a')).toHaveAttribute('href', '/wrapped');
  });
});
