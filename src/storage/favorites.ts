// Favourites (plan 4, stage 4.6; decision 30): symbols the user saved with a name, kept in this browser
// for all projects and never in a project file. Like projects, they are checked when read back: a record
// that cannot be read is listed as damaged, never repaired or removed. Whether the standard allows the
// symbol is for the library to say (`validateSymbol`), because that needs the code list.
import { z } from 'zod';
import type { NewSymbol } from '../canvas/objectOps';
import { uuidv7 } from '../model/ids';
import { SidcSchema } from '../model/schema';
import type { SketchDb, StoredFavorite } from './db';

const FavoriteSchema = z.strictObject({
  id: z.string(),
  name: z.string().trim().min(1),
  /** The place in the list. */
  order: z.number(),
  sidc: SidcSchema,
  modifiers: z.record(z.string(), z.string()),
  rotation: z.number().optional(),
  sizeMm: z.number().positive(),
});

export interface Favorite {
  id: string;
  name: string;
  /** Missing when the record cannot be read. */
  symbol?: NewSymbol;
}

const orderOf = (r: StoredFavorite) => (typeof r.order === 'number' ? r.order : Infinity);

/** The records in the user's order; a newer one last where the order does not tell. */
async function sorted(db: SketchDb): Promise<StoredFavorite[]> {
  const records = await db.favorites.toArray(); // by id, so by age
  // Infinity - Infinity is NaN, so no subtraction.
  return records.sort((a, b) => (orderOf(a) === orderOf(b) ? 0 : orderOf(a) < orderOf(b) ? -1 : 1));
}

export async function listFavorites(db: SketchDb): Promise<Favorite[]> {
  return (await sorted(db)).map((r): Favorite => {
    const parsed = FavoriteSchema.safeParse(r);
    if (!parsed.success) return { id: r.id, name: typeof r.name === 'string' ? r.name : '' };
    const { id, name, sidc, modifiers, rotation, sizeMm } = parsed.data;
    const config = { sidc, modifiers, ...(rotation === undefined ? {} : { rotation }) };
    return { id, name, symbol: { config, sizeMm } };
  });
}

/** Saves a symbol at the end of the list; gives its id. */
export async function addFavorite(
  db: SketchDb,
  name: string,
  { config, sizeMm }: NewSymbol,
  id: string = uuidv7(),
): Promise<string> {
  const { sidc, modifiers, rotation } = config;
  await db.transaction('rw', db.favorites, async () => {
    const last = (await sorted(db)).map(orderOf).filter(Number.isFinite).at(-1) ?? -1;
    const record = { id, name, order: last + 1, sidc, modifiers: { ...modifiers }, sizeMm };
    // Checked before it is written, so that the app never stores what it cannot read back.
    await db.favorites.add(FavoriteSchema.parse(rotation ? { ...record, rotation } : record));
  });
  return id;
}

export async function renameFavorite(db: SketchDb, id: string, name: string): Promise<void> {
  await db.favorites.update(id, { name });
}

export async function deleteFavorite(db: SketchDb, id: string): Promise<void> {
  await db.favorites.delete(id);
}

/** Moves a favourite one place up or down; at the edge nothing happens. */
export async function moveFavorite(db: SketchDb, id: string, direction: 'up' | 'down'): Promise<void> {
  await db.transaction('rw', db.favorites, async () => {
    const ids = (await sorted(db)).map((r) => r.id);
    const from = ids.indexOf(id);
    const to = from + (direction === 'up' ? -1 : 1);
    if (from < 0 || to < 0 || to >= ids.length) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    await Promise.all(ids.map((key, order) => db.favorites.update(key, { order })));
  });
}
