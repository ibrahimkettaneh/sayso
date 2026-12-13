import * as FS from "expo-file-system/legacy";
import { isPhotoName } from "../../shared/model";

// Under documentDirectory, so photos outlive the picker's cache. Only the file
// name is saved: the iOS container path changes between app updates.
export const photoDirectory = () => `${FS.documentDirectory}my-words/`;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

/** Nothing to load on a phone: photos are plain files. */
export async function initPhotos() {}

/** Image source for a saved photo name. */
export const myWordImage = (photo: string) => ({ uri: photoDirectory() + photo });

/** A photo for a tile: a saved name, or a picked file:// URI to copy in. */
export async function storePhoto(photo?: string) {
  if (!photo || isPhotoName(photo)) return photo;
  const ext = photo.match(/\.(jpe?g|png|webp|heic)$/i)?.[0] ?? ".jpg";
  const name = `${newId()}${ext}`;
  try {
    await FS.makeDirectoryAsync(photoDirectory(), { intermediates: true });
    await FS.copyAsync({ from: photo, to: photoDirectory() + name });
  } catch {
    throw new Error("The photo could not be saved. Try another photo.");
  }
  return name;
}

export function dropPhoto(photo?: string) {
  if (isPhotoName(photo))
    void FS.deleteAsync(photoDirectory() + photo, { idempotent: true }).catch(
      () => {},
    );
}

/** A picture received as base64, as a file the tile editor can show and keep. */
export async function pictureFromBase64(base64: string, mimeType: string) {
  const ext = mimeType === "image/jpeg" ? ".jpg" : mimeType === "image/webp" ? ".webp" : ".png";
  const uri = `${FS.cacheDirectory}picture-${newId()}${ext}`;
  await FS.writeAsStringAsync(uri, base64, { encoding: FS.EncodingType.Base64 });
  return uri;
}
