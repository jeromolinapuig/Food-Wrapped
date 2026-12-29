import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { COMMUNITY_TERMS_VERSION } from './lib/legal';
import { notifyUserBlocksChanged } from './lib/userBlockEvents';

const acceptedTerms = { community_terms_version: COMMUNITY_TERMS_VERSION, community_terms_accepted_at: '2026-12-28T12:00:00Z' };

type MockSession = {
  user: {
    id: string;
    email: string;
    user_metadata: Record<string, unknown>;
    app_metadata: Record<string, unknown>;
  };
};

type MockSupabase = {
  auth: {
    getSession: ReturnType<typeof vi.fn>;
    updateUser: ReturnType<typeof vi.fn>;
    signOut: ReturnType<typeof vi.fn>;
    onAuthStateChange: ReturnType<typeof vi.fn>;
  };
  from: ReturnType<typeof vi.fn>;
  rpc: ReturnType<typeof vi.fn>;
};

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: {
    auth: {
      getSession: vi.fn(),
      updateUser: vi.fn(),
      signOut: vi.fn(),
      onAuthStateChange: vi.fn(),
    },
    from: vi.fn(),
    rpc: vi.fn(),
  } satisfies MockSupabase,
}));

vi.mock('./lib/supabaseClient', () => ({
  supabase: supabaseMock,
}));

