import {
  makeBackup,
  MAX_BACKUP_BYTES,
  readBackup,
  type BackupContents,
} from "../../shared/backup";
import type { MyBoard } from "../../shared/my-board";
import type { MyWord, Phrase, Settings } from "../../shared/types";
import { pickFile, toBase64 } from "./files";
import { dropPhoto, getPhoto, putPhoto } from "./photos";

const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".heic": "image/heic",
};

/**
 * The backup is a file the person keeps. On a phone it goes to the share
 * sheet (Save to Files, AirDrop, Mail); elsewhere it is a download.
 * Returns the file name, or null when the share sheet was closed.
 */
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
    if (!blob)
      throw new Error(
        "A personal photo is missing. Check its tile before exporting.",
      );
    photos[name] = await toBase64(blob);
  }
  const raw = makeBackup(settings, phrases, words, photos, myBoard);
  const name = `Sayso-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  const file = new File([raw], name, { type: "application/json" });
  if (
    matchMedia("(pointer: coarse)").matches &&
    navigator.canShare?.({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title: "Sayso backup" });
      return name;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError")
        return null;
      // The share sheet refused the file: fall through to a download.
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return name;
}

export async function pickVocabularyBackup(): Promise<BackupContents | null> {
  const file = await pickFile(".json,application/json");
  if (!file) return null;
  if (!file.size || file.size > MAX_BACKUP_BYTES)
    throw new Error("Choose a readable Sayso backup of up to 32 MiB.");
  return readBackup(await file.text());
}

export async function restoreVocabularyFiles(
  backup: BackupContents,
  save: (words: MyWord[]) => Promise<void>,
) {
  const staged = new Map<string, string>();
  try {
    for (const [source, base64] of Object.entries(backup.photos)) {
      const extension = source.slice(source.lastIndexOf(".")).toLowerCase();
      const name = `restore-${Date.now()}-${Math.random().toString(36).slice(2)}${extension}`;
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      await putPhoto(
        name,
        new Blob([bytes], { type: TYPES[extension] ?? "image/jpeg" }),
      );
      staged.set(source, name);
    }
    await save(
      backup.myWords.map((word) => {
        const photo = word.photo && staged.get(word.photo);
        return photo ? { ...word, photo } : word;
      }),
    );
  } catch (error) {
    for (const name of staged.values()) dropPhoto(name);
    throw error;
  }
}
