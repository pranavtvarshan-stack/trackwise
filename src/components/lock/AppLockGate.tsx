import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clearLeft, isAwayTooLong, isLockKey, markLeft, onLockNow, readLock, shouldLockOnOpen } from '../../services/appLock';
import { LockScreen } from './LockScreen';

/** Shows nothing of the app until it is unlocked, and locks it again after time away. */
export const AppLockGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isLocked, setIsLocked] = useState(() => shouldLockOnOpen());
  /** Stays true after the first unlock, so that locking again does not lose what was being typed. */
  const [hasOpened, setHasOpened] = useState(!isLocked);
  const lockedRef = useRef(isLocked);
  lockedRef.current = isLocked;
  const focusBefore = useRef<HTMLElement | null>(null);

  const lock = useCallback(() => {
    if (lockedRef.current || !readLock()) return;
    lockedRef.current = true;
    focusBefore.current = document.activeElement as HTMLElement | null;
    clearLeft();
    setIsLocked(true);
  }, []);

  const unlock = useCallback(() => {
    setIsLocked(false);
    setHasOpened(true);
  }, []);

  useLayoutEffect(() => {
    document.body.classList.toggle('app-locked', isLocked);
    if (!isLocked) focusBefore.current?.focus?.();
    return () => document.body.classList.remove('app-locked');
  }, [isLocked]);

  // The app's own shortcuts are off while it is locked. Typing in the PIN field still works.
  useEffect(() => {
    if (!isLocked) return;
    const stop = (e: KeyboardEvent) => e.stopPropagation();
    document.body.addEventListener('keydown', stop);
    return () => document.body.removeEventListener('keydown', stop);
  }, [isLocked]);

  useEffect(() => {
    let isLeavingPage = false; // reloading or going to Google, rather than putting the app away
    let timer: ReturnType<typeof setTimeout> | undefined;

    const leave = () => {
      if (!lockedRef.current && readLock()) markLeft();
    };
    const onPageHide = () => {
      isLeavingPage = true;
      leave();
    };
    const onVisibility = () => {
      clearTimeout(timer);
      const settings = readLock();
      if (!settings || isLeavingPage) return;
      if (document.visibilityState === 'hidden') {
        leave();
        if (settings.minutes === 0) lock();
        else timer = setTimeout(lock, settings.minutes * 60_000);
      } else if (isAwayTooLong(settings.minutes)) lock();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      isLeavingPage = false;
      if (e.persisted) onVisibility();
    };
    const onStorage = (e: StorageEvent) => {
      if (isLockKey(e.key) && !readLock()) unlock(); // turned off in another tab
    };

    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisibility);
    const stopListening = onLockNow(lock);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisibility);
      stopListening();
    };
  }, [lock, unlock]);

  return (
    <>
      {hasOpened && children}
      {isLocked && <LockScreen onUnlock={unlock} />}
    </>
  );
};
