import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import * as Speech from "expo-speech";
import * as FS from "expo-file-system/legacy";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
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
} from "./model";
import { restoreVocabularyFiles } from "./backup-files";
import { dropPhoto, initPhotos, myWordImage, storePhoto } from "./photos";
import type { MyBoard } from "./my-board";
import type { readBackup } from "./backup";
import { voiceRequest } from "./api";
import { playDeviceVoice } from "./device-voices";
import type { MyWord, Phrase, Settings, SpeechResponse } from "./types";

const STORAGE_KEY = "aac.local.v1";
const TOKEN_KEY = "aac.server-token.v1";
const MAX_PHRASES = 300;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
export { myWordImage };

export function useAAC(heldPhotoUris: ReadonlySet<string>) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [phrases, setPhrases] = useState<Phrase[]>(DEFAULT_PHRASES);
  const [myWords, setMyWords] = useState<MyWord[]>([]);
  const [myBoard, setMyBoard] = useState<MyBoard | null>(null);
  // Photo copies can finish between renders. Allocate slots from the latest board.
  const wordsRef = useRef(myWords);
  const retiredPhotos = useRef(new Set<string>());
  const savedWords = useRef<MyWord[] | null>(null);
  const heldPhotos = useRef(heldPhotoUris);
  useEffect(() => { heldPhotos.current = heldPhotoUris; }, [heldPhotoUris]);
  const releaseUnusedPhotos = useCallback(() => {
    if (savedWords.current !== wordsRef.current) return;
    for (const photo of retiredPhotos.current) {
      if (heldPhotos.current.has(myWordImage(photo).uri)) continue;
      if (!wordsRef.current.some((word) => word.photo === photo)) dropPhoto(photo);
      retiredPhotos.current.delete(photo);
    }
  }, []);
  useEffect(releaseUnusedPhotos, [heldPhotoUris, releaseUnusedPhotos]);
  const replaceMyWords = useCallback((words: MyWord[]) => {
    wordsRef.current = words;
    setMyWords(words);
  }, []);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const lane = useRef(new OperationLane()).current;
  const player = useAudioPlayer(null);
  const playbackListener = useRef<{ remove(): void } | undefined>(undefined);
  const audioUri = useRef<string | undefined>(undefined);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const mediaCleanup = useRef<Promise<unknown>>(Promise.resolve());
  const cloudReady =
    settings.cloudConsent &&
    !!settings.serverUrl.trim() &&
    !!settings.accessToken.trim();

  const removeAudio = useCallback(async () => {
    playbackListener.current?.remove();
    playbackListener.current = undefined;
    const uri = audioUri.current;
    audioUri.current = undefined;
    if (!uri) return;
    if (Platform.OS === "web") URL.revokeObjectURL(uri);
    else await FS.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }, []);

  const stop = useCallback(async () => {
    lane.cancel();
    player.pause();
    setSpeaking(false);
    const cleanup = Promise.all([
      mediaCleanup.current,
      Speech.stop().catch(() => {}),
      removeAudio(),
    ]);
    mediaCleanup.current = cleanup;
    await cleanup;
  }, [lane, player, removeAudio]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await initPhotos();
        const [saved, token] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY),
          Platform.OS === "web"
            ? Promise.resolve(null)
            : SecureStore.getItemAsync(TOKEN_KEY),
        ]);
        if (!mounted) return;
        if (saved) {
          const restored = readSaved(saved);
          setPhrases(restored.phrases);
          replaceMyWords(restored.myWords);
          setMyBoard(restored.myBoard);
          setSettings({ ...restored.settings, accessToken: token ?? "" });
        } else setSettings({ ...DEFAULT_SETTINGS, accessToken: token ?? "" });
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
    const saved = serializeSaved(settings, phrases, myWords, myBoard);
    saveQueue.current = saveQueue.current
      .catch(() => {})
      .then(async () => {
        await AsyncStorage.setItem(STORAGE_KEY, saved);
        savedWords.current = myWords;
        releaseUnusedPhotos();
        if (Platform.OS !== "web") {
          if (settings.accessToken)
            await SecureStore.setItemAsync(TOKEN_KEY, settings.accessToken);
          else await SecureStore.deleteItemAsync(TOKEN_KEY);
        }
      })
      .catch(() =>
        setError(
          "Changes could not be saved on this device. Keep the app open and try again.",
        ),
      );
  }, [settings, phrases, myWords, myBoard, storageReady, hydrated, releaseUnusedPhotos]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") void stop();
    });
    return () => {
      sub.remove();
      lane.cancel();
      playbackListener.current?.remove();
      void Speech.stop();
      void removeAudio();
    };
  }, [lane, removeAudio, stop]);

  const updateSettings = useCallback(
    (partial: Partial<Settings>) => {
      void stop();
      setError(null);
      setSettings((old) => ({ ...old, ...partial }));
    },
    [stop],
  );

  const savePhrase = useCallback(
    (value: string, category = "My phrases") => {
      const clean = value.trim().slice(0, 2000);
      if (!clean || phrases.some((p) => p.text === clean)) return;
      if (phrases.length >= MAX_PHRASES) {
        setError(
          `Not saved: ${MAX_PHRASES} phrases is the limit. Delete one first.`,
        );
        return;
      }
      setPhrases([
        ...phrases,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          text: clean,
          category: category.slice(0, 80),
        },
      ]);
    },
    [phrases],
  );
  const deletePhrase = useCallback(
    (id: string) => setPhrases((old) => old.filter((p) => p.id !== id)),
    [],
  );
  const updatePhrase = useCallback((id: string, value: string) => {
    const clean = value.trim().slice(0, 2000);
    if (clean)
      setPhrases((old) =>
        old.map((p) => (p.id === id ? { ...p, text: clean } : p)),
      );
  }, []);

  type MyWordInput = { label: string; say?: string; photo?: string };
  const addMyWord = useCallback(
    async ({ label, say, photo }: MyWordInput) => {
      const word = cleanMyWord(newId(), label, say);
      if (!word) throw new Error("Add a word first.");
      const stored = await storePhoto(photo);
      if (stored) word.photo = stored;
      try {
        const next = addPersonalWord(wordsRef.current, word);
        replaceMyWords(next);
        return next[next.length - 1].slot;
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
        const previous = words.find((w) => w.id === id)?.photo;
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
      const photo = words.find((w) => w.id === id)?.photo;
      if (photo) retiredPhotos.current.add(photo);
      replaceMyWords(deletePersonalWord(words, id));
    },
    [replaceMyWords],
  );

  async function restoreBackup(backup: ReturnType<typeof readBackup>) {
    if (!hydrated || !storageReady) throw new Error("Wait for saved vocabulary to load before restoring.");
    const restoredSettings = { ...settings, ...backup.settings, cloudConsent: false };
    await restoreVocabularyFiles(backup, async (words) => {
      const previousWords = wordsRef.current;
      const write = saveQueue.current.catch(() => {}).then(() =>
        AsyncStorage.setItem(STORAGE_KEY, serializeSaved(restoredSettings, backup.phrases, words, backup.myBoard)));
      saveQueue.current = write;
      await write;
      for (const word of previousWords) if (word.photo) retiredPhotos.current.add(word.photo);
      savedWords.current = words;
      replaceMyWords(words);
      setSettings(restoredSettings);
      setPhrases(backup.phrases);
      setMyBoard(backup.myBoard);
      releaseUnusedPhotos();
    });
  }

  const beginSpeech = useCallback(async () => {
    const cleanup = stop();
    const op = lane.begin();
    await cleanup;
    if (!op.current()) return;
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
      const op = await beginSpeech();
      if (!op?.current()) return;
      await playDeviceVoice(Speech, {
        text,
        id,
        rate: settings.rate,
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
    [beginSpeech, settings.rate],
  );

  const speak = useCallback(
    async (message: string) => {
      if (!message.trim()) return;
      if (message.length > 2000) {
        setError("That message is too long to speak. Remove some words.");
        return;
      }
      const op = await beginSpeech();
      if (!op?.current()) return;
      const done = () => {
        if (!op.current()) return;
        setSpeaking(false);
        void removeAudio();
      };
      const deviceSpeak = () =>
        playDeviceVoice(Speech, {
          text: message,
          id: settings.deviceVoiceId,
          rate: settings.rate,
          current: op.current,
          done,
          notice: setError,
          fail: (reason) => {
            setSpeaking(false);
            setError(reason);
          },
        });
      // Being heard matters more than which voice says it: any cloud failure
      // falls back to the device voice, with a visible note.
      const fallBack = async (reason: string) => {
        if (!op.current()) return;
        player.pause();
        await removeAudio();
        if (!op.current()) return;
        setError(`Cloud voice failed, so the device voice was used. ${reason}`);
        await deviceSpeak();
      };
      if (settings.voice === "device" || !cloudReady) return deviceSpeak();
      try {
        const result = await voiceRequest<SpeechResponse>(
          settings,
          "/speech",
          { text: message, rate: settings.rate },
          op.signal,
        );
        if (!op.current()) return;
        if (
          typeof result.audioBase64 !== "string" ||
          result.audioBase64.length > 20_000_000 ||
          result.mimeType !== "audio/mpeg"
        )
          throw new Error("The server returned invalid speech audio.");
        let uri: string;
        if (Platform.OS === "web") {
          const bytes = Uint8Array.from(atob(result.audioBase64), (c) =>
            c.charCodeAt(0),
          );
          uri = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
        } else {
          uri = `${FS.cacheDirectory}aac-speech-${Date.now()}.mp3`;
          await FS.writeAsStringAsync(uri, result.audioBase64, {
            encoding: FS.EncodingType.Base64,
          });
        }
        if (!op.current()) {
          // Superseded while writing: delete only this file, never a newer one.
          if (Platform.OS === "web") URL.revokeObjectURL(uri);
          else await FS.deleteAsync(uri, { idempotent: true }).catch(() => {});
          return;
        }
        audioUri.current = uri;
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
          shouldPlayInBackground: false,
        });
        if (!op.current()) return; // the stop() that superseded us cleaned up
        playbackListener.current = player.addListener(
          "playbackStatusUpdate",
          (state) => {
            if (!op.current()) return;
            if (state.error) void fallBack("Audio playback failed.");
            else if (state.didJustFinish) done();
          },
        );
        player.replace(uri);
        player.play();
      } catch (e) {
        await fallBack(e instanceof Error ? e.message : "");
      }
    },
    [beginSpeech, cloudReady, player, removeAudio, settings],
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
