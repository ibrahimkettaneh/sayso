import { useCallback, useEffect, useRef, useState } from "react";
import type { BackupContents } from "../../shared/backup";
import { playDeviceVoice } from "../../shared/device-voices";
import {
  DEFAULT_PHRASES,
  DEFAULT_SETTINGS,
  OperationLane,
  addPersonalWord,
  cleanMyWord,
  deletePersonalWord,
  readSaved,
  serializeSaved,
  updatePersonalWord,
} from "../../shared/model";
import type { MyBoard } from "../../shared/my-board";
import type { MyWord, Phrase, Settings } from "../../shared/types";
import { callServer } from "./api";
import { restoreVocabularyFiles } from "./backup-files";
import { dropPhoto, initPhotos, photoUrl, storePhoto } from "./photos";
import {
  deviceSpeech,
  playAudio,
  primeAudio,
  stopAudio,
  stopDeviceSpeech,
} from "./speech";

// The same keys the earlier web version used, so words saved there are still here.
const STORAGE_KEY = "aac.local.v1";
const TOKEN_KEY = "aac.server-token.v1";
const MAX_PHRASES = 300;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

export type MyWordInput = {
  label: string;
  say?: string;
  photo?: string | undefined;
};

/** Everything the person owns (settings, phrases, words, My board) and the voice. */
export function useAAC(heldPhotoUrls: ReadonlySet<string>) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [phrases, setPhrases] = useState<Phrase[]>(DEFAULT_PHRASES);
  const [myWords, setMyWords] = useState<MyWord[]>([]);
  const [myBoard, setMyBoard] = useState<MyBoard | null>(null);
  // Photo saves can finish between renders. Allocate slots from the latest board.
  const wordsRef = useRef(myWords);
  const retiredPhotos = useRef(new Set<string>());
  const savedWords = useRef<MyWord[] | null>(null);
  const heldPhotos = useRef(heldPhotoUrls);
  useEffect(() => {
    heldPhotos.current = heldPhotoUrls;
  }, [heldPhotoUrls]);
  // A replaced photo is deleted only once it is saved as gone and no longer shown.
  const releaseUnusedPhotos = useCallback(() => {
    if (savedWords.current !== wordsRef.current) return;
    for (const photo of retiredPhotos.current) {
      if (heldPhotos.current.has(photoUrl(photo))) continue;
      if (!wordsRef.current.some((word) => word.photo === photo))
        dropPhoto(photo);
      retiredPhotos.current.delete(photo);
    }
  }, []);
  useEffect(releaseUnusedPhotos, [heldPhotoUrls, releaseUnusedPhotos]);
  const replaceMyWords = useCallback((words: MyWord[]) => {
    wordsRef.current = words;
    setMyWords(words);
  }, []);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const lane = useRef(new OperationLane()).current;
  const cloudReady =
    settings.cloudConsent &&
    !!settings.serverUrl.trim() &&
    !!settings.accessToken.trim();

  const stop = useCallback(() => {
    lane.cancel();
    stopDeviceSpeech();
    stopAudio();
    setSpeaking(false);
  }, [lane]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        await initPhotos();
        const saved = localStorage.getItem(STORAGE_KEY);
        const accessToken = localStorage.getItem(TOKEN_KEY) ?? "";
        if (!mounted) return;
        if (saved) {
          const restored = readSaved(saved);
          setPhrases(restored.phrases);
          replaceMyWords(restored.myWords);
          setMyBoard(restored.myBoard);
          setSettings({ ...restored.settings, accessToken });
        } else setSettings({ ...DEFAULT_SETTINGS, accessToken });
        setStorageReady(true);
      } catch {
        if (mounted)
          setError(
            "Saved data could not be loaded. It has been preserved; changes this session will not overwrite it.",
          );
      } finally {
        if (mounted) setHydrated(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [replaceMyWords]);

  useEffect(() => {
    if (!storageReady || !hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        serializeSaved(settings, phrases, myWords, myBoard),
      );
      if (settings.accessToken)
        localStorage.setItem(TOKEN_KEY, settings.accessToken);
      else localStorage.removeItem(TOKEN_KEY);
      savedWords.current = myWords;
      releaseUnusedPhotos();
    } catch {
      setError(
        "Changes could not be saved in this browser. Keep the page open and try again.",
      );
    }
  }, [
    settings,
    phrases,
    myWords,
    myBoard,
    storageReady,
    hydrated,
    releaseUnusedPhotos,
  ]);

  // Leaving the page stops the voice, as locking the phone would.
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      stop();
    };
  }, [stop]);

  const updateSettings = useCallback(
    (partial: Partial<Settings>) => {
      stop();
      setError(null);
      setSettings((old) => ({ ...old, ...partial }));
    },
    [stop],
  );

  const savePhrase = useCallback(
    (value: string, category = "My phrases") => {
      const clean = value.trim().slice(0, 2000);
      if (!clean || phrases.some((phrase) => phrase.text === clean)) return;
      if (phrases.length >= MAX_PHRASES) {
        setError(
          `Not saved: ${MAX_PHRASES} phrases is the limit. Delete one first.`,
        );
        return;
      }
      setPhrases([
        ...phrases,
        { id: newId(), text: clean, category: category.slice(0, 80) },
      ]);
    },
    [phrases],
  );
  const deletePhrase = useCallback(
    (id: string) =>
      setPhrases((old) => old.filter((phrase) => phrase.id !== id)),
    [],
  );
  const updatePhrase = useCallback((id: string, value: string) => {
    const clean = value.trim().slice(0, 2000);
    if (clean)
      setPhrases((old) =>
        old.map((phrase) =>
          phrase.id === id ? { ...phrase, text: clean } : phrase,
        ),
      );
  }, []);

  const addMyWord = useCallback(
    async ({ label, say, photo }: MyWordInput) => {
      const word = cleanMyWord(newId(), label, say);
      if (!word) throw new Error("Add a word first.");
      const stored = await storePhoto(photo);
      if (stored) word.photo = stored;
      try {
        const next = addPersonalWord(wordsRef.current, word);
        replaceMyWords(next);
        return next.at(-1)?.slot ?? 0;
      } catch (error) {
        if (stored !== photo) dropPhoto(stored);
        throw error;
      }
    },
    [replaceMyWords],
  );
  const updateMyWord = useCallback(
    async (id: string, { label, say, photo }: MyWordInput, to?: number) => {
      const word = cleanMyWord(id, label, say);
      if (!word) throw new Error("Add a word first.");
      const stored = await storePhoto(photo);
      if (stored) word.photo = stored;
      const words = wordsRef.current;
      try {
        const next = updatePersonalWord(words, word, to);
        const previous = words.find((item) => item.id === id)?.photo;
        if (previous && previous !== stored)
          retiredPhotos.current.add(previous);
        replaceMyWords(next);
      } catch (error) {
        if (stored !== photo) dropPhoto(stored);
        throw error;
      }
    },
    [replaceMyWords],
  );
  const deleteMyWord = useCallback(
    (id: string) => {
      const words = wordsRef.current;
      const photo = words.find((word) => word.id === id)?.photo;
      if (photo) retiredPhotos.current.add(photo);
      replaceMyWords(deletePersonalWord(words, id));
    },
    [replaceMyWords],
  );

  async function restoreBackup(backup: BackupContents) {
    if (!hydrated || !storageReady)
      throw new Error("Wait for saved vocabulary to load before restoring.");
    const restoredSettings = {
      ...settings,
      ...backup.settings,
      cloudConsent: false,
    };
    await restoreVocabularyFiles(backup, async (words) => {
      const previousWords = wordsRef.current;
      localStorage.setItem(
        STORAGE_KEY,
        serializeSaved(restoredSettings, backup.phrases, words, backup.myBoard),
      );
      for (const word of previousWords)
        if (word.photo) retiredPhotos.current.add(word.photo);
      savedWords.current = words;
      replaceMyWords(words);
      setSettings(restoredSettings);
      setPhrases(backup.phrases);
      setMyBoard(backup.myBoard);
      releaseUnusedPhotos();
    });
  }

  /** Everything before this returns runs inside the tap, which iPhone Safari needs for sound. */
  const beginSpeech = useCallback(() => {
    stop();
    const op = lane.begin();
    setError(null);
    setSpeaking(true);
    return op;
  }, [lane, stop]);

  const previewDeviceVoice = useCallback(
    async (
      text: string,
      id: string | undefined,
      report: (message: string) => void,
    ) => {
      if (!text.trim() || text.length > 2000) return;
      const op = beginSpeech();
      await playDeviceVoice(deviceSpeech, {
        text,
        ...(id ? { id } : {}),
        rate: settings.rate,
        pitch: settings.pitch,
        preview: true,
        current: op.current,
        done: () => setSpeaking(false),
        notice: report,
        fail: (message) => {
          setSpeaking(false);
          report(message);
        },
      });
    },
    [beginSpeech, settings.rate, settings.pitch],
  );

  const speak = useCallback(
    async (message: string) => {
      if (!message.trim()) return;
      if (message.length > 2000) {
        setError("That message is too long to speak. Remove some words.");
        return;
      }
      const op = beginSpeech();
      const done = () => {
        if (op.current()) setSpeaking(false);
      };
      const deviceSpeak = () =>
        playDeviceVoice(deviceSpeech, {
          text: message,
          ...(settings.deviceVoiceId ? { id: settings.deviceVoiceId } : {}),
          rate: settings.rate,
          pitch: settings.pitch,
          current: op.current,
          done,
          notice: setError,
          fail: (reason) => {
            setSpeaking(false);
            setError(reason);
          },
        });
      if (settings.voice === "device" || !cloudReady) return deviceSpeak();
      // Being heard matters more than which voice says it: any cloud failure
      // falls back to the device voice, with a visible note.
      const fallBack = async (reason: string) => {
        if (!op.current()) return;
        stopAudio();
        setError(`Cloud voice failed, so the device voice was used. ${reason}`);
        await deviceSpeak();
      };
      primeAudio();
      try {
        const result = await callServer(
          settings,
          "speech",
          { text: message, rate: settings.rate },
          op.signal,
        );
        if (!op.current()) return;
        playAudio(
          result.audioBase64,
          done,
          () => void fallBack("Audio playback failed."),
        );
      } catch (error) {
        await fallBack(error instanceof Error ? error.message : "");
      }
    },
    [beginSpeech, cloudReady, settings],
  );

  return {
    settings,
    storageReady,
    restoreBackup,
    updateSettings,
    cloudReady,
    phrases,
    savePhrase,
    deletePhrase,
    updatePhrase,
    myWords,
    myBoard,
    setMyBoard,
    addMyWord,
    updateMyWord,
    deleteMyWord,
    speaking,
    error,
    hydrated,
    speak,
    previewDeviceVoice,
    stop,
    dismissError: () => setError(null),
  };
}
export type AAC = ReturnType<typeof useAAC>;
