import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api.ts';
import type { State } from './types.ts';
import { t } from './i18n/index.ts';

interface Household extends State {
  /** Runs a change, then loads the fresh state. Returns the result, or null if it failed. */
  change: <T = { ok: true }>(method: string, path: string, body?: unknown) => Promise<T | null>;
  refresh: () => void;
  signOut: () => Promise<void>;
  error: string;
  clearError: () => void;
}
const Context = createContext<Household | null>(null);
export const useHousehold = () => useContext(Context)!;

export function HouseholdProvider({ onSignedOut, children }: { onSignedOut: () => Promise<void>; children: ReactNode }) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');

  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) onSignedOut().catch((problem: Error) => setError(problem.message));
    else setError(e instanceof Error ? e.message : t.wentWrong);
  }, [onSignedOut]);
  const latest = useRef(0);
  const load = useCallback(() => {
    const turn = ++latest.current; // an older, slower answer must not replace a newer one
    return api<State>('GET', '/state').then((fresh) => {
      if (turn === latest.current) setState(fresh);
      setError((old) => (old === t.noLink ? '' : old)); // it can be reached again
    }).catch(fail);
  }, [fail]);

  useEffect(() => {
    void load();
    // Someone else in the household may have changed something, or a new day has begun.
    const refresh = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [load]);

  const send: Household['change'] = async (method, path, body) => {
    try {
      setError('');
      const result = await api<any>(method, path, body);
      await load();
      return result;
    } catch (e) {
      fail(e);
      return null;
    }
  };
  // A double click does it once: the second one gets the answer of the first.
  const running = useRef(new Map<string, Promise<any>>());
  const change: Household['change'] = (method, path, body) => {
    const key = JSON.stringify([method, path, body]);
    const sent: Promise<any> = running.current.get(key) ?? send(method, path, body).finally(() => running.current.delete(key));
    running.current.set(key, sent);
    return sent;
  };
  const signOut = async () => {
    await api('POST', '/auth/logout').then(onSignedOut).catch(fail);
  };

  if (!state) return <main className="page"><p className="muted" role="status">{error || t.moment}</p></main>;
  return <Context value={{ ...state, change, refresh: () => void load(), signOut, error, clearError: () => setError('') }}>{children}</Context>;
}
