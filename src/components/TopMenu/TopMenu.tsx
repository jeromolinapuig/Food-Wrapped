import { DarkMode, LightMode } from '@mui/icons-material';
import { useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import '../../styles/shared.css';
import './ThemeToggle.css';

type TopMenuProps = {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
};

let activeThemeTransition: Pick<ViewTransition, 'finished'> | undefined;

export function TopMenu({ theme, onToggleTheme }: Readonly<TopMenuProps>) {
  const [hasToggledTheme, setHasToggledTheme] = useState(false);

  const handleToggleTheme = (event: MouseEvent<HTMLButtonElement>) => {
    const updateTheme = () => {
      setHasToggledTheme(true);
      onToggleTheme();
    };

    if (
      typeof document.startViewTransition !== 'function' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      updateTheme();
      return;
    }

    const button = event.currentTarget.getBoundingClientRect();
    const x = button.left + button.width / 2;
    const y = button.top + button.height / 2;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );
    const root = document.documentElement;
    root.style.setProperty('--bw-theme-origin', `${x}px ${y}px`);
    root.style.setProperty('--bw-theme-radius', `${radius}px`);
    root.classList.add('bw-theme-transition');

    const transition = document.startViewTransition(() => flushSync(updateTheme));
    activeThemeTransition = transition;

    const clearTransition = () => {
      if (activeThemeTransition !== transition) return;
      activeThemeTransition = undefined;
      root.classList.remove('bw-theme-transition');
      root.style.removeProperty('--bw-theme-origin');
      root.style.removeProperty('--bw-theme-radius');
    };

    // The browser can skip the animation, for example after a second tap.
    void transition.ready.catch(() => {});
    void transition.finished.then(clearTransition, clearTransition);
  };

  return (
    <button
      type="button"
      className="bw-icon-button bw-theme-toggle"
      data-bw-theme={theme}
      onClick={handleToggleTheme}
      aria-label={`Cambiar a tema ${theme === 'light' ? 'oscuro' : 'claro'}`}
    >
      <span className="bw-theme-toggle-icons" aria-hidden="true">
        <DarkMode className="bw-theme-toggle-moon" />
        <LightMode className="bw-theme-toggle-sun" />
      </span>
      {hasToggledTheme && <span key={theme} className="bw-theme-toggle-pulse" aria-hidden="true" />}
    </button>
  );
}
