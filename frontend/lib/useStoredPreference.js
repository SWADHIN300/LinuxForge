import { useSyncExternalStore } from 'react';

function subscribe(listener) {
  window.addEventListener('storage', listener);
  window.addEventListener('preferencechange', listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener('preferencechange', listener);
  };
}

export function useStoredPreference(key, fallback) {
  const value = useSyncExternalStore(subscribe, () => localStorage.getItem(key) ?? fallback, () => fallback);
  function update(next) {
    localStorage.setItem(key, next);
    window.dispatchEvent(new Event('preferencechange'));
  }
  return [value, update];
}
