// Takes people back to where they were in a list, with the same parts open.
import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';

const places = new Map<string, { top: number; open: boolean[] }>();
let here = '';
let origin = ''; // the last page that was not about a single contract

const parts = () => [...document.querySelectorAll<HTMLDetailsElement>('main details')];
const remember = () => void places.set(here, { top: window.scrollY, open: parts().map((d) => d.open) });

/** Where "All contracts" leads: to the list someone came from as they left it, or to all of them. */
export const toList = () => (/^\/contracts(\?|$)/.test(origin) ? { to: origin, state: { back: true } } : { to: '/contracts' });

/** Anything but going back starts at the top. Another choice on the same page moves nothing. */
export function usePlace() {
  const { pathname, search, state } = useLocation();
  const back = useNavigationType() === 'POP' || state?.back === true;
  const before = useRef('');
  useLayoutEffect(() => {
    window.history.scrollRestoration = 'manual'; // the browser would scroll before the page is there
    window.addEventListener('scroll', remember, { passive: true });
    document.addEventListener('toggle', remember, true); // does not bubble
    return () => {
      window.removeEventListener('scroll', remember);
      document.removeEventListener('toggle', remember, true);
    };
  }, []);
  useLayoutEffect(() => {
    here = pathname + search;
    if (!pathname.startsWith('/contracts/')) origin = here;
    const place = back && places.get(here);
    if (place) {
      const now = parts();
      if (now.length === place.open.length) now.forEach((d, i) => { d.open = place.open[i]; }); // otherwise the list has changed
      window.scrollTo(0, place.top);
    } else if (before.current !== pathname) window.scrollTo(0, 0);
    before.current = pathname;
    remember();
  }, [pathname, search]);
}
