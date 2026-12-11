import { makeBackup, MAX_BACKUP_BYTES, readBackup } from "./backup";
import type { MyBoard } from "./my-board";
import { dropPhoto, getPhoto, putPhoto } from "./photos.web";
import type { MyWord, Phrase, Settings } from "./types";

const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".heic": "image/heic",
};

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** In a browser the backup is a download. */
export async function exportVocabulary(
  settings: Settings,
  phrases: Phrase[],
  words: MyWord[],
  myBoard: MyBoard | null = null,
) {
  const photos: Record<string, string> = {};
  for (const name of new Set(words.map((word) => word.photo))) {
    if (!name) continue;
    const blob = await getPhoto(name);
    if (!blob) throw new Error("A personal photo is missing. Check its tile before exporting.");
    photos[name] = await toBase64(blob);
  }
  const raw = makeBackup(settings, phrases, words, photos, myBoard);
  const name = `Sayso-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return name;
}

export function pickVocabularyBackup(): Promise<ReturnType<typeof readBackup> | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.oncancel = () => resolve(null);
    input.onchange = async () => {
      try {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        if (!file.size || file.size > MAX_BACKUP_BYTES)
          throw new Error("Choose a readable Sayso backup of up to 32 MiB.");
        resolve(readBackup(await file.text()));
      } catch (error) {
        reject(error);
      }
    };
    input.click();
  });
}

export async function restoreVocabularyFiles(
  backup: ReturnType<typeof readBackup>,
  save: (words: MyWord[]) => Promise<void>,
) {
  const staged = new Map<string, string>();
  try {
    for (const [source, base64] of Object.entries(backup.photos)) {
      const extension = source.slice(source.lastIndexOf(".")).toLowerCase();
      const name = `restore-${Date.now()}-${Math.random().toString(36).slice(2)}${extension}`;
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      await putPhoto(name, new Blob([bytes], { type: TYPES[extension] ?? "image/jpeg" }));
      staged.set(source, name);
    }
    await save(backup.myWords.map((word) => (word.photo ? { ...word, photo: staged.get(word.photo)! } : word)));
  } catch (error) {
    for (const name of staged.values()) dropPhoto(name);
    throw error;
  }
}
