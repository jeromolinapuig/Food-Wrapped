import { lazy, Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Snackbar from '@mui/material/Snackbar';
import { USER_BLOCKS_CHANGED, type UserBlockAction } from './lib/userBlockEvents';
import './components/UserReportPanel/UserReportPanel.css';
import { Capacitor } from '@capacitor/core';
import { activateNativeCache, getActiveNativeCache } from './lib/nativeCache';
import { NativeCacheContext } from './context/NativeCacheContext';
import { RegisterAlsoContext } from './context/RegisterAlsoContext';
import { isModerationRoute } from './lib/socialView';
import { supabase } from './lib/supabaseClient';
import { AuthScreen } from './components/AuthScreen/AuthScreen';
import { BottomNav } from './components/BottomNav/BottomNav';
import { Dashboard } from './components/Dashboard/Dashboard';
import { LandingPage } from './components/LandingPage/LandingPage';
import { FeatureAnnouncementModal } from './components/FeatureAnnouncementModal/FeatureAnnouncementModal';
import { PushNotificationPrompt } from './components/PushNotifications/PushNotificationPrompt';
import { AppShell } from './components/common/AppShell';
import { PageHeader } from './components/common/PageHeader';
import { LockedContent } from './components/common/LoginOverlay';
import { FeedPlaceholder, GroupsPlaceholder, ProfilePlaceholder } from './components/common/LockedPlaceholders';
import { getLandingLanguage } from './lib/language';
import { isPublicLegalPath } from './lib/legal';
import { useAnnualWrappedYear } from './constants/featureFlags';
import './styles/shared.css';
import { trackTouchPresses } from './utils/trackTouchPresses';

const ResetPasswordScreen = lazy(() => import('./components/AuthScreen/ResetPasswordScreen').then(m => ({ default: m.ResetPasswordScreen })));
const UsernameSetupScreen = lazy(() => import('./components/AuthScreen/UsernameSetupScreen').then(m => ({ default: m.UsernameSetupScreen })));
const FeedPage = lazy(() => import('./components/FeedPage/FeedPage').then(m => ({ default: m.FeedPage })));
const GlobalRankingPage = lazy(() => import('./components/GlobalRankingPage/GlobalRankingPage').then(m => ({ default: m.GlobalRankingPage })));
const GroupsPage = lazy(() => import('./components/GroupsPage/GroupsPage').then(m => ({ default: m.GroupsPage })));
const GroupPage = lazy(() => import('./components/GroupPage/GroupPage').then(m => ({ default: m.GroupPage })));
const ProfilePage = lazy(() => import('./components/ProfilePage/ProfilePage').then(m => ({ default: m.ProfilePage })));
const BlockedUsersPage = lazy(() => import('./components/BlockedUsersPage/BlockedUsersPage').then(m => ({ default: m.BlockedUsersPage })));
const PrivacyPage = lazy(() => import('./components/PrivacyPage/PrivacyPage').then(m => ({ default: m.PrivacyPage })));
const DeleteAccountPage = lazy(() => import('./components/LegalPages/LegalPages').then(m => ({ default: m.DeleteAccountPage })));
const TermsPage = lazy(() => import('./components/LegalPages/LegalPages').then(m => ({ default: m.TermsPage })));
const CommunityGuidelinesPage = lazy(() => import('./components/LegalPages/LegalPages').then(m => ({ default: m.CommunityGuidelinesPage })));
const CommunityConsent = lazy(() => import('./components/LegalPages/LegalPages').then(m => ({ default: m.CommunityConsent })));
const UserDashboardPage = lazy(() => import('./components/UserDashboardPage/UserDashboardPage').then(m => ({ default: m.UserDashboardPage })));
const AdminFeedPage = lazy(() => import('./components/AdminFeedPage/AdminFeedPage').then(m => ({ default: m.AdminFeedPage })));
const AdminNotificationsPage = lazy(() => import('./components/AdminNotificationsPage/AdminNotificationsPage').then(m => ({ default: m.AdminNotificationsPage })));
const AdminReportsPage = lazy(() => import('./components/AdminReportsPage/AdminReportsPage').then(m => ({ default: m.AdminReportsPage })));
const AdminUsersPage = lazy(() => import('./components/AdminUsersPage/AdminUsersPage').then(m => ({ default: m.AdminUsersPage })));
const SavedPostsPage = lazy(() => import('./components/SavedPostsPage/SavedPostsPage').then(m => ({ default: m.SavedPostsPage })));
const BurgerWishlistPage = lazy(() => import('./components/BurgerWishlistPage/BurgerWishlistPage').then(m => ({ default: m.BurgerWishlistPage })));
const BurgerCalendarPage = lazy(() => import('./components/BurgerCalendarPage/BurgerCalendarPage').then(m => ({ default: m.BurgerCalendarPage })));
const PostPage = lazy(() => import('./components/PostPage/PostPage').then(m => ({ default: m.PostPage })));
const SearchPage = lazy(() => import('./components/SearchPage/SearchPage').then(m => ({ default: m.SearchPage })));
const BurgerDetailPage = lazy(() => import('./components/BurgerCatalog/BurgerCatalog').then(m => ({ default: m.BurgerDetailPage })));
const MyTopBurgersPage = lazy(() => import('./components/MyTopBurgersPage/MyTopBurgersPage').then(m => ({ default: m.MyTopBurgersPage })));
const WrappedPreviewPage = lazy(() => import('./components/WrappedPreviewPage/WrappedPreviewPage').then(m => ({ default: m.WrappedPreviewPage })));
const MorePage = lazy(() => import('./components/MorePage/MorePage').then(m => ({ default: m.MorePage })));

function StartupLogo() {
  return (
    <div className="bw-boot-screen" role="status">
      <img src="/logo.png" width={88} height={88} alt="Burger Wrapped" />
    </div>
  );
}

type Session = Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session'];
type Theme = 'light' | 'dark';
type FeedReturnPage = 'dashboard' | 'feed' | 'profile' | 'search';
type FocusUser = { id: string; username: string | null; displayName: string | null };
type FeedLocationState = { openProfileUserId?: string | null };
type UserDashboardLocationState = { returnTo?: string; returnProfileUserId?: string | null; adminView?: boolean };
type PostLocationState = { returnTo?: string };
type AuthMetadata = { username?: string; username_set?: boolean };
type AppMetadata = { provider?: string; providers?: string[] };

const FEATURE_ANNOUNCEMENT_ID = 'burger-wishlist-v1';

const getFeatureAnnouncementStorageKey = (userId: string) =>
  `bw-feature-announcement-${FEATURE_ANNOUNCEMENT_ID}:${userId}`;

const persistFeatureAnnouncementSeen = async (userId: string) => {
  const { error } = await supabase
    .from('user_feature_announcements')
    .upsert(
      {
        user_id: userId,
        announcement_id: FEATURE_ANNOUNCEMENT_ID,
        seen_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,announcement_id' }
    );

  if (error) {
    console.error('Error saving feature announcement state', error);
  }
};

const deriveDefaultUsername = (email?: string | null) => {
  if (!email) return null;
  const atIndex = email.indexOf('@');
  if (atIndex <= 0) return null;
  return email.slice(0, atIndex);
};

function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [requiresUsername, setRequiresUsername] = useState(false);
  const [socialRevision, setSocialRevision] = useState(0);
  const [blockNotice, setBlockNotice] = useState<UserBlockAction | null>(null);
  useEffect(() => {
    const refresh = (event: Event) => {
      const action = (event as CustomEvent<UserBlockAction>).detail;
      if (action === 'blocked' || action === 'unblocked') setBlockNotice(action);
      try {
        for (const key of Object.keys(sessionStorage)) {
          if (/^bw-(feed-|search-follows-|groups-v2-|group-invites-|profile-follow-counts-)/.test(key)) sessionStorage.removeItem(key);
        }
      } catch { /* optional cache */ }
      setFeedFocusUser(null);
      setFeedOpenProfileUserId(null);
      setSocialRevision(value => value + 1);
    };
    window.addEventListener(USER_BLOCKS_CHANGED, refresh);
    return () => window.removeEventListener(USER_BLOCKS_CHANGED, refresh);
  }, []);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminModeEnabled, setAdminModeEnabled] = useState(false);
  const [feedFocusUser, setFeedFocusUser] = useState<FocusUser | null>(null);
  const [feedOpenProfileUserId, setFeedOpenProfileUserId] = useState<string | null>(null);
  const [showFeatureAnnouncement, setShowFeatureAnnouncement] = useState(false);
  const { t } = useTranslation();
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof window === 'undefined') return 'light';
    const saved = window.localStorage.getItem('bw-theme') as Theme | null;
    return (saved === 'light' || saved === 'dark') ? saved : 'light';
  });
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(trackTouchPresses, []);
  const isLoginRoute = location.pathname === '/login' ||
    location.pathname === '/reset-password' ||
    location.pathname === '/setup-username';
  const isLegalRoute = isPublicLegalPath(location.pathname);
  const consentUserId = session?.user.id;
  const [consentStatus, setConsentStatus] = useState<{ userId: string; accepted: boolean } | null>(null);
  useEffect(() => {
    if (!consentUserId) return;
    let active = true;
    const check = async () => {
      try {
        const { data, error } = await supabase.rpc('has_accepted_community_terms');
        if (active) setConsentStatus({ userId: consentUserId, accepted: !error && data === true });
      } catch {
        if (active) setConsentStatus({ userId: consentUserId, accepted: false });
      }
    };
    void check();
    return () => { active = false; };
  }, [consentUserId]);
  const requiresConsent = Boolean(session && consentStatus && consentStatus.userId === consentUserId && !consentStatus.accepted);
  const wrappedYear = useAnnualWrappedYear();
  const isFullScreenRoute = wrappedYear !== null && Boolean(session) && /^\/wrapped\/?$/i.test(location.pathname);

  // Apply the theme before paint so the view transition captures the new colors.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('bw-theme', theme);
  }, [theme]);

  useEffect(() => {
    const ensureRobotsMeta = () => {
      let tag = document.querySelector('meta[name="robots"]');
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute('name', 'robots');
        document.head.appendChild(tag);
      }
      return tag;
    };
    const tag = ensureRobotsMeta();
    const value = isLoginRoute ? 'noindex, nofollow' : 'index, follow';
    tag.setAttribute('content', value);
  }, [isLoginRoute]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
  }, [location.pathname]);

  useEffect(() => {
    const isLegacyAuthPayload = (value: string | null) => {
      if (!value) return false;
      try {
        const parsed = JSON.parse(value) as {
          loggedIn?: boolean;
          username?: string;
          email?: string;
          avatarUrl?: string;
        };
        return (
          Object.prototype.hasOwnProperty.call(parsed, 'loggedIn') &&
          Object.prototype.hasOwnProperty.call(parsed, 'username') &&
          Object.prototype.hasOwnProperty.call(parsed, 'email') &&
          Object.prototype.hasOwnProperty.call(parsed, 'avatarUrl')
        );
      } catch {
        return false;
      }
    };

    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      const value = window.localStorage.getItem(key);
      if (isLegacyAuthPayload(value)) {
        keysToRemove.push(key);
      }
    }

    keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  }, []);

  useEffect(() => {
    let active = true;
    const checkUsername = async () => {
      if (!session) {
        setRequiresUsername(false);
        return;
      }
      const { data, error } = await supabase
        .from('profiles')
        .select('username')
        .eq('id', session.user.id)
        .single();
      if (!active) return;
      if (error) {
        setRequiresUsername(false);
        return;
      }
      const profileUsername = (data as { username: string | null } | null)?.username ?? null;
      const metadata =
        (session.user.user_metadata as AuthMetadata | null);
      const appMetadata =
        (session.user.app_metadata as AppMetadata | null);
      const metadataUsername = metadata?.username ?? null;
      const metadataSet = Boolean(metadata?.username_set);
      const isGoogle =
        appMetadata?.provider === 'google' ||
        Boolean(appMetadata?.providers?.includes('google'));
      const defaultUsername = deriveDefaultUsername(session.user.email);
      const usesDefault =
        Boolean(profileUsername) &&
        Boolean(defaultUsername) &&
        profileUsername?.toLowerCase() === defaultUsername?.toLowerCase();
      const inferredSet =
        Boolean(profileUsername) &&
        Boolean(metadataUsername) &&
        profileUsername === metadataUsername &&
        !usesDefault;
      const hasCustomUsername = metadataSet || inferredSet;
      setRequiresUsername(isGoogle && !hasCustomUsername);
    };
    checkUsername();
    return () => {
      active = false;
    };
  }, [location.pathname, session]);

  useEffect(() => {
    let cancelled = false;
    const loadAdminStatus = async () => {
      if (!session) {
        setIsAdmin(false);
        return;
      }
      const { data, error } = await supabase
        .from('profiles')
        .select('is_admin')
        .eq('id', session.user.id)
        .single();
      if (cancelled) return;
      if (error) {
        setIsAdmin(false);
        return;
      }
      setIsAdmin(Boolean((data as { is_admin?: boolean | null } | null)?.is_admin));
    };
    void loadAdminStatus();
    return () => {
      cancelled = true;
    };
  }, [session]);

  useEffect(() => {
    if (!isAdmin) {
      setAdminModeEnabled(false);
      window.localStorage.removeItem('bw-admin-mode');
      return;
    }
    const stored = window.localStorage.getItem('bw-admin-mode') === '1';
    setAdminModeEnabled(stored);
  }, [isAdmin]);

  useEffect(() => {
    if (!session) return;
    if (location.pathname.startsWith('/admin') && (!isAdmin || !adminModeEnabled)) {
      navigate('/profile', { replace: true });
    }
  }, [adminModeEnabled, isAdmin, location.pathname, navigate, session]);

  useEffect(() => {
    if (!session || isLoginRoute || isLegalRoute || requiresConsent || requiresUsername || location.pathname.startsWith('/admin')) {
      setShowFeatureAnnouncement(false);
      return;
    }

    let cancelled = false;
    const loadFeatureAnnouncementState = async () => {
      const { data, error } = await supabase
        .from('user_feature_announcements')
        .select('seen_at')
        .eq('user_id', session.user.id)
        .eq('announcement_id', FEATURE_ANNOUNCEMENT_ID)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        console.error('Error loading feature announcement state', error);
        setShowFeatureAnnouncement(false);
        return;
      }

      if (data) {
        setShowFeatureAnnouncement(false);
        return;
      }

      setShowFeatureAnnouncement(true);
    };

    void loadFeatureAnnouncementState();

    return () => {
      cancelled = true;
    };
  }, [isLoginRoute, isLegalRoute, location.pathname, requiresConsent, requiresUsername, session]);

  useEffect(() => {
    if (!session || !requiresUsername || isLegalRoute || requiresConsent) return;
    if (location.pathname === '/setup-username' || location.pathname === '/reset-password') return;
    navigate('/setup-username', { replace: true });
  }, [isLegalRoute, location.pathname, navigate, requiresConsent, requiresUsername, session]);

  // Auth
  useEffect(() => {
    let active = true;
    let receivedAuthEvent = false;
    const applySession = (next: Session | null) => {
      activateNativeCache(next?.user.id ?? null);
      setSession(next);
    };
    const init = async () => {
      const { data } = await supabase.auth.getSession();
      if (active && !receivedAuthEvent) applySession(data.session ?? null);
    };

    init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!active) return;
      receivedAuthEvent = true;
      applySession(newSession ?? null);
      if (event === 'PASSWORD_RECOVERY') {
        navigate('/reset-password', { replace: true });
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [navigate]);

  const toggleTheme = () =>
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  useEffect(() => {
    if (location.pathname !== '/feed') return;
    const state = location.state as FeedLocationState | null;
    if (!state?.openProfileUserId) return;
    setFeedOpenProfileUserId(state.openProfileUserId);
    navigate(location.pathname, { replace: true, state: {} });
  }, [location.pathname, location.state, navigate]);

  // Public privacy resources must be available even without a session or app installation.
  if (isLegalRoute) return (
    <Suspense fallback={<StartupLogo />}>
      <Routes>
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/delete-account" element={<DeleteAccountPage viewerId={session?.user.id} />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/community-guidelines" element={<CommunityGuidelinesPage />} />
      </Routes>
    </Suspense>
  );

  if (session === undefined) {
    return <StartupLogo />;
  }

  // Check authenticated users before mounting pages with publishing or profile editing controls.
  // Recovery and public data-rights resources remain accessible without acceptance.
  if (session && location.pathname !== '/reset-password' && consentStatus?.userId !== session.user.id) return <StartupLogo />;
  if (requiresConsent && session && location.pathname !== '/reset-password') return (
    <Suspense fallback={<StartupLogo />}>
      <CommunityConsent key={session.user.id} onAccepted={() =>
        setConsentStatus({ userId: session.user.id, accepted: true })
      } />
    </Suspense>
  );

  const handleNavigate = (page: 'dashboard' | 'feed' | 'profile' | 'groups' | 'ranking') => {
    const path = page === 'dashboard'
      ? '/'
      : page === 'feed'
        ? '/feed'
        : page === 'ranking'
          ? '/ranking'
          : `/${page}`;
    navigate(path);
  };

  const handleLogin = () => navigate('/login');
  const dismissFeatureAnnouncement = () => {
    if (session) {
      window.localStorage.setItem(getFeatureAnnouncementStorageKey(session.user.id), '1');
      void persistFeatureAnnouncementSeen(session.user.id);
    }
    setShowFeatureAnnouncement(false);
  };
  const handleViewFeatureFeed = () => {
    dismissFeatureAnnouncement();
    navigate('/feed');
  };
  const handleAdminModeChange = (enabled: boolean) => {
    if (!isAdmin) return;
    setAdminModeEnabled(enabled);
    window.localStorage.setItem('bw-admin-mode', enabled ? '1' : '0');
    navigate(enabled ? '/admin/feed' : '/profile');
  };

  const handleOpenUserDashboard = (
    user: { id: string; username: string | null; displayName: string | null },
    options?: { returnPage?: FeedReturnPage; returnProfileUserId?: string | null }
  ) => {
    const returnTo = options?.returnPage === 'profile'
      ? '/profile'
      : options?.returnPage === 'search'
        ? '/search'
        : '/feed';
    navigate(`/users/${user.id}`, {
      state: {
        returnTo,
        returnProfileUserId: options?.returnProfileUserId ?? null,
      } satisfies UserDashboardLocationState,
    });
  };

  const UserDashboardRoute = () => {
    const { userId } = useParams();
    const routeLocation = useLocation();
    const routeNavigate = useNavigate();
    const routeState = routeLocation.state as UserDashboardLocationState | null;
    const returnTo = routeState?.returnTo ?? '/feed';
    const returnProfileUserId = routeState?.returnProfileUserId ?? null;

    if (!userId) {
      return <Navigate to="/feed" replace />;
    }

    return (
      <UserDashboardPage
        session={session}
        theme={theme}
        onToggleTheme={toggleTheme}
        onNavigate={handleNavigate}
        userId={userId}
        isAdminView={Boolean(routeState?.adminView && isAdmin)}
        onBack={() => {
          if (returnTo === '/feed' && returnProfileUserId) {
            routeNavigate('/feed', { state: { openProfileUserId: returnProfileUserId } });
          } else {
            routeNavigate(returnTo);
          }
        }}
      />
    );
  };

  const PostRoute = () => {
    const { entryId } = useParams();
    const routeLocation = useLocation();
    const routeNavigate = useNavigate();
    const routeState = routeLocation.state as PostLocationState | null;
    const returnTo = routeState?.returnTo ?? '/';

    if (!entryId) {
      return <Navigate to="/" replace />;
    }

    return (
      <PostPage
        session={session}
        entryId={entryId}
        focusCommentId={new URLSearchParams(routeLocation.search).get('comment')}
        onOpenProfile={(userId) => routeNavigate(`/users/${userId}`)}
        onBack={() => routeNavigate(returnTo)}
      />
    );
  };

  const SavedPostsRoute = () => {
    const routeNavigate = useNavigate();
    return (
      <SavedPostsPage
        session={session}
        onBack={() => routeNavigate('/profile')}
      />
    );
  };

  return (
    <NativeCacheContext.Provider
      key={Capacitor.isNativePlatform() ? session?.user.id ?? "guest" : "web"}
      value={adminModeEnabled || location.pathname.startsWith("/admin") ? null : getActiveNativeCache(session?.user.id)}
    >
      <RegisterAlsoContext.Provider value={session && !isModerationRoute(location.pathname, location.state) ? { session, theme } : null}>
      <Suspense fallback={<StartupLogo />}>
      <Routes key={socialRevision}>
        <Route
          path="/"
          element={
            session ? (
              <Dashboard
                session={session}
                theme={theme}
                onToggleTheme={toggleTheme}
                onNavigate={handleNavigate}
              />
            ) : (
              <LandingPage onLogin={handleLogin} />
            )
          }
        />
        <Route path="/:landingLocale" element={getLandingLanguage(location.pathname) ? (
          <LandingPage onLogin={handleLogin} />
        ) : <Navigate to="/" replace />} />
        <Route
          path="/home"
          element={<Navigate to="/" replace />}
        />
        <Route
          path="/feed"
          element={
            <FeedPage
              session={session}
              theme={theme}
              onToggleTheme={toggleTheme}
              onNavigate={handleNavigate}
              focusedUser={feedFocusUser}
              onFocusedUserChange={(user) => setFeedFocusUser(user)}
              returnPage="feed"
              openProfileUserId={feedOpenProfileUserId}
              onProfileModalConsumed={() => setFeedOpenProfileUserId(null)}
              onOpenUserDashboard={handleOpenUserDashboard}
              onRequireLogin={handleLogin}
              lockedPreview={<FeedPlaceholder />}
            />
          }
        />
        <Route
          path="/search"
          element={
            <SearchPage
              session={session}
              theme={theme}
              onRequireLogin={handleLogin}
              onOpenUserDashboard={handleOpenUserDashboard}
            />
          }
        />
        <Route path="/burgers/:restaurantId/:burgerId" element={<BurgerDetailPage viewerId={session?.user.id} />} />
        <Route
          path="/profile"
          element={
            session ? (
              <UserDashboardPage
                key={session.user.id}
                session={session}
                theme={theme}
                onToggleTheme={toggleTheme}
                onNavigate={handleNavigate}
                userId={session.user.id}
                isOwnProfile
                onOpenSettings={() => navigate('/profile/settings')}
              />
            ) : (
              <LockedPage
                title={t('locked.profileTitle')}
                subtitle={t('locked.profileSubtitle')}
                onLogin={handleLogin}
                preview={<ProfilePlaceholder />}
              />
            )
          }
        />
        <Route
          path="/more"
          element={
            session ? (
              <MorePage session={session} />
            ) : (
              <LockedPage
                title={t('more.title')}
                subtitle={t('more.lockedSubtitle')}
                onLogin={handleLogin}
                preview={<GroupsPlaceholder />}
              />
            )
          }
        />
        <Route
          path="/profile/settings"
          element={
            session ? (
              <ProfilePage
                key={session.user.id}
                session={session}
                theme={theme}
                onToggleTheme={toggleTheme}
                adminModeEnabled={adminModeEnabled}
                onAdminModeChange={handleAdminModeChange}
                onOpenUserDashboard={(user) =>
                  handleOpenUserDashboard(user, { returnPage: 'profile', returnProfileUserId: null })
                }
              />
            ) : (
              <Navigate to="/profile" replace />
            )
          }
        />
        <Route
          path="/profile/blocked-users"
          element={session ? <BlockedUsersPage key={session.user.id} viewerId={session.user.id} /> : <Navigate to="/profile" replace />}
        />
        <Route
          path="/groups"
          element={
            session ? (
              <GroupsPage
                session={session}
                theme={theme}
                onToggleTheme={toggleTheme}
                onNavigate={handleNavigate}
              />
            ) : (
              <LockedPage
                title={t('locked.section')}
                subtitle={t('locked.groupsSubtitle')}
                onLogin={handleLogin}
                preview={<GroupsPlaceholder />}
              />
            )
          }
        />
        <Route
          path="/ranking"
          element={
            session ? (
              <GlobalRankingPage session={session} />
            ) : (
              <LockedPage
                title={t('locked.section')}
                subtitle={t('locked.groupsSubtitle')}
                onLogin={handleLogin}
                preview={<GroupsPlaceholder />}
              />
            )
          }
        />
        <Route
          path="/groups/:groupId"
          element={
            session ? (
              <GroupRoute
                session={session}
                theme={theme}
                onToggleTheme={toggleTheme}
              />
            ) : (
              <LockedPage
                title={t('locked.section')}
                subtitle={t('locked.groupSubtitle')}
                onLogin={handleLogin}
                preview={<GroupsPlaceholder />}
              />
            )
          }
        />
        <Route path="/users/:userId" element={<UserDashboardRoute />} />
        <Route path="/posts/:entryId" element={<PostRoute />} />
        <Route
          path="/saved"
          element={
            session ? (
              <SavedPostsRoute />
            ) : (
              <LockedPage
                title={t('locked.section')}
                subtitle={t('locked.savedSubtitle')}
                onLogin={handleLogin}
                preview={<FeedPlaceholder />}
              />
            )
          }
        />
        <Route
          path="/burger-wishlist"
          element={
            session ? (
              <BurgerWishlistRoute session={session} />
            ) : (
              <LockedPage
                title={t('burgerWishlist.pageTitle', { defaultValue: 'Burgers to try' })}
                subtitle={t('burgerWishlist.lockedSubtitle', { defaultValue: 'Log in to see your burger wishlist.' })}
                onLogin={handleLogin}
                preview={<FeedPlaceholder />}
              />
            )
          }
        />
        <Route
          path="/burger-calendar"
          element={
            session ? (
              <BurgerCalendarRoute session={session} />
            ) : (
              <LockedPage
                title={t('burgerCalendar.title', { defaultValue: 'Burger Calendar' })}
                subtitle={t('burgerCalendar.lockedSubtitle', { defaultValue: 'Log in to see your burger calendar.' })}
                onLogin={handleLogin}
                preview={<FeedPlaceholder />}
              />
            )
          }
        />
        <Route
          path="/restaurants"
          element={<Navigate to="/search" replace />}
        />
        <Route
          path="/my-top-burgers"
          element={
            session ? (
              <MyTopBurgersRoute session={session} />
            ) : (
              <LockedPage
                title={t('myTopBurgers.title', { defaultValue: 'Mi top burgers' })}
                subtitle={t('myTopBurgers.lockedSubtitle', { defaultValue: 'Inicia sesión para ver tu ranking personal de hamburguesas.' })}
                onLogin={handleLogin}
                preview={<FeedPlaceholder />}
              />
            )
          }
        />
        <Route
          path="/wrapped"
          element={
            wrappedYear === null ? <Navigate to="/" replace /> : session ? (
              <WrappedPreviewPage year={wrappedYear} key={`${session.user.id}:${wrappedYear}`} session={session} />
            ) : (
              <LockedPage
                title={t('common.wrapped', { defaultValue: 'Wrapped' })}
                subtitle={t('locked.section')}
                onLogin={handleLogin}
                preview={<FeedPlaceholder />}
              />
            )
          }
        />
        <Route
          path="/login"
          element={session ? <Navigate to="/" replace /> : <AuthScreen />}
        />
        <Route
          path="/setup-username"
          element={session ? <UsernameSetupScreen /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/admin/feed"
          element={session && isAdmin && adminModeEnabled ? <AdminFeedPage session={session} /> : <Navigate to="/profile" replace />}
        />
        <Route
          path="/admin/users"
          element={session && isAdmin && adminModeEnabled ? <AdminUsersPage session={session} /> : <Navigate to="/profile" replace />}
        />
        <Route
          path="/admin/reports"
          element={session && isAdmin && adminModeEnabled ? <AdminReportsPage session={session} /> : <Navigate to="/profile" replace />}
        />
        <Route
          path="/admin/notifications"
          element={session && isAdmin && adminModeEnabled ? <AdminNotificationsPage session={session} /> : <Navigate to="/profile" replace />}
        />
        <Route path="/reset-password" element={<ResetPasswordScreen />} />
        <Route path="/auth" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
      <Snackbar
        open={blockNotice !== null}
        autoHideDuration={5000}
        onClose={(_event, reason) => { if (reason !== 'clickaway') setBlockNotice(null); }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ '&.MuiSnackbar-root': { bottom: 'var(--bw-mobile-nav-clearance)', '@media (min-width: 900px)': { bottom: 24 } } }}
      >
        <div className="bw-report-snackbar" role="status" aria-live="polite">
          <div>{t(blockNotice === 'unblocked' ? 'legal.unblockSuccess' : 'legal.blockSuccess')}</div>
          <button type="button" className="bw-btn bw-btn-ghost" onClick={() => setBlockNotice(null)}>{t('common.close')}</button>
        </div>
      </Snackbar>
      {!isLoginRoute && !isFullScreenRoute && (
        <BottomNav
          session={session}
          onRequireLogin={handleLogin}
          isAdmin={isAdmin}
          adminModeEnabled={adminModeEnabled}
        />
      )}
      <FeatureAnnouncementModal
        open={showFeatureAnnouncement}
        onDismiss={dismissFeatureAnnouncement}
        onViewFeed={handleViewFeatureFeed}
      />
      <PushNotificationPrompt
        userId={session?.user.id ?? null}
        enabled={Boolean(
          session &&
          !isLoginRoute &&
          !requiresUsername &&
          !showFeatureAnnouncement &&
          !location.pathname.startsWith('/admin')
        )}
      />
      </RegisterAlsoContext.Provider>
    </NativeCacheContext.Provider>
  );
}

