import { useEffect, useState } from 'react';
import { waitMs } from '../../services/appLock';

/** Seconds left before another PIN may be tried. `recheck` it after a wrong one. */
export function useLockWait(): { seconds: number; recheck: () => void } {
  const [seconds, setSeconds] = useState(() => Math.ceil(waitMs() / 1000));
  const recheck = () => setSeconds(Math.ceil(waitMs() / 1000));
  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setInterval(recheck, 1000);
    return () => clearInterval(timer);
  }, [seconds > 0]);
  return { seconds, recheck };
}

export const waitText = (seconds: number): string =>
  `Too many wrong PINs. Try again in ${seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : `${seconds} s`}.`;
