// What the app remembers, in the browser's own database (IndexedDB), so it works the same in the iOS app and in a browser:
// the paints you own, your last settings, and saved paintings (photo, focus, recipes).
import type { Mix, RGB, Settings } from "./types";

/** A paint as the painting remembers it, so a recipe still reads right if the paint data later drops or renames that paint. */
export interface Kept { key: string; label: string; rgb: RGB }
/** `w`, `h`: the working size of `labels` and `focus`. `settings`: what this mix was made with. `paints`: by the paint ids used in `mix`. */
export interface Painting { id: string; name: string; created: number; photo: Blob; thumb: string; w: number; h: number; focus: Uint8Array | null; settings: Settings; colors: number[][]; weights: number[]; labels: Uint8Array; mix: Mix; paints: Record<number, Kept> }

const open = () => new Promise<IDBDatabase>((ok, fail) => { const r = indexedDB.open("mix-and-paint", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("kv"); r.result.createObjectStore("paintings", { keyPath: "id" }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
let db: Promise<IDBDatabase> | null = null;
const run = async <T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest) => { const d = await (db ??= open());
  // Settled when the whole transaction is: a write only counts once it is on disk.
  return new Promise<T>((ok, fail) => { const tx = d.transaction(store, mode), r = f(tx.objectStore(store)); tx.oncomplete = () => ok(r.result as T); tx.onerror = tx.onabort = () => fail(tx.error || r.error || new Error("The app could not save.")); }); };

export const kv = {
  get: <T>(key: string) => run<T | undefined>("kv", "readonly", s => s.get(key)),
  set: (key: string, value: unknown) => run<void>("kv", "readwrite", s => s.put(value, key)),
};
export const paintings = {
  all: async () => (await run<Painting[]>("paintings", "readonly", s => s.getAll())).sort((a, b) => b.created - a.created),
  save: (p: Painting) => run<void>("paintings", "readwrite", s => s.put(p)),
  remove: (id: string) => run<void>("paintings", "readwrite", s => s.delete(id)),
};
