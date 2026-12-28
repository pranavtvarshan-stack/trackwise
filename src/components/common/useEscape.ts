import { useEffect, useRef } from 'react';

/** Everything open that Escape can close, the top one last. */
const openLayers: object[] = [];

/** Escape closes only the top layer, and nothing underneath it. `isOpen` is for forms that stay mounted while closed. */
export function useEscape(onEscape: () => void, isOpen = true): void {
  const self = useRef({}).current;
  const latest = useRef(onEscape);
  latest.current = onEscape;

  useEffect(() => {
    if (!isOpen) return;
    openLayers.push(self);
    const onKeyDown = (e: KeyboardEvent) => {
      // In an open dropdown, Escape closes only the list
      if (e.key !== 'Escape' || e.target instanceof HTMLOptionElement || openLayers[openLayers.length - 1] !== self) return;
      e.stopImmediatePropagation();
      latest.current();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      openLayers.splice(openLayers.indexOf(self), 1);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [self, isOpen]);
}
