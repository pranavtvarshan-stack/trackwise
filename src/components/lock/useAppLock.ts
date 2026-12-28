import { useSyncExternalStore } from 'react';
import { AppLock, lockSnapshot, onLockChange, readLock } from '../../services/appLock';

/** The app lock of this device, or null while it is off. */
export function useAppLock(): AppLock | null {
  const saved = useSyncExternalStore(onLockChange, lockSnapshot);
  return saved === null ? null : readLock();
}
