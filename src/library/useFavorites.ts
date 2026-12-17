// The favourites of this browser, read again whenever they change, also in another tab.
import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { getDb } from '../storage/db';
import type { Favorite, FavoriteStore } from '../storage/favorites';

export type FavoritesState<T> =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; favorites: readonly Favorite<T>[] };

export function useFavorites<T>(store: FavoriteStore<T>): FavoritesState<T> {
  const [state, setState] = useState<FavoritesState<T>>({ status: 'loading' });
  useEffect(() => {
    const subscription = liveQuery(() => store.list(getDb())).subscribe({
      next: (favorites) => setState({ status: 'ready', favorites }),
      error: (e: unknown) => {
        console.error('The favourites could not be read:', e);
        setState({ status: 'failed' });
      },
    });
    return () => subscription.unsubscribe();
  }, [store]);
  return state;
}
