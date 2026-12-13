import { useRef, useState } from "react";
import { Platform, View } from "react-native";
import { Button, Text } from "./ui";
import { exportVocabulary, pickVocabularyBackup } from "../lib/backup-files";
import type { readBackup } from "../../shared/backup";
import type { useAAC } from "../lib/use-aac";

type Backup = ReturnType<typeof readBackup>;
type Props = {
  aac: Pick<ReturnType<typeof useAAC>, "settings" | "phrases" | "myWords" | "myBoard" | "restoreBackup" | "storageReady">;
  onBusy(value: boolean): void;
};

export function VocabularyBackup({ aac, onBusy }: Props) {
  const [pending, setPending] = useState<Backup | null>(null);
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
      setNotice(error instanceof Error ? error.message : "Could not complete the backup operation.");
    } finally {
      locked.current = false;
      onBusy(false);
    }
  }

  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="font-semibold text-[#31513d]">Vocabulary backup</Text>
      {pending ? (
        <>
          <Text>Replace the personal words, My board, phrases and communication settings on this device with {pending.myWords.length} personal words, {pending.phrases.length} phrases and {Object.keys(pending.photos).length} photos from this file?</Text>
          <Button variant="destructive" onPress={() => void run(async () => {
            await aac.restoreBackup(pending);
            setPending(null);
            setNotice("Vocabulary restored.");
          })}><Text>Replace from backup</Text></Button>
          <Button variant="outline" onPress={() => { setPending(null); setNotice(""); }}><Text>Cancel restore</Text></Button>
        </>
      ) : (
        <>
          <Text>Save your personal words, photos, phrases, quick answers and voice choices in a file. Anyone with the file can read it.</Text>
          <Button variant="outline" disabled={!aac.storageReady} onPress={() => void run(async () => {
            const name = await exportVocabulary(aac.settings, aac.phrases, aac.myWords, aac.myBoard);
            if (name) setNotice(`Saved ${name}`);
          })}><Text>{Platform.OS === "web" ? "Download backup file" : "Save backup to folder"}</Text></Button>
          <Button variant="outline" disabled={!aac.storageReady} onPress={() => void run(async () =>
            setPending(await pickVocabularyBackup()))}><Text>Choose backup to restore</Text></Button>
        </>
      )}
      {!!notice && <Text accessibilityLiveRegion="polite">{notice}</Text>}
    </View>
  );
}
