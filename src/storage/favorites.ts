// Favourites (plan 4, stage 4.6; decision 30): symbols, and lines and areas (stage 5.4b), that the user saved
// with a name, kept in this browser for all projects and never in a project file. Like projects, they are
// checked when read back: a record that cannot be read is listed as damaged, never repaired or removed.
// Whether the standard allows it is for the library to say, because that needs the code list.
import type { Table } from 'dexie';
import { z } from 'zod';
import type { NewGraphic, NewSymbol } from '../canvas/objectOps';
import { uuidv7 } from '../model/ids';
import { SidcSchema } from '../model/schema';
import type { SketchDb, StoredFavorite } from './db';

const base = {
  id: z.string(),
  name: z.string().trim().min(1),
  /** The place in the list. */
  order: z.number(),
  sidc: SidcSchema,
  modifiers: z.record(z.string(), z.string()),
};
const SymbolSchema = z.strictObject({
  ...base,
  rotation: z.number().optional(),
  sizeMm: z.number().positive(),
});
const GraphicSchema = z.strictObject({
  ...base,
  labelMm: z.number().positive().optional(),
  tactical: z.boolean().optional(),
  smooth: z.boolean().optional(),
  textTop: z.boolean().optional(),
});

export interface Favorite<T> {
  id: string;
  name: string;
  /** Missing when the record cannot be read. */
  item?: T;
}

export interface FavoriteStore<T> {
  list(db: SketchDb): Promise<Favorite<T>[]>;
  /** Saves at the end of the list; gives the new id. */
  add(db: SketchDb, name: string, item: T): Promise<string>;
  rename(db: SketchDb, id: string, name: string): Promise<void>;
  remove(db: SketchDb, id: string): Promise<void>;
  /** Moves a favourite one place up or down; at the edge nothing happens. */
  move(db: SketchDb, id: string, direction: 'up' | 'down'): Promise<void>;
}

const orderOf = (r: StoredFavorite) => (typeof r.order === 'number' ? r.order : Infinity);

/** The records in the user's order; a newer one last where the order does not tell. */
async function sorted(table: Table<StoredFavorite, string>): Promise<StoredFavorite[]> {
  const records = await table.toArray(); // by id, so by age
  // Infinity - Infinity is NaN, so no subtraction.
  return records.sort((a, b) => (orderOf(a) === orderOf(b) ? 0 : orderOf(a) < orderOf(b) ? -1 : 1));
}

function favoriteStore<T, R extends { id: string; name: string; order: number }>(
  tableOf: (db: SketchDb) => Table<StoredFavorite, string>,
  schema: z.ZodType<R>,
  toItem: (record: R) => T,
  toFields: (item: T) => Record<string, unknown>,
): FavoriteStore<T> {
  return {
    async list(db) {
      return (await sorted(tableOf(db))).map((r): Favorite<T> => {
        const parsed = schema.safeParse(r);
        if (!parsed.success) return { id: r.id, name: typeof r.name === 'string' ? r.name : '' };
        return { id: parsed.data.id, name: parsed.data.name, item: toItem(parsed.data) };
      });
    },
    async add(db, name, item) {
      const table = tableOf(db);
      const id = uuidv7();
      await db.transaction('rw', table, async () => {
        const last = (await sorted(table)).map(orderOf).filter(Number.isFinite).at(-1) ?? -1;
        // Checked before it is written, so that the app never stores what it cannot read back.
        await table.add({ ...schema.parse({ id, name, order: last + 1, ...toFields(item) }) });
      });
      return id;
    },
    async rename(db, id, name) {
      await tableOf(db).update(id, { name });
    },
    async remove(db, id) {
      await tableOf(db).delete(id);
    },
    async move(db, id, direction) {
      const table = tableOf(db);
      await db.transaction('rw', table, async () => {
        const ids = (await sorted(table)).map((r) => r.id);
        const from = ids.indexOf(id);
        const to = from + (direction === 'up' ? -1 : 1);
        if (from < 0 || to < 0 || to >= ids.length) return;
        ids.splice(to, 0, ...ids.splice(from, 1));
        await Promise.all(ids.map((key, order) => table.update(key, { order })));
      });
    },
  };
}

export const symbolStore = favoriteStore<NewSymbol, z.infer<typeof SymbolSchema>>(
  (db) => db.favorites,
  SymbolSchema,
  ({ sidc, modifiers, rotation, sizeMm }) => ({
    config: { sidc, modifiers, ...(rotation === undefined ? {} : { rotation }) },
    sizeMm,
  }),
  ({ config: { sidc, modifiers, rotation }, sizeMm }) => ({
    sidc,
    modifiers: { ...modifiers },
    ...(rotation ? { rotation } : {}),
    sizeMm,
  }),
);

export const graphicStore = favoriteStore<NewGraphic, z.infer<typeof GraphicSchema>>(
  (db) => db.graphicFavorites,
  GraphicSchema,
  ({ sidc, modifiers, labelMm, tactical, smooth, textTop }) => ({
    sidc,
    modifiers,
    ...(labelMm === undefined ? {} : { labelMm }),
    ...(tactical ? { tactical } : {}),
    ...(smooth ? { smooth } : {}),
    ...(textTop ? { textTop } : {}),
  }),
  // Only these: a placed one also has its points and its layer.
  ({ sidc, modifiers, labelMm, tactical, smooth, textTop }) => ({
    sidc,
    modifiers: { ...modifiers },
    ...(labelMm === undefined ? {} : { labelMm }),
    ...(tactical ? { tactical } : {}),
    ...(smooth ? { smooth } : {}),
    ...(textTop ? { textTop } : {}),
  }),
);
