'use client';
import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

import { useStoredPreference } from './useStoredPreference';

const ThemeContext = createContext({ theme: 'light', toggle: () => {} });

export function ThemeProvider({ children }) {
  const [theme, setTheme, ready] = useStoredPreference('theme', 'light');
  const activeReveal = useRef(null);
  const fallbackTimer = useRef(null);
  useLayoutEffect(() => {
    // Preserve the pre-paint theme until the browser snapshot is available.
    if (ready) document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme, ready]);

  function toggle(event) {
    const root = document.documentElement;
    // Read the current theme inside the update, even if clicks arrive before a frame.
    const apply = () => flushSync(() => setTheme(root.classList.contains('dark') ? 'light' : 'dark'));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply();
      return;
    }
    if (!document.startViewTransition) {
      clearTimeout(fallbackTimer.current);
      root.dataset.themeFade = '';
      apply();
      fallbackTimer.current = setTimeout(() => { delete root.dataset.themeFade; }, 240);
      return;
    }

    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.style.setProperty('--lf-reveal-origin', `${x}px ${y}px`);
    root.style.setProperty('--lf-reveal-radius', `${Math.ceil(radius)}px`);
    root.dataset.themeReveal = '';
    const reveal = document.startViewTransition(apply);
    activeReveal.current = reveal;
    // A second click can supersede the first transition before its first frame.
    reveal.ready.catch(error => {
      if (error.name !== 'AbortError') console.error(error);
    });
    reveal.finished.finally(() => {
      if (activeReveal.current !== reveal) return;
      activeReveal.current = null;
      delete root.dataset.themeReveal;
      root.style.removeProperty('--lf-reveal-origin');
      root.style.removeProperty('--lf-reveal-radius');
    });
  }

  return (
    <ThemeContext.Provider value={{ theme, toggle }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
