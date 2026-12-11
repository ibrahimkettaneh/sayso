import { isPhotoName } from "./model";

// A browser has no app folder, so photos live in IndexedDB and are shown
// through object URLs made once at start-up.
const urls = new Map<string, string>();
let database: Promise<IDBDatabase> | undefined;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
const TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
};

function open() {
  return (database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("sayso-photos", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("photos");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}
async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = action(db.transaction("photos", mode).objectStore("photos"));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function initPhotos() {
  const [names, blobs] = await Promise.all([
    run("readonly", (store) => store.getAllKeys()),
    run<Blob[]>("readonly", (store) => store.getAll()),
  ]);
  names.forEach((name, i) => {
    if (!urls.has(String(name))) urls.set(String(name), URL.createObjectURL(blobs[i]));
  });
}

export const myWordImage = (photo: string) => ({ uri: urls.get(photo) ?? "" });

export async function putPhoto(name: string, blob: Blob) {
  await run("readwrite", (store) => store.put(blob, name));
  urls.set(name, URL.createObjectURL(blob));
}

export async function storePhoto(photo?: string) {
  if (!photo || isPhotoName(photo)) return photo;
  try {
    const blob = await (await fetch(photo)).blob();
    const name = `${newId()}${TYPES[blob.type] ?? ".jpg"}`;
    await putPhoto(name, blob);
    return name;
  } catch {
    throw new Error("The photo could not be saved. Try another photo.");
  }
}

export function dropPhoto(photo?: string) {
  if (!photo || !isPhotoName(photo)) return;
  const url = urls.get(photo);
  if (url) URL.revokeObjectURL(url);
  urls.delete(photo);
  void run("readwrite", (store) => store.delete(photo)).catch(() => {});
}

export const getPhoto = (name: string) =>
  run<Blob | undefined>("readonly", (store) => store.get(name));

export async function pictureFromBase64(base64: string, mimeType: string) {
  return `data:${mimeType};base64,${base64}`;
}
