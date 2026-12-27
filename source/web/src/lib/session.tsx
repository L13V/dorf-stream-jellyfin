import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { JellyfinClient, User } from '@dorf/core';
import { cachedUser, keepUser } from './cache';
interface Ctx { client: JellyfinClient; user: User; /** Asks the server for the account again, after a change to it. */ refresh(): Promise<void> }
const SessionContext = createContext<Ctx>(null!);
export const useSession = () => useContext(SessionContext);
export const useClient = () => useContext(SessionContext).client;
export function SessionProvider({ client, onFail, wait, children }: { client: JellyfinClient; onFail(): void; wait: ReactNode; children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => cachedUser(client.userId));
  // Someone seen before starts at once; the server confirms in the background.
  useEffect(() => { let live = true; client.me().then(u => { keepUser(u); if (live) setUser(u); }).catch(() => live && !cachedUser(client.userId) && onFail()); return () => { live = false; }; }, [client]); // eslint-disable-line
  return user ? <SessionContext.Provider value={{ client, user, refresh: () => client.me().then(u => { keepUser(u); setUser(u); }) }}>{children}</SessionContext.Provider> : wait;
}
