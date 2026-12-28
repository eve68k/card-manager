const DATABASE_NAME = "card-manager-demo";
const STORE_NAME = "files";

export type BrowserFiles = {
  get(name: string): Promise<Uint8Array | string | undefined>;
  put(name: string, content: Uint8Array | string): Promise<void>;
  delete(name: string): Promise<void>;
  clear(): Promise<void>;
};

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function filesInMemory(): BrowserFiles {
  const files = new Map<string, Uint8Array | string>();
  return {
    get: async (name) => files.get(name),
    put: async (name, content) => void files.set(name, content),
    delete: async (name) => void files.delete(name),
    clear: async () => files.clear(),
  };
}

async function openBrowserFiles(): Promise<BrowserFiles> {
  let database: IDBDatabase;
  try {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    database = await settled(request);
  } catch (error) {
    console.warn("IndexedDB が使えないため、再読み込みするとデモのデータは消えます", error);
    return filesInMemory();
  }
  const store = (mode: IDBTransactionMode) =>
    database.transaction(STORE_NAME, mode).objectStore(STORE_NAME);
  return {
    get: (name) => settled(store("readonly").get(name)),
    put: async (name, content) => void (await settled(store("readwrite").put(content, name))),
    delete: async (name) => void (await settled(store("readwrite").delete(name))),
    clear: async () => void (await settled(store("readwrite").clear())),
  };
}

let opened: Promise<BrowserFiles> | undefined;

export function browserFiles(): Promise<BrowserFiles> {
  opened ??= openBrowserFiles();
  return opened;
}
