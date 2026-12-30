import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { App as NativeApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { androidPushEnabled } from '../../lib/nativePushNotifications';
import { isNativeApp, nativeAuthEnabled, parseNativeAuthCallback, parsePushNavigation } from '../../lib/platform';
import { supabase } from '../../lib/supabaseClient';
import { notifyInboxActivity, notifyInboxRefresh } from '../../lib/notificationEvents';

// A cold start can deliver the same callback via both getLaunchUrl and appUrlOpen.
const handledCodes = new Set<string>();

export function NativeAppBridge() {
  const navigate = useNavigate();

  useEffect(() => {
    if (!isNativeApp()) return;
    let disposed = false;
    const handles: PluginListenerHandle[] = [];
    const keep = async (promise: Promise<PluginListenerHandle>) => {
      const handle = await promise;
      if (disposed) await handle.remove();
      else handles.push(handle);
    };

    const handleUrl = async (url: string) => {
      if (!nativeAuthEnabled()) return;
      const callback = parseNativeAuthCallback(url);
      if (!callback) return;
      if (callback.code && handledCodes.has(callback.code)) return;
      if (callback.code) handledCodes.add(callback.code);
      try {
        if (!callback.code) throw new Error('Missing authorization code');
        const { error, data } = await supabase.auth.exchangeCodeForSession(callback.code);
        if (error || !data.session) throw new Error('Unable to exchange authorization code');
        navigate(callback.path === '/reset-password' ? '/reset-password' : '/', { replace: true });
      } catch {
        // Do not log callback URLs or auth codes.
        navigate('/login?nativeAuthError=1', { replace: true });
      } finally {
        if (Capacitor.getPlatform() === 'ios') await Browser.close().catch(() => undefined);
      }
    };

    const start = async () => {
      await keep(NativeApp.addListener('appStateChange', ({ isActive }) => {
        notifyInboxActivity(isActive);
      }));
      if (disposed) return;
      if (nativeAuthEnabled()) {
        await keep(NativeApp.addListener('appUrlOpen', ({ url }) => { void handleUrl(url); }));
        const launch = await NativeApp.getLaunchUrl();
        if (!disposed && launch?.url) void handleUrl(launch.url);
      }
      if (androidPushEnabled() && !disposed) {
        await keep(PushNotifications.addListener('pushNotificationReceived', () => notifyInboxRefresh()));
        await keep(PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
          const path = parsePushNavigation(notification.data?.url);
          if (!path) return;
          void supabase.auth.getSession().then(({ data }) => {
            if (disposed || !data.session) return;
            if (notification.data?.recipientId && notification.data.recipientId !== data.session.user.id) return;
            navigate(path);
          }).catch(() => undefined);
        }));
      }
      if (Capacitor.getPlatform() === 'android' && !disposed) {
        await keep(NativeApp.addListener('backButton', ({ canGoBack }) => {
          if (canGoBack) window.history.back();
          else void NativeApp.minimizeApp().catch(() => undefined);
        }));
      }
    };
    void start().catch(() => console.error('Could not initialize native app listeners'));
    return () => {
      disposed = true;
      handles.forEach((handle) => { void handle.remove(); });
    };
  }, [navigate]);
  return null;
}
