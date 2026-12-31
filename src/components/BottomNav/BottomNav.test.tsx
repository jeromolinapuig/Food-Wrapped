import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BottomNav } from './BottomNav';

type MockSession = {
  user: {
    id: string;
    email: string;
  };
};

type MockSupabase = {
  from: ReturnType<typeof vi.fn>;
};

const { supabaseMock, navigateMock, routerState } = vi.hoisted(() => ({
  supabaseMock: {
    from: vi.fn(),
  } satisfies MockSupabase,
  navigateMock: vi.fn(),
  routerState: {
    pathname: '/',
    state: null as { returnTo?: string } | null,
  },
}));

vi.mock('@mui/icons-material', () => ({
  Close: () => null,
  DynamicFeed: () => null,
  EmojiEvents: () => null,
  Groups: () => null,
  Home: () => null,
  LocalDining: () => null,
  MoreHoriz: () => null,
  NotificationsActive: () => null,
  PersonOutline: () => null,
  PlaylistAdd: () => null,
  Search: () => null,
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useLocation: () => routerState,
  };
});

vi.mock('../../lib/supabaseClient', () => ({
  supabase: supabaseMock,
}));

vi.mock('../../utils/useRevalidateOnFocus', () => ({
  useRevalidateOnFocus: () => {},
}));

const setupSupabase = (inviteCount: number) => {
  supabaseMock.from.mockImplementation((table: string) => {
    if (table === 'profiles') {
      return {
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: { avatar_url: null, username: 'jero', display_name: null },
              error: null,
            }),
          }),
        }),
      };
    }

    if (table === 'group_invitations') {
      return {
        select: () => ({
          eq: async () => ({ count: inviteCount, error: null }),
        }),
      };
    }

    return {
      select: () => ({
        eq: async () => ({ data: null, error: null }),
      }),
    };
  });
};

const localStorageMock = (() => {
  const values = new Map<string, string>();
  return {
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => Array.from(values.keys())[index] ?? null,
    removeItem: (key: string) => values.delete(key),
    setItem: (key: string, value: string) => values.set(key, String(value)),
    get length() {
      return values.size;
    },
  } satisfies Storage;
})();

Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: localStorageMock,
});

