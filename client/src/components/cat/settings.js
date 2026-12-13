// The desk cat's settings, kept in this browser (localStorage) and shared by the cat and the rail switch.
import { useSyncExternalStore } from 'react';

const KEY = 'yok.cat';
const DEFAULTS = {
  on: true,
  palette: 'orange tabby',
  two: true, // a second cat walks with the first
  palette2: 'gray',
  sound: true,
  stretch: 50, // minutes between stretch reminders; 0 = off
  pomo: '25/5', // focus/rest minutes
};

let state = load();
const subs = new Set();

function load() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function setCat(patch) {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode: keep it for this tab only */
  }
  subs.forEach((f) => f());
}

const subscribe = (f) => {
  subs.add(f);
  // another tab changed it
  const onStorage = (e) => {
    if (e.key === KEY) {
      state = load();
      f();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener('storage', onStorage);
  };
};

export const useCat = () => useSyncExternalStore(subscribe, () => state);
