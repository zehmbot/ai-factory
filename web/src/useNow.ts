import { useEffect, useState } from 'react';

const SECOND = 1000;

/** The time in milliseconds, kept up to date every second. */
export function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), SECOND);
    return () => clearInterval(timer);
  }, []);
  return now;
}