vi.mock('./components/AuthScreen/AuthScreen', () => ({ AuthScreen: () => <div>auth-screen</div> }));
vi.mock('./components/AuthScreen/ResetPasswordScreen', () => ({ ResetPasswordScreen: () => <div>reset-password-screen</div> }));
vi.mock('./components/AuthScreen/UsernameSetupScreen', () => ({ UsernameSetupScreen: () => <div>username-setup-screen</div> }));
vi.mock('./components/BottomNav/BottomNav', () => ({ BottomNav: () => <div>bottom-nav</div> }));
vi.mock('./components/Dashboard/Dashboard', () => ({ Dashboard: () => <div>dashboard-page</div> }));
vi.mock('./components/FeedPage/FeedPage', () => ({ FeedPage: () => <div>feed-page</div> }));
vi.mock('./components/GlobalRankingPage/GlobalRankingPage', () => ({ GlobalRankingPage: () => <div>ranking-page</div> }));
vi.mock('./components/GroupsPage/GroupsPage', () => ({ GroupsPage: () => <div>groups-page</div> }));
vi.mock('./components/GroupPage/GroupPage', () => ({ GroupPage: () => <div>group-page</div> }));
vi.mock('./components/LandingPage/LandingPage', () => ({ LandingPage: () => <div>landing-page</div> }));
vi.mock('./components/ProfilePage/ProfilePage', () => ({ ProfilePage: () => <div>profile-page</div> }));
vi.mock('./components/BlockedUsersPage/BlockedUsersPage', () => ({ BlockedUsersPage: ({ viewerId }: { viewerId: string }) => <div>blocked-users-page:{viewerId}</div> }));
vi.mock('./components/PrivacyPage/PrivacyPage', () => ({ PrivacyPage: () => <div>privacy-page</div> }));
vi.mock('./components/UserDashboardPage/UserDashboardPage', () => ({ UserDashboardPage: () => <div>user-dashboard-page</div> }));
vi.mock('./components/AdminReportsPage/AdminReportsPage', () => ({ AdminReportsPage: () => <div>admin-reports-page</div> }));
vi.mock('./components/AdminNotificationsPage/AdminNotificationsPage', () => ({ AdminNotificationsPage: () => <div>admin-notifications-page</div> }));
vi.mock('./components/SavedPostsPage/SavedPostsPage', () => ({ SavedPostsPage: () => <div>saved-posts-page</div> }));
vi.mock('./components/BurgerWishlistPage/BurgerWishlistPage', () => ({ BurgerWishlistPage: () => <div>burger-wishlist-page</div> }));
vi.mock('./components/PostPage/PostPage', () => ({ PostPage: () => <div>post-page</div> }));
vi.mock('./components/SearchPage/SearchPage', () => ({ SearchPage: () => <div>search-page</div> }));
vi.mock('./components/MyTopBurgersPage/MyTopBurgersPage', () => ({ MyTopBurgersPage: () => <div>my-top-burgers-page</div> }));
vi.mock('./components/MorePage/MorePage', () => ({ MorePage: () => <div>more-page</div> }));
vi.mock('./components/WrappedPreviewPage/WrappedPreviewPage', () => ({ WrappedPreviewPage: () => <div>wrapped-page</div> }));
vi.mock('./components/PushNotifications/PushNotificationPrompt', () => ({ PushNotificationPrompt: () => null }));
vi.mock('./components/FeatureAnnouncementModal/FeatureAnnouncementModal', () => ({ FeatureAnnouncementModal: () => null }));
vi.mock('./components/common/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('./components/common/PageHeader', () => ({ PageHeader: ({ title }: { title: ReactNode }) => <h1>{title}</h1> }));
vi.mock('./components/common/LockedPlaceholders', () => ({
  FeedPlaceholder: () => <div>feed-placeholder</div>,
  GroupsPlaceholder: () => <div>groups-placeholder</div>,
  ProfilePlaceholder: () => <div>profile-placeholder</div>,
}));
vi.mock('./components/common/LoginOverlay', () => ({
  LockedContent: ({ onLogin }: { onLogin: () => void }) => (
    <div>
      <span>locked-content</span>
      <button type="button" onClick={onLogin}>go-login</button>
    </div>
  ),
}));

const mockProfileQuery = () => {
  const single = vi.fn(async () => ({ data: { username: 'tester' }, error: null }));
  const maybeSingle = vi.fn(async () => ({ data: null, error: null }));
  const query = {
    eq: vi.fn(() => query),
    single,
    maybeSingle,
  };
  const select = vi.fn(() => query);

  supabaseMock.from.mockImplementation(() => ({ select }));
};

const mockProfileQueryWithUsername = (username: string | null) => {
  const single = vi.fn(async () => ({ data: { username }, error: null }));
  const maybeSingle = vi.fn(async () => ({ data: null, error: null }));
  const query = {
    eq: vi.fn(() => query),
    single,
    maybeSingle,
  };
  const select = vi.fn(() => query);

  supabaseMock.from.mockImplementation(() => ({ select }));
};

const renderAppAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 0, 1));
  vi.clearAllMocks();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  supabaseMock.auth.getSession.mockResolvedValue({ data: { session: null } });
  supabaseMock.auth.onAuthStateChange.mockReturnValue({
    data: { subscription: { unsubscribe: vi.fn() } },
  });
  supabaseMock.rpc.mockResolvedValue({ data: true, error: null });
  mockProfileQuery();
});

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe('App functional flows', () => {
  it('opens the blocked users page for the signed-in user and preserves it when refreshing blocks', async () => {
    supabaseMock.auth.getSession.mockResolvedValue({
      data: { session: { user: { id: 'user-1', email: 'user@example.com', user_metadata: acceptedTerms, app_metadata: {} } } },
    });
    renderAppAt('/profile/blocked-users');
    expect(await screen.findByText('blocked-users-page:user-1')).toBeVisible();
    act(() => notifyUserBlocksChanged('unblocked'));
    expect(await screen.findByText('blocked-users-page:user-1')).toBeVisible();
    expect(await screen.findByRole('status')).toHaveTextContent('legal.unblockSuccess');
  });

  it('does not expose the blocked users page to guests', async () => {
    renderAppAt('/profile/blocked-users');
    expect(await screen.findByText('locked-content')).toBeVisible();
    expect(screen.queryByText(/blocked-users-page:/)).not.toBeInTheDocument();
  });

  it('keeps the confirmation visible after refreshing the social routes', async () => {
    supabaseMock.auth.getSession.mockResolvedValue({
      data: { session: { user: { id: 'user-1', email: 'user@example.com', user_metadata: acceptedTerms, app_metadata: {} } } },
    });
    renderAppAt('/feed');
    expect(await screen.findByText('feed-page')).toBeVisible();
    act(() => notifyUserBlocksChanged('blocked'));
    expect(await screen.findByRole('status')).toHaveTextContent('legal.blockSuccess');
    expect(await screen.findByText('feed-page')).toBeVisible();
    act(() => notifyUserBlocksChanged('unblocked'));
    expect(await screen.findByRole('status')).toHaveTextContent('legal.unblockSuccess');
  });

  it.each([
    { flag: undefined, target: 'dashboard-page' },
    { flag: 'false', target: 'dashboard-page' },
    { flag: 'true', target: 'wrapped-page' },
  ])('routes signed-in visitors at /wrapped according to the flag $flag', async ({ flag, target }) => {
    vi.stubEnv('VITE_ANNUAL_WRAPPED_ENABLED', flag);
    supabaseMock.auth.getSession.mockResolvedValue({
      data: { session: { user: { id: 'user-1', email: 'user@example.com', user_metadata: acceptedTerms, app_metadata: {} } } },
    });
    renderAppAt('/wrapped');
    expect(await screen.findByText(target)).toBeInTheDocument();
    if (flag === 'true') expect(screen.queryByText('bottom-nav')).not.toBeInTheDocument();
  });

  it('allows the public account deletion page without a session', async () => {
    supabaseMock.auth.getSession.mockImplementation(() => new Promise(() => {}));
    renderAppAt('/delete-account');
    expect(await screen.findByRole('heading', { name: 'legal.deleteTitle' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'legal.sendRequest' })).toHaveAttribute('href', expect.stringContaining('mailto:burgerwrapped@gmail.com'));
    expect(screen.queryByText('auth-screen')).not.toBeInTheDocument();
  });

  it('exposes child safety standards even without a session or completed authentication', async () => {
    supabaseMock.auth.getSession.mockImplementation(() => new Promise(() => {}));
    renderAppAt('/community-guidelines');
    expect(await screen.findByRole('heading', { name: 'legal.guidelinesTitle' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'legal.childSafetyTitle' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'burgerwrapped@gmail.com' })).toHaveAttribute('href', 'mailto:burgerwrapped@gmail.com');
    expect(screen.queryByText('auth-screen')).not.toBeInTheDocument();
  });

  it('blocks authenticated publishing pages until the current terms are explicitly accepted', async () => {
    const user = userEvent.setup();
    const account = { id: 'user-1', email: 'user@example.com', user_metadata: {}, app_metadata: {} };
    supabaseMock.auth.getSession.mockResolvedValue({ data: { session: { user: account } } });
    supabaseMock.rpc.mockImplementation(async (name: string) => ({ data: name === 'accept_community_terms', error: null }));
    renderAppAt('/feed');
    expect(await screen.findByRole('heading', { name: 'legal.consentTitle' })).toBeVisible();
    expect(screen.queryByText('feed-page')).not.toBeInTheDocument();
    const accept = screen.getByRole('button', { name: 'legal.accept' });
    expect(accept).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'legal.consentLabel' }));
    await user.click(accept);
    expect(supabaseMock.rpc).toHaveBeenCalledWith('accept_community_terms', { p_version: COMMUNITY_TERMS_VERSION });
    expect(await screen.findByText('feed-page')).toBeInTheDocument();
  });

  it('does not substitute editable metadata for a server acceptance record', async () => {
    supabaseMock.auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'user-1', email: 'user@example.com', user_metadata: acceptedTerms, app_metadata: {} } } } });
    supabaseMock.rpc.mockResolvedValue({ data: false, error: null });
    renderAppAt('/feed');
    expect(await screen.findByRole('heading', { name: 'legal.consentTitle' })).toBeVisible();
    expect(screen.queryByText('feed-page')).not.toBeInTheDocument();
  });

  it('does not prevent an unconsented account from accessing deletion', async () => {
    supabaseMock.auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'user-1', email: 'user@example.com', user_metadata: {}, app_metadata: {} } } } });
    supabaseMock.rpc.mockResolvedValue({ data: false, error: null });
    renderAppAt('/delete-account');
    expect(await screen.findByRole('heading', { name: 'legal.deleteTitle' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'legal.consentTitle' })).not.toBeInTheDocument();
  });

  it('requires login for Wrapped even when enabled', async () => {
    vi.stubEnv('VITE_ANNUAL_WRAPPED_ENABLED', 'true');
    renderAppAt('/wrapped');
    expect(await screen.findByText('locked-content')).toBeInTheDocument();
    expect(screen.queryByText('wrapped-page')).not.toBeInTheDocument();
  });

  it.each(['/en', '/en/', '/ja/', '/es/'])('renders the localized landing at %s', async path => {
    renderAppAt(path);
    expect(await screen.findByText('landing-page')).toBeInTheDocument();
  });

  it('shows landing when user is logged out', async () => {
    renderAppAt('/');

    expect(await screen.findByText('landing-page')).toBeInTheDocument();
    expect(screen.getByText('bottom-nav')).toBeInTheDocument();
  });

  it('shows dashboard when user has an active session', async () => {
    const session: MockSession = {
      user: {
        id: 'user-1',
        email: 'user@example.com',
        user_metadata: acceptedTerms,
        app_metadata: {},
      },
    };
    supabaseMock.auth.getSession.mockResolvedValue({ data: { session } });

    renderAppAt('/');

    expect(await screen.findByText('dashboard-page')).toBeInTheDocument();
  });

  it('redirects locked profile to login when pressing login action', async () => {
    const user = userEvent.setup();
    renderAppAt('/profile');

    expect(await screen.findByText('locked-content')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'go-login' }));

    expect(await screen.findByText('auth-screen')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('bottom-nav')).not.toBeInTheDocument();
    });
  });

  it('renders locked content for groups when logged out', async () => {
    renderAppAt('/groups');
    expect(await screen.findByText('locked-content')).toBeInTheDocument();
  });

  it('redirects /home to root page', async () => {
    renderAppAt('/home');
    expect(await screen.findByText('landing-page')).toBeInTheDocument();
  });

  it('scrolls to the top when rendering a route', async () => {
    renderAppAt('/feed');

    expect(await screen.findByText('feed-page')).toBeInTheDocument();
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, left: 0 });
  });

  it('redirects unknown routes to root page', async () => {
    renderAppAt('/some-unknown-route');
    expect(await screen.findByText('landing-page')).toBeInTheDocument();
  });

  it('redirects /login to dashboard when session exists', async () => {
    const session: MockSession = {
      user: {
        id: 'user-2',
        email: 'member@example.com',
        user_metadata: acceptedTerms,
        app_metadata: {},
      },
    };
    supabaseMock.auth.getSession.mockResolvedValue({ data: { session } });

    renderAppAt('/login');
    expect(await screen.findByText('dashboard-page')).toBeInTheDocument();
  });

  it('forces setup username for google users without custom username', async () => {
    const session: MockSession = {
      user: {
        id: 'google-user',
        email: 'google@example.com',
        user_metadata: {
          ...acceptedTerms,
          username: 'google',
          username_set: false,
        },
        app_metadata: {
          provider: 'google',
          providers: ['google'],
        },
      },
    };
    supabaseMock.auth.getSession.mockResolvedValue({ data: { session } });
    mockProfileQueryWithUsername('google');

    renderAppAt('/feed');

    expect(await screen.findByText('username-setup-screen')).toBeInTheDocument();
  });
});