describe('BottomNav functional flows', () => {
  beforeEach(() => {
    window.localStorage.clear();
    navigateMock.mockReset();
    supabaseMock.from.mockReset();
    routerState.pathname = '/';
    routerState.state = null;
    setupSupabase(0);
  });

  it('requires login when guest clicks profile', async () => {
    const user = userEvent.setup();
    const onRequireLogin = vi.fn();

    render(<BottomNav session={null} onRequireLogin={onRequireLogin} />);
    await user.click(screen.getByRole('button', { name: 'profile.title' }));

    expect(onRequireLogin).toHaveBeenCalledTimes(1);
    expect(navigateMock).not.toHaveBeenCalledWith('/profile');
  });

  it('navigates to the More page without opening a popup', async () => {
    const user = userEvent.setup();
    const session: MockSession = { user: { id: 'user-1', email: 'user@example.com' } };

    render(<BottomNav session={session as never} />);
    await user.click(screen.getByRole('button', { name: 'More' }));

    expect(navigateMock).toHaveBeenCalledWith('/more');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it.each([
    '/more',
    '/ranking',
    '/groups',
    '/groups/group-1',
    '/burger-wishlist',
    '/my-top-burgers',
    '/saved',
    '/burger-calendar',
  ])('marks More as active on %s', (pathname) => {
    routerState.pathname = pathname;

    render(<BottomNav session={null} />);

    const currentSection = screen.getByRole('button', { name: 'More', current: true });
    expect(currentSection).toHaveClass('is-active');
    expect(screen.getAllByRole('button', { current: true })).toEqual([currentSection]);
  });

  it('keeps one indicator mounted as the router changes the active tab', () => {
    const { container, rerender } = render(<BottomNav session={null} />);
    const indicator = container.querySelector('.bw-bottom-nav-indicator');
    expect(indicator).toHaveStyle({ transform: 'translateX(0%)' });
    expect(indicator?.parentElement).toHaveAttribute('aria-hidden', 'true');

    // Navigate outside the navbar (or with browser history), not just by tapping it.
    routerState.pathname = '/search';
    rerender(<BottomNav session={null} />);
    expect(container.querySelector('.bw-bottom-nav-indicator')).toBe(indicator);
    expect(indicator).toHaveStyle({ transform: 'translateX(200%)' });
    expect(screen.getByRole('button', { name: 'Search', current: true })).toBeInTheDocument();

    routerState.pathname = '/users/friend';
    routerState.state = { returnTo: '/profile' };
    rerender(<BottomNav session={null} />);
    expect(indicator).toHaveStyle({ transform: 'translateX(400%)' });

    routerState.pathname = '/';
    routerState.state = null;
    rerender(<BottomNav session={null} />);
    expect(indicator).toHaveStyle({ transform: 'translateX(0%)' });
  });

  it('does not move the indicator until the requested route actually changes', async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(<BottomNav session={null} />);
    const indicator = container.querySelector('.bw-bottom-nav-indicator');
    const cancelNavigation = (event: Event) => event.preventDefault();
    window.addEventListener('bw-bottom-nav-before-navigate', cancelNavigation);
    try {
      await user.click(screen.getByRole('button', { name: 'Feed' }));
      expect(navigateMock).not.toHaveBeenCalled();
      expect(indicator).toHaveStyle({ transform: 'translateX(0%)' });
    } finally {
      window.removeEventListener('bw-bottom-nav-before-navigate', cancelNavigation);
    }

    await user.click(screen.getByRole('button', { name: 'Feed' }));
    expect(navigateMock).toHaveBeenCalledWith('/feed');
    routerState.pathname = '/feed';
    rerender(<BottomNav session={null} />);
    expect(indicator).toHaveStyle({ transform: 'translateX(100%)' });
  });

  it('stretches only for motion-enabled mobile route changes and cancels interrupted animation', () => {
    const matchMedia = vi.fn().mockReturnValue({ matches: true });
    vi.stubGlobal('matchMedia', matchMedia);
    try {
      const { container, rerender } = render(<BottomNav session={null} />);
      const surface = container.querySelector<HTMLDivElement>('.bw-bottom-nav-indicator-surface')!;
      const cancel = vi.fn();
      const animate = vi.fn().mockReturnValue({ cancel });
      Object.defineProperty(surface, 'animate', { value: animate });

      routerState.pathname = '/more';
      rerender(<BottomNav session={null} />);
      expect(animate).toHaveBeenCalledWith(expect.arrayContaining([
        expect.objectContaining({ transform: 'scale(1.225, 0.94)' }),
      ]), { duration: 440, easing: 'ease-out' });

      routerState.pathname = '/profile';
      rerender(<BottomNav session={null} />);
      expect(cancel).toHaveBeenCalled();
      expect(animate).toHaveBeenCalledTimes(2);

      matchMedia.mockReturnValue({ matches: false });
      routerState.pathname = '/feed';
      rerender(<BottomNav session={null} />);
      expect(animate).toHaveBeenCalledTimes(2);
      expect(container.querySelector('.bw-bottom-nav-indicator')).toHaveStyle({ transform: 'translateX(100%)' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses the existing admin destination order for the mobile indicator', () => {
    routerState.pathname = '/admin/reports';
    const { container, rerender } = render(<BottomNav session={null} adminModeEnabled isAdmin />);
    const indicator = container.querySelector('.bw-bottom-nav-indicator');
    expect(indicator).toHaveStyle({ transform: 'translateX(200%)' });
    routerState.pathname = '/admin/notifications';
    rerender(<BottomNav session={null} adminModeEnabled isAdmin />);
    expect(container.querySelector('.bw-bottom-nav-indicator')).toBe(indicator);
    expect(indicator).toHaveStyle({ transform: 'translateX(300%)' });
    expect(screen.getByRole('button', { name: 'Admin Notificaciones', current: true })).toBeInTheDocument();
  });

  it('dismisses the incomplete profile suggestion', async () => {
    const user = userEvent.setup();
    const session: MockSession = { user: { id: 'user-1', email: 'user@example.com' } };

    render(<BottomNav session={session as never} />);

    expect(await screen.findByText('dashboard.profileReminderTitle')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));

    await waitFor(() => {
      expect(screen.queryByText('dashboard.profileReminderTitle')).not.toBeInTheDocument();
    });
    expect(window.localStorage.getItem('bw-profile-suggestion-dismissed-user-1')).toBe('true');
  });
});
