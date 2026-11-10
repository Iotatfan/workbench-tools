import { useEffect, useState, useSyncExternalStore } from 'react';
import { rateLimits, type Operation } from '../api/client';

export function useCooldown(operation: Operation) {
  const until = useSyncExternalStore(rateLimits.subscribe, () =>
    rateLimits.until(operation),
  );
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (until <= Date.now()) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= until) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}
