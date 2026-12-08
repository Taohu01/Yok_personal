import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';

const Ctx = createContext(null);

export function StoreProvider({ children }) {
  const [cards, setCards] = useState(null);
  const [imports, setImports] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [toasts, setToasts] = useState([]);
  const tid = useRef(0);

  const toast = useCallback((message, tone = 'info') => {
    const id = ++tid.current;
    setToasts((t) => [...t, { id, message, tone }]);
    const life = tone === 'error' ? 7000 : 3800;
    // close first (the toast fades out over --toast-close), then drop it
    setTimeout(() => setToasts((t) => t.map((x) => (x.id === id ? { ...x, closing: true } : x))), life);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), life + 300);
  }, []);

  const reloadCards = useCallback(async () => {
    try {
      setCards(await api.cards());
      setLoadError('');
    } catch (e) {
      setLoadError(e.message);
    }
  }, []);

  const reloadImports = useCallback(async () => {
    try {
      setImports(await api.imports());
      setLoadError('');
    } catch (e) {
      setLoadError(e.message);
    }
  }, []);

  const [salesToday, setSalesToday] = useState(null);
  const reloadSalesToday = useCallback(async () => {
    try {
      setSalesToday(await api.salesToday());
    } catch {
      /* the badge is optional */
    }
  }, []);

  // สรุปงานรายวัน: is today written? Checked again on focus and every few minutes (the date rolls over)
  const [dailyStatus, setDailyStatus] = useState(null);
  const reloadDailyStatus = useCallback(async () => {
    try {
      setDailyStatus(await api.dailyStatus());
    } catch {
      /* the reminder is optional */
    }
  }, []);
  useEffect(() => {
    const t = setInterval(reloadDailyStatus, 5 * 60000);
    const onFocus = () => document.visibilityState === 'visible' && reloadDailyStatus();
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [reloadDailyStatus]);

  useEffect(() => {
    reloadDailyStatus();
    reloadCards();
    reloadImports();
    reloadSalesToday();
  }, [reloadCards, reloadImports, reloadSalesToday, reloadDailyStatus]);

  const value = useMemo(
    () => ({ cards, setCards, reloadCards, imports, setImports, reloadImports, salesToday, reloadSalesToday, dailyStatus, setDailyStatus, reloadDailyStatus, toast, toasts, loadError }),
    [cards, reloadCards, imports, reloadImports, salesToday, reloadSalesToday, dailyStatus, reloadDailyStatus, toast, toasts, loadError],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useStore = () => useContext(Ctx);
