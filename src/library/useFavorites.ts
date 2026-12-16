// The favourites of this browser, read again whenever they change, also in another tab.
import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { getDb } from '../storage/db';
import { listFavorites, type Favorite } from '../storage/favorites';

export type FavoritesState =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; favorites: readonly Favorite[] };

export function useFavorites(): FavoritesState {
  const [state, setState] = useState<FavoritesState>({ status: 'loading' });
  useEffect(() => {
    const subscription = liveQuery(() => listFavorites(getDb())).subscribe({
      next: (favorites) => setState({ status: 'ready', favorites }),
      error: (e: unknown) => {
        console.error('The favourites could not be read:', e);
        setState({ status: 'failed' });
      },
    });
    return () => subscription.unsubscribe();
  }, []);
  return state;
}
