import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'es.burgerwrapped.app',
  appName: 'Burger Wrapped',
  webDir: 'dist',
  plugins: {
    SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'auto' },
  }
};

export default config;
