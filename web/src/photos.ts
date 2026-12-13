import { isPhotoName } from "../../shared/model";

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
    const request = action(
      db.transaction("photos", mode).objectStore("photos"),
    );
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * A photo is stored as its bytes and type, not as a Blob: Safari cannot store
 * a Blob in IndexedDB in a private window. Photos saved by the earlier web
 * version are Blobs, and are still read.
 */
type Stored = { bytes: ArrayBuffer; type: string };
function asBlob(value: unknown): Blob | undefined {
  if (value instanceof Blob) return value;
  if (!value || typeof value !== "object") return undefined;
  const { bytes, type } = value as Partial<Stored>;
  return bytes instanceof ArrayBuffer && typeof type === "string"
    ? new Blob([bytes], { type })
    : undefined;
}

export async function initPhotos() {
  const [names, values] = await Promise.all([
    run("readonly", (store) => store.getAllKeys()),
    run<unknown[]>("readonly", (store) => store.getAll()),
  ]);
  names.forEach((name, i) => {
    const blob = asBlob(values[i]);
    if (blob && !urls.has(String(name)))
      urls.set(String(name), URL.createObjectURL(blob));
  });
  // Ask the browser not to clear these under storage pressure. Safari grants
  // it to sites added to the Home Screen.
  void navigator.storage?.persist?.().catch(() => {});
}

/** The address a stored photo can be shown from. */
export const photoUrl = (photo: string) => urls.get(photo) ?? "";
/** The saved photo shown at this address, if it is one. */
export const photoName = (url: string) =>
  [...urls].find(([, value]) => value === url)?.[0];
/** A saved photo's name, or a picture that has only just been picked or drawn. */
export const pictureUrl = (photo: string) =>
  photo.includes("/") ? photo : photoUrl(photo);

export async function putPhoto(name: string, blob: Blob) {
  const stored: Stored = { bytes: await blob.arrayBuffer(), type: blob.type };
  await run("readwrite", (store) => store.put(stored, name));
  urls.set(name, URL.createObjectURL(blob));
}

// Pictures just picked or drawn, shown in the editor before the word is saved.
const fresh = new Map<string, Blob>();
/** An address to show a new picture from, until `storePhoto` keeps it. */
export function previewUrl(blob: Blob) {
  const url = URL.createObjectURL(blob);
  fresh.set(url, blob);
  return url;
}

/** Keep a new picture and return its saved name; a saved name is returned as it is. */
export async function storePhoto(photo?: string) {
  if (!photo || isPhotoName(photo)) return photo;
  const blob = fresh.get(photo);
  try {
    if (!blob) throw new Error("unknown picture");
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

export const getPhoto = async (name: string) =>
  asBlob(await run<unknown>("readonly", (store) => store.get(name)));

export function pictureFromBase64(base64: string, mimeType: string) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return previewUrl(new Blob([bytes], { type: mimeType }));
}
