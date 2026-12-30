import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from '@mui/material/styles';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import './lib/i18n';

import App from './App.tsx';
import { Analytics } from '@vercel/analytics/react';
import { PreferencesProvider } from './context/PreferencesProvider';
import { isNativeApp } from './lib/platform';
import { NativeAppBridge } from './components/common/NativeAppBridge';
import { interactionTheme } from './theme';

const heartAvatarEnabled = String(import.meta.env.VITE_HEART_AVATAR ?? '').toLowerCase() === 'true';
if (heartAvatarEnabled) {
  document.documentElement.dataset.avatarShape = 'heart';
} else {
  delete document.documentElement.dataset.avatarShape;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <PreferencesProvider>
        <ThemeProvider theme={interactionTheme}>
          <App />
        </ThemeProvider>
        {isNativeApp() ? <NativeAppBridge /> : <Analytics />}
      </PreferencesProvider>
    </BrowserRouter>
  </StrictMode>,
)

if (!isNativeApp() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.error('Service worker registration failed:', err);
    });
  });
}
