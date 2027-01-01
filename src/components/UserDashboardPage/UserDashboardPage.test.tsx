import { NativeCacheContext } from '../../context/NativeCacheContext';
import type { NativeCache } from '../../lib/nativeCache';
import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDashboardPage } from './UserDashboardPage';
import { supabase } from '../../lib/supabaseClient';

const navigateMock = vi.fn();

vi.mock('@mui/icons-material', () => ({
  CheckCircleOutline: () => null,
  Clear: () => null,
  Close: () => null,
  DarkMode: () => null,
  LightMode: () => null,
  EmojiEvents: () => null,
  Euro: () => null,
  GroupAdd: () => null,
  House: () => null,
  LunchDining: () => null,
  Star: () => null,
}));

type QueryResult = { data?: unknown; error?: unknown };

function createQuery(result: QueryResult) {
  const query = {
    data: result.data ?? null,
    error: result.error ?? null,
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    in: vi.fn(() => query),
    or: vi.fn(() => query),
    gte: vi.fn(() => query),
    lt: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    single: vi.fn(() => ({ data: result.data ?? null, error: result.error ?? null })),
  };
  return query;
}

const tableQueues = new Map<string, QueryResult[]>();

function setTableResponses(table: string, responses: QueryResult[]) {
  tableQueues.set(table, [...responses]);
}

vi.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock,
}));

vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    from: vi.fn(),
    channel: vi.fn(() => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn(() => ({ id: 'c1' })),
    })),
    removeChannel: vi.fn(),
  },
}));

vi.mock('../../utils/useRevalidateOnFocus', () => ({
  useRevalidateOnFocus: vi.fn(),
}));

vi.mock('../../context/PreferencesContext', () => ({
  usePreferences: () => {
    const currency = 'USD';
    const rates: Record<string, number> = { 'EUR->USD': 1.2, 'JPY->USD': 0.01 };
    const convertAmount = (amount: number, from: string, to: string) =>
      amount * (rates[`${from}->${to}`] ?? 1);
    return {
      currency,
      convertAmount,
      formatCurrency: (
        amount: number,
        { fromCurrency = currency, toCurrency = currency } = {},
      ) => `${toCurrency} ${convertAmount(amount, fromCurrency, toCurrency).toFixed(2)}`,
    };
  },
}));

