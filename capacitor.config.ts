import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'es.burgerwrapped.app',
  appName: 'Burger Wrapped',
  webDir: 'dist',
  plugins: {
    PushNotifications: { presentationOptions: ['sound', 'alert'] },
    SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'auto' },
  }
};

export default config;
