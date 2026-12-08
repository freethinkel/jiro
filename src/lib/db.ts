// A key-value store in IndexedDB. It can be missing (private windows, blocked storage): reads then come back empty and
// writes do nothing, so the app still works, only without its cache.

let db: Promise<IDBDatabase> | undefined;

const open = () =>
	new Promise<IDBDatabase>((ok, fail) => {
		const r = indexedDB.open('jiro', 1);
		r.onupgradeneeded = () => r.result.createObjectStore('kv');
		r.onsuccess = () => ok(r.result);
		r.onerror = () => fail(r.error);
	});

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
	return (db ??= open()).then(
		(d) =>
			new Promise<T>((ok, fail) => {
				const r = fn(d.transaction('kv', mode).objectStore('kv'));
				r.onsuccess = () => ok(r.result);
				r.onerror = () => fail(r.error);
			})
	);
}

export const get = <T>(key: string) => run<T | undefined>('readonly', (s) => s.get(key)).catch(() => undefined);
export const set = (key: string, value: unknown) => run('readwrite', (s) => s.put(value, key)).catch(() => {});
export const clear = () => run('readwrite', (s) => s.clear()).catch(() => {});
