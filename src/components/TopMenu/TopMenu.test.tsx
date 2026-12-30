import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TopMenu } from './TopMenu';

vi.mock('@mui/icons-material', () => ({
  DarkMode: () => null,
  LightMode: () => null,
}));

function mockViewTransition() {
  let finish = () => {};
  const finished = new Promise<void>((resolve) => { finish = resolve; });
  const start = vi.fn((update: ViewTransitionUpdateCallback) => ({
    ready: Promise.resolve().then(update),
    finished,
  }));
  Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });
  return { start, finish };
}

afterEach(() => {
  Reflect.deleteProperty(document, 'startViewTransition');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TopMenu', () => {
  it('muestra aria-label según tema y permite alternar', () => {
    const onToggleTheme = vi.fn();
    render(<TopMenu theme="light" onToggleTheme={onToggleTheme} />);
    const button = screen.getByRole('button', { name: 'Cambiar a tema oscuro' });
    fireEvent.click(button);
    expect(onToggleTheme).toHaveBeenCalledTimes(1);
  });

  it('reveals the theme from the button center and clears the transition after it finishes', async () => {
    const root = document.documentElement;
    const { start, finish } = mockViewTransition();

    function ThemePicker() {
      const [theme, setTheme] = useState<'light' | 'dark'>('light');
      return <TopMenu theme={theme} onToggleTheme={() => setTheme('dark')} />;
    }

    render(<ThemePicker />);
    const button = screen.getByRole('button', { name: 'Cambiar a tema oscuro' });
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 50, 40, 40));

    fireEvent.click(button);
    expect(start).toHaveBeenCalledTimes(1);
    expect(root.style.getPropertyValue('--bw-theme-origin')).toBe('120px 70px');
    expect(root).toHaveClass('bw-theme-transition');

    await act(() => start.mock.results[0].value.ready);
    expect(screen.getByRole('button', { name: 'Cambiar a tema claro' })).toBe(button);

    finish();
    await start.mock.results[0].value.finished;
    expect(root).not.toHaveClass('bw-theme-transition');
    expect(root.style.getPropertyValue('--bw-theme-origin')).toBe('');
    expect(root.style.getPropertyValue('--bw-theme-radius')).toBe('');
  });

  it('applies the theme immediately when reduced motion is requested', () => {
    const { start } = mockViewTransition();
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    const onToggleTheme = vi.fn();
    render(<TopMenu theme="dark" onToggleTheme={onToggleTheme} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar a tema claro' }));

    expect(onToggleTheme).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  });
});
