/**
 * Scroll memory for list pages.
 *
 * The library and collection pages scroll the window; when you open a song and
 * come back with the browser Back button you should land exactly where you
 * left off. Positions are kept in sessionStorage per page key and only
 * restored after a popstate navigation (Back/Forward) — fresh visits to the
 * library start at the top.
 */
import { useEffect, useRef } from 'react';

const PREFIX = 'open-chords:scroll:';

let poppedNavigation = false;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    poppedNavigation = true;
    // A popstate that no list page claims should not leak into a later visit.
    window.setTimeout(() => {
      poppedNavigation = false;
    }, 600);
  });
}

export function consumePopNavigation(): boolean {
  const value = poppedNavigation;
  poppedNavigation = false;
  return value;
}

export function saveScrollPosition(key: string): void {
  try {
    window.sessionStorage.setItem(PREFIX + key, String(window.scrollY));
  } catch {
    /* storage unavailable */
  }
}

export function readScrollPosition(key: string): number | null {
  try {
    const raw = window.sessionStorage.getItem(PREFIX + key);
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Remember the window scroll position for `key` and restore it when the page
 * re-mounts as the result of a browser Back/Forward navigation.
 * Pass `ready` = true once the page has its content rendered.
 */
export function useScrollMemory(key: string, ready: boolean): void {
  const armedRef = useRef(false);
  const savedRef = useRef<number | null>(null);

  useEffect(() => {
    armedRef.current = false;
    savedRef.current = readScrollPosition(key);
  }, [key]);

  useEffect(() => {
    let raf = 0;
    const listIsScrollable = () => document.documentElement.scrollHeight > window.innerHeight + 2;
    const onScroll = () => {
      if (!armedRef.current || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        // When navigating to the song view the document shrinks to one screen
        // and the browser clamps scrollY to 0 — don't record that as the
        // user's position.
        if (armedRef.current && listIsScrollable()) saveScrollPosition(key);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [key]);

  useEffect(() => {
    if (!ready || armedRef.current) return;
    const isPop = consumePopNavigation();
    const y = savedRef.current;
    if (!isPop || y === null) {
      armedRef.current = true;
      return;
    }
    const restore = () => window.scrollTo(0, y);
    restore();
    armedRef.current = true;
    // Content can still be settling (fonts, images, pagination), so retry.
    const t1 = window.setTimeout(restore, 60);
    const t2 = window.setTimeout(restore, 250);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [key, ready]);
}
