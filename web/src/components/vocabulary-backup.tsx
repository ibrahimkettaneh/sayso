import { useRef, useState } from "react";
import type { BackupContents } from "../../../shared/backup";
import { exportVocabulary, pickVocabularyBackup } from "../backup-files";
import { Button } from "../ui";
import type { AAC } from "../use-aac";

export function VocabularyBackup({
  aac,
  onBusy,
}: {
  aac: Pick<
    AAC,
    | "settings"
    | "phrases"
    | "myWords"
    | "myBoard"
    | "restoreBackup"
    | "storageReady"
  >;
  onBusy(value: boolean): void;
}) {
  const [pending, setPending] = useState<BackupContents | null>(null);
  const [notice, setNotice] = useState("");
  const locked = useRef(false);

  async function run(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    onBusy(true);
    setNotice("");
    try {
      await action();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not complete the backup operation.",
      );
    } finally {
      locked.current = false;
      onBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-semibold text-[#31513d]">Vocabulary backup</h3>
      {pending ? (
        <>
          <p>
            Replace the personal words, My board, phrases and communication
            settings in this browser with {pending.myWords.length} personal
            words, {pending.phrases.length} phrases and{" "}
            {Object.keys(pending.photos).length} photos from this file?
          </p>
          <Button
            variant="destructive"
            onPress={() =>
              void run(async () => {
                await aac.restoreBackup(pending);
                setPending(null);
                setNotice("Vocabulary restored.");
              })
            }
          >
            Replace from backup
          </Button>
          <Button
            variant="outline"
            onPress={() => {
              setPending(null);
              setNotice("");
            }}
          >
            Cancel restore
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm leading-6 text-[#52604e]">
            Save your personal words, photos, phrases, quick answers and voice
            choices in a file. Anyone with the file can read it. A browser can
            clear what a website has saved, so keep a backup file.
          </p>
          <Button
            variant="outline"
            disabled={!aac.storageReady}
            onPress={() =>
              void run(async () => {
                const name = await exportVocabulary(
                  aac.settings,
                  aac.phrases,
                  aac.myWords,
                  aac.myBoard,
                );
                if (name) setNotice(`Saved ${name}`);
              })
            }
          >
            Save a backup file
          </Button>
          <Button
            variant="outline"
            disabled={!aac.storageReady}
            onPress={() =>
              void run(async () => setPending(await pickVocabularyBackup()))
            }
          >
            Choose backup to restore
          </Button>
        </>
      )}
      {!!notice && <p aria-live="polite">{notice}</p>}
    </section>
  );
}
