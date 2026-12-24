import { useEffect, useState } from 'react';

export function getAnnualWrappedYear(now = new Date()) {
  if (import.meta.env.VITE_ANNUAL_WRAPPED_ENABLED !== 'true') return null;
  if (now.getMonth() === 0) return now.getFullYear() - 1;
  if (now.getMonth() === 11 && now.getDate() >= 15) return now.getFullYear();
  return null;
}

export function useAnnualWrappedYear() {
  const [year, setYear] = useState(() => getAnnualWrappedYear());

  useEffect(() => {
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      const now = new Date();
      setYear(getAnnualWrappedYear(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime());
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  return year;
}