type GroupRouteProps = {
  session: Session | null;
  theme: Theme;
  onToggleTheme: () => void;
};

function GroupRoute({ session, theme, onToggleTheme }: GroupRouteProps) {
  const { groupId } = useParams();
  const navigate = useNavigate();

  if (!groupId || !session) {
    return <Navigate to="/groups" replace />;
  }

  return (
    <GroupPage
      session={session}
      theme={theme}
      onToggleTheme={onToggleTheme}
      groupId={groupId}
      onBack={() => navigate('/groups')}
    />
  );
}

function MyTopBurgersRoute({ session }: { session: NonNullable<Session> }) {
  const navigate = useNavigate();

  return (
    <MyTopBurgersPage
      session={session}
      onBack={() => navigate(-1)}
    />
  );
}

function BurgerWishlistRoute({ session }: { session: NonNullable<Session> }) {
  const navigate = useNavigate();

  return (
    <BurgerWishlistPage
      session={session}
      onBack={() => navigate(-1)}
    />
  );
}

function BurgerCalendarRoute({ session }: { session: NonNullable<Session> }) {
  const navigate = useNavigate();

  return (
    <BurgerCalendarPage
      session={session}
      onBack={() => navigate('/more')}
    />
  );
}

export default App;

type LockedPageProps = {
  title: string;
  subtitle: string;
  onLogin: () => void;
  preview?: ReactNode;
};

function LockedPage({ title, subtitle, onLogin, preview }: Readonly<LockedPageProps>) {
  const { t } = useTranslation();
  const fallbackPreview = preview ?? (
    <div className="bw-locked-placeholder">
      <div className="bw-locked-row">
        <div className="bw-locked-pill" />
        <div className="bw-locked-pill" />
        <div className="bw-locked-pill" />
      </div>
      <div className="bw-locked-grid">
        <div className="bw-locked-card-skeleton" />
        <div className="bw-locked-card-skeleton" />
        <div className="bw-locked-card-skeleton" />
        <div className="bw-locked-card-skeleton" />
      </div>
      <div className="bw-locked-list">
        <div className="bw-locked-list-item" />
        <div className="bw-locked-list-item" />
        <div className="bw-locked-list-item" />
      </div>
    </div>
  );

  return (
    <AppShell>
      <PageHeader title={title} subtitle={subtitle} />
      <main className="bw-main">
        <LockedContent
          title={t('locked.section')}
          actionLabel={t('locked.action')}
          onLogin={onLogin}
          preview={fallbackPreview}
        />
      </main>
    </AppShell>
  );
}
