import { useSyncExternalStore } from 'react';

function subscribe(listener) {
  window.addEventListener('storage', listener);
  window.addEventListener('preferencechange', listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener('preferencechange', listener);
  };
}

const memory = new Map();

export function useStoredPreference(key, fallback) {
  function read() {
    if (memory.has(key)) return memory.get(key);
    try {
      return localStorage.getItem(key) ?? fallback;
    } catch {
      return fallback;
    }
  }
  const value = useSyncExternalStore(subscribe, read, () => null);
  function update(next) {
    try {
      localStorage.setItem(key, next);
      memory.delete(key);
    } catch {
      memory.set(key, next);
    }
    window.dispatchEvent(new Event('preferencechange'));
  }
  return [value ?? fallback, update, value !== null];
}
