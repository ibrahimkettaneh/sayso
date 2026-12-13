import { Directory, File } from "expo-file-system";
import * as FS from "expo-file-system/legacy";
import { makeBackup, MAX_BACKUP_BYTES, MAX_BACKUP_PHOTO_BYTES, readBackup } from "../../shared/backup";
import type { MyBoard } from "../../shared/my-board";
import { photoDirectory } from "./photos";
import type { MyWord, Phrase, Settings } from "../../shared/types";

const personalPhotoDirectory = photoDirectory;

export async function exportVocabulary(settings: Settings, phrases: Phrase[], words: MyWord[], myBoard: MyBoard | null = null) {
  const photos: Record<string, string> = {};
  let encodedBytes = 0;
  for (const name of new Set(words.map((word) => word.photo))) {
    if (!name) continue;
    const file = new File(personalPhotoDirectory() + name);
    const size = file.size;
    if (!size) throw new Error("A personal photo is missing or unreadable. Check its tile before exporting.");
    if (size > MAX_BACKUP_PHOTO_BYTES) throw new Error("A personal photo exceeds the 12 MiB limit.");
    encodedBytes += 4 * Math.ceil(size / 3);
    if (encodedBytes > MAX_BACKUP_BYTES) throw new Error("The photos exceed the 32 MiB backup limit.");
    photos[name] = await file.base64();
  }
  const raw = makeBackup(settings, phrases, words, photos, myBoard);
  let directory: Directory;
  try {
    directory = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (error instanceof Error && /cancel/i.test(error.message)) return null;
    throw error;
  }
  const name = `Sayso-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  const destination = directory.createFile(name, "application/json");
  try {
    await destination.write(raw);
  } catch (error) {
    try { destination.delete(); } catch { /* The storage provider may already have removed it. */ }
    throw error;
  }
  return name;
}

export async function pickVocabularyBackup() {
  const picked = await File.pickFileAsync({ mimeTypes: ["application/json", "text/plain", "application/octet-stream"] });
  if (picked.canceled) return null;
  const size = picked.result.size;
  if (!size || size > MAX_BACKUP_BYTES) throw new Error("Choose a readable Sayso backup of up to 32 MiB.");
  return readBackup(await picked.result.text());
}

export async function restoreVocabularyFiles(
  backup: ReturnType<typeof readBackup>,
  save: (words: MyWord[]) => Promise<void>,
) {
  const directory = personalPhotoDirectory();
  const staged = new Map<string, string>();
  try {
    if (Object.keys(backup.photos).length) await FS.makeDirectoryAsync(directory, { intermediates: true });
    for (const [source, base64] of Object.entries(backup.photos)) {
      const extension = source.slice(source.lastIndexOf("."));
      const name = `restore-${Date.now()}-${Math.random().toString(36).slice(2)}${extension}`;
      const file = new File(directory + name);
      file.create({ overwrite: false });
      staged.set(source, name);
      await FS.writeAsStringAsync(file.uri, base64, { encoding: FS.EncodingType.Base64 });
    }
    const words = backup.myWords.map((word) => word.photo ? { ...word, photo: staged.get(word.photo)! } : word);
    await save(words);
  } catch (error) {
    await Promise.all([...staged.values()].map((name) =>
      FS.deleteAsync(directory + name, { idempotent: true }).catch(() => {})));
    throw error;
  }
}
