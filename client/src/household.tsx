import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, ApiError } from './api.ts';
import type { State } from './types.ts';

interface Household extends State {
  /** Runs a change, then loads the fresh state. Returns the result, or null if it failed. */
  change: <T = { ok: true }>(method: string, path: string, body?: unknown) => Promise<T | null>;
  signOut: () => Promise<void>;
  error: string;
  clearError: () => void;
}
const Context = createContext<Household | null>(null);
export const useHousehold = () => useContext(Context)!;

export function HouseholdProvider({ onSignedOut, children }: { onSignedOut: () => void; children: ReactNode }) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');

  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) onSignedOut();
    else setError(e instanceof Error ? e.message : 'Something went wrong');
  }, [onSignedOut]);
  const load = useCallback(() => api<State>('GET', '/state').then(setState).catch(fail), [fail]);

  useEffect(() => {
    void load();
    // Someone else in the household may have changed something, or a new day has begun.
    const refresh = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [load]);

  const change: Household['change'] = async (method, path, body) => {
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
  const signOut = async () => {
    await api('POST', '/auth/logout').then(onSignedOut).catch(fail);
  };

  if (!state) return <main className="page"><p className="muted" role="status">{error || 'One moment…'}</p></main>;
  return <Context value={{ ...state, change, signOut, error, clearError: () => setError('') }}>{children}</Context>;
}