vi.mock('../common/AppShell', () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('../BurgerCatalog/BurgerCatalog', () => ({
  BurgerCollection: () => <div>burger-collection</div>,
}));

vi.mock('../common/PageHeader', () => ({
  PageHeader: ({ title, subtitle, leading, actions }: { title: string; subtitle: string; leading?: ReactNode; actions?: ReactNode }) => (
    <header>
      {leading}
      <h1>{title}</h1>
      <p>{subtitle}</p>
      {actions}
    </header>
  ),
}));

vi.mock('../common/BackButton', () => ({
  BackButton: ({ onClick }: { onClick: () => void }) => (
    <button type="button" onClick={onClick}>
      back
    </button>
  ),
}));

vi.mock('../StatCard/StatCard', () => ({
  StatCard: ({ label, value }: { label: string; value: string }) => <div data-testid={`stat-${label}`}>{value}</div>,
}));

vi.mock('../FeedTabs/FeedTabs', () => ({
  FeedTabs: (props: {
    monthFilter?: string[];
    onOpenEntry?: (entryId: string) => void;
  }) => {
    return props.onOpenEntry ? (
      <>
        <div data-testid="feed-month-filter">{props.monthFilter?.join(',')}</div>
        <button type="button" onClick={() => props.onOpenEntry?.('entry-55')}>
          open-user-entry
        </button>
      </>
    ) : (
      <div>feed-tabs-header</div>
    );
  },
}));

describe('UserDashboardPage', () => {
  beforeEach(() => {
    const fromMock = supabase.from as unknown as ReturnType<typeof vi.fn>;
    navigateMock.mockReset();
    fromMock.mockReset();
    fromMock.mockImplementation((table: string) => {
      const queue = tableQueues.get(table) ?? [];
      const next = queue.length ? queue.shift() : { data: [], error: null };
      return createQuery(next ?? { data: [], error: null });
    });
    tableQueues.clear();
    sessionStorage.clear();
  });

  it('bloquea contenido cuando el perfil es privado y no hay viewer', async () => {
    setTableResponses('profiles', [
      {
        data: {
          username: 'private-user',
          display_name: 'Private User',
          avatar_url: null,
          is_private: true,
        },
        error: null,
      },
    ]);
    setTableResponses('entries', [{ data: [], error: null }]);

    render(
      <UserDashboardPage
        session={null}
        theme="light"
        onToggleTheme={() => {}}
        onNavigate={() => {}}
        userId="u-private"
        onBack={() => {}}
      />
    );

    expect(await screen.findByText('Este perfil es privado.')).toBeInTheDocument();
  });

  it.each([
    { view: 'perfil público', isAdminView: false },
    { view: 'vista de moderación', isAdminView: true },
  ])('ordena el resumen y la colección en $view', async ({ isAdminView }) => {
    setTableResponses('profiles', [
      {
        data: {
          username: 'public-user',
          display_name: 'Public User',
          avatar_url: null,
          is_private: false,
        },
        error: null,
      },
    ]);
    setTableResponses('entries', [
      {
        data: [
          {
            id: 'e1',
            datetime: '2026-02-10T10:00:00.000Z',
            rating: 4,
            price: 9,
            is_burger: true,
            burger_origin: 'restaurant',
            meat_type: 'beef',
            restaurant_id: 'r1',
            burger_id: 'b1',
            restaurant: { name: 'Burger Bar' },
            burger: { name: 'Classic', meat_type: 'beef' },
          },
          {
            id: 'e2',
            datetime: '2026-02-11T10:00:00.000Z',
            rating: 5,
            price: 2000,
            currency: 'JPY',
            is_burger: true,
            burger_origin: 'homemade',
            meat_type: 'chicken',
            restaurant_id: null,
            burger_id: null,
            restaurant: null,
            burger: { name: 'Home', meat_type: 'chicken' },
          },
        ],
        error: null,
      },
    ]);

    render(
      <UserDashboardPage
        session={{ user: { id: 'viewer-1' } } as never}
        theme="light"
        onToggleTheme={() => {}}
        onNavigate={() => {}}
        userId="u-public"
        onBack={() => {}}
        isAdminView={isAdminView}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('stat-dashboard.burgers')).toHaveTextContent('1');
    });
    expect(screen.getByTestId('stat-dashboard.avgRating')).toHaveTextContent('4.5');
    expect(screen.getByTestId('stat-dashboard.favorite')).toHaveTextContent('Burger Bar');
    expect(screen.getByTestId('stat-Hamburguesas caseras')).toHaveTextContent('1');
    if (!isAdminView) expect(screen.getByRole('button', { name: 'legal.profileOptions' }).closest('header')).not.toBeNull();
    const profile = screen.getByRole('heading', { name: 'Public User' });
    const summary = screen.getByTestId('stat-dashboard.totalSpent');
    expect(summary).toHaveTextContent('USD 30.80');
    const collection = screen.getByText('burger-collection');
    expect(profile.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(summary.compareDocumentPosition(collection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    if (isAdminView) {
      expect(screen.queryByRole('button', { name: 'legal.profileOptions' })).not.toBeInTheDocument();
      expect(screen.getByTestId('feed-month-filter')).toHaveTextContent('all');
      fireEvent.click(screen.getByRole('button', { name: 'open-user-entry' }));
      expect(navigateMock).toHaveBeenCalledWith('/posts/entry-55', {
        state: { returnTo: '/users/u-public' },
      });
    } else {
      expect(screen.queryByTestId('feed-month-filter')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'open-user-entry' })).not.toBeInTheDocument();
    }
  });

  it('muestra el avatar propio local antes de que Supabase devuelva el perfil actualizado', async () => {
    const savedAvatar = 'https://test.supabase.co/storage/v1/object/public/avatars/user-1/old.jpg';
    const newAvatar = 'https://test.supabase.co/storage/v1/object/public/avatars/user-1/new.jpg';
    const cache = {
      accountId: 'user-1',
      readProfile: vi.fn(() => ({ username: 'burger-fan', display_name: 'Burger Fan', avatar_url: savedAvatar })),
      writeProfile: vi.fn(),
      readFollowCounts: vi.fn(() => ({ followers: 9, following: 12 })),
      writeFollowCounts: vi.fn(),
      getImage: vi.fn((url: string) => url === savedAvatar ? 'https://localhost/_capacitor_file_/cached.jpg' : null),
      rememberImage: vi.fn(),
    };
    setTableResponses('profiles', [{ data: { username: 'burger-fan', display_name: 'Burger Fan', avatar_url: newAvatar, is_private: false } }]);
    setTableResponses('entries', [{ data: [] }]);

    render(<NativeCacheContext.Provider value={cache as unknown as NativeCache}>
      <UserDashboardPage session={{ user: { id: 'user-1' } } as never}
        theme="light" onToggleTheme={() => {}} onNavigate={() => {}} userId="user-1" isOwnProfile />
    </NativeCacheContext.Provider>);

    expect(screen.getByAltText('Burger Fan')).toHaveAttribute('src', 'https://localhost/_capacitor_file_/cached.jpg');
    expect(screen.getByRole('button', { name: '9 common.followers' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '12 common.following' })).toBeInTheDocument();
    await waitFor(() => expect(cache.writeFollowCounts).toHaveBeenCalledWith({ followers: 0, following: 0 }));
    await waitFor(() => expect(screen.getByAltText('Burger Fan')).toHaveAttribute('src', newAvatar));
    expect(cache.writeProfile).toHaveBeenCalledWith(expect.objectContaining({ avatar_url: newAvatar }));
  });


  it('hydrates web follow counts before refresh and preserves them on a failed request', async () => {
    sessionStorage.setItem('bw-profile-follow-counts-user-1', JSON.stringify({ followers: 7, following: 3 }));
    setTableResponses('follows', [
      { error: { message: 'offline' } },
      { error: { message: 'offline' } },
    ]);
    render(<UserDashboardPage session={{ user: { id: 'user-1' } } as never}
      theme="light" onToggleTheme={() => {}} onNavigate={() => {}} userId="user-1" isOwnProfile />);
    expect(screen.getByRole('button', { name: '7 common.followers' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3 common.following' })).toBeInTheDocument();
    await waitFor(() => expect(supabase.from).toHaveBeenCalledWith('follows'));
    expect(screen.queryByRole('button', { name: '0 common.followers' })).not.toBeInTheDocument();
  });

  it('shows an unknown count rather than a false zero until the first response', async () => {
    render(<UserDashboardPage session={{ user: { id: 'user-1' } } as never}
      theme="light" onToggleTheme={() => {}} onNavigate={() => {}} userId="user-1" isOwnProfile />);
    expect(screen.getByRole('button', { name: /common.followers/ })).not.toHaveTextContent('0');
    await waitFor(() => expect(screen.getByRole('button', { name: '0 common.followers' })).toBeInTheDocument());
  });

  it('muestra Mis Top Burgers en el perfil propio y navega al acceso', async () => {
    setTableResponses('follows', [{ data: [], error: null }]);
    setTableResponses('profiles', [
      {
        data: {
          username: 'burger-fan',
          display_name: 'Burger Fan',
          avatar_url: null,
          is_private: false,
        },
        error: null,
      },
    ]);
    setTableResponses('entries', [{ data: [], error: null }]);

    render(
      <UserDashboardPage
        session={{ user: { id: 'user-1', email: 'burger@example.com' } } as never}
        theme="light"
        onToggleTheme={() => {}}
        onNavigate={() => {}}
        userId="user-1"
        isOwnProfile
      />
    );

    fireEvent.click(await screen.findByRole('button', { name: 'profile.myTopBurgers' }));

    expect(navigateMock).toHaveBeenCalledWith('/my-top-burgers');
  });

  it('abre la lista de seguidores del perfil propio usando la lista precargada', async () => {
    setTableResponses('follows', [
      { data: [{ id: 1, follower_id: 'friend-1', following_id: 'user-1' }], error: null },
      { data: [], error: null },
      { data: [], error: null },
    ]);
    setTableResponses('profiles', [
      {
        data: {
          username: 'burger-fan',
          display_name: 'Burger Fan',
          avatar_url: null,
          is_private: false,
        },
        error: null,
      },
      {
        data: [{
          id: 'friend-1',
          username: 'alice',
          display_name: 'Alice',
          avatar_url: null,
          equipped_frame: null,
          bio: 'fan',
        }],
        error: null,
      },
    ]);

    render(
      <UserDashboardPage
        session={{ user: { id: 'user-1', email: 'burger@example.com' } } as never}
        theme="light"
        onToggleTheme={() => {}}
        onNavigate={() => {}}
        userId="user-1"
        isOwnProfile
      />
    );

    await waitFor(() => {
      expect(screen.getByText('1')).toBeInTheDocument();
    });
    const followersButton = screen.getByText('common.followers').closest('button');
    expect(followersButton).not.toBeNull();
    const fromMock = supabase.from as unknown as ReturnType<typeof vi.fn>;
    const callsBeforeOpen = fromMock.mock.calls.length;

    fireEvent.click(followersButton as HTMLElement);
    expect(await screen.findByText('@alice')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(fromMock.mock.calls).toHaveLength(callsBeforeOpen);
    expect(screen.queryByText('followList.loading')).not.toBeInTheDocument();
    expect(screen.getByText('@alice')).toBeInTheDocument();
  });
});
