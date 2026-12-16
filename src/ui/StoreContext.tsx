import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { StoreApi } from 'zustand';
import { rosterStore, type RosterStoreState } from './store';

const StoreCtx = createContext<StoreApi<RosterStoreState>>(rosterStore);

export function StoreProvider({
  store = rosterStore,
  children,
}: {
  store?: StoreApi<RosterStoreState>;
  children: ReactNode;
}) {
  return <StoreCtx.Provider value={store}>{children}</StoreCtx.Provider>;
}

export function useRoster<T>(selector: (state: RosterStoreState) => T): T {
  const store = useContext(StoreCtx);
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(store.getState()),
  );
}
