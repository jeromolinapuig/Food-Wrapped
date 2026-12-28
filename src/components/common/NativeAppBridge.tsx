import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { App as NativeApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { isNativeApp, nativeAuthEnabled, parseNativeAuthCallback } from '../../lib/platform';
import { supabase } from '../../lib/supabaseClient';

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
      if (nativeAuthEnabled()) {
        await keep(NativeApp.addListener('appUrlOpen', ({ url }) => { void handleUrl(url); }));
        const launch = await NativeApp.getLaunchUrl();
        if (!disposed && launch?.url) void handleUrl(launch.url);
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
