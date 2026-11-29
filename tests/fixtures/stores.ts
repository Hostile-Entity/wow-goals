import type { AppStateData } from "../../src/types";

/** Read a database that has not been upgraded, and so has no topics store. */
export async function readStores(db: IDBDatabase): Promise<AppStateData> {
  const names = Array.from(db.objectStoreNames).filter(name => name !== "meta");
  const rows = await Promise.all(names.map(name => new Promise<any[]>((resolve, reject) => {
    const request = db.transaction(name).objectStore(name).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  })));
  return Object.fromEntries(names.map((name, index) =>
    [name, name === "settings" ? rows[index][0] : rows[index]])) as unknown as AppStateData;
}
