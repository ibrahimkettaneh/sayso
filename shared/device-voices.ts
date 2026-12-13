/** A voice of the device's own speech engine, as both platforms report it. */
export type DeviceVoice = {
  identifier: string;
  name: string;
  language: string;
  // Only browsers supply these fields.
  localService?: boolean;
  isDefault?: boolean;
};
export type SpeakOptions = {
  rate: number;
  pitch?: number;
  voice?: string;
  onDone(): void;
  onStopped(): void;
  onStart(): void;
  onError(): void;
};
/** What a platform must offer to speak: expo-speech on Android, speechSynthesis in a browser. */
export type SpeechEngine = {
  getAvailableVoicesAsync(): Promise<DeviceVoice[]>;
  speak(text: string, options: SpeakOptions): void;
};

export function readVoiceId(value: unknown) {
  return typeof value === "string" && value.trim() && value.length <= 512
    ? value
    : undefined;
}

// Some Android engines distinguish local/network variants in their names.
// Use that hint to avoid network variants, never to certify offline playback.
function canChoose(voice: DeviceVoice) {
  return (
    !!readVoiceId(voice.identifier) &&
    (voice.localService ?? !/[-_]network$/i.test(voice.identifier))
  );
}

export async function readDeviceVoices(
  load: SpeechEngine["getAvailableVoicesAsync"],
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      load(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Voice list unavailable")),
          3500,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function deviceVoiceChoices(voices: DeviceVoice[], locale: string) {
  const primary = (locale.split(/[-_]/)[0] ?? "").toLowerCase();
  const seen = new Set<string>();
  function rank(voice: DeviceVoice) {
    const lang = voice.language.toLowerCase();
    const sameLanguage = lang.split(/[-_]/)[0] === primary;
    const local =
      voice.localService === true || /[-_]local$/i.test(voice.identifier);
    return (
      (local ? 0 : 4) +
      (sameLanguage ? 0 : 2) +
      (lang === locale.toLowerCase() ? 0 : 1)
    );
  }
  return voices
    .filter((voice) => {
      if (!canChoose(voice) || seen.has(voice.identifier)) return false;
      seen.add(voice.identifier);
      return true;
    })
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        a.language.localeCompare(b.language) ||
        a.name.localeCompare(b.name) ||
        a.identifier.localeCompare(b.identifier),
    );
}

export const VOICES_PER_PAGE = 6;
export function searchDeviceVoices(voices: DeviceVoice[], query: string) {
  const words = query.toLowerCase().trim().split(/\s+/);
  return voices.filter((voice) => {
    const text = [voice.name, voice.language, voice.identifier]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

const DEFAULT_FALLBACK =
  "The selected voice is unavailable. Using the system default.";
const PREVIEW_UNAVAILABLE =
  "This voice is unavailable. Choose another voice to preview.";

/** Resolve the identifier again before speech. The OS can remove a voice between sessions. */
export async function playDeviceVoice(
  engine: SpeechEngine,
  options: {
    text: string;
    rate: number;
    pitch?: number;
    id?: string;
    preview?: boolean;
    current: () => boolean;
    done: () => void;
    notice: (message: string) => void;
    fail: (message: string) => void;
  },
) {
  const { text, rate, pitch, preview, current, done, notice, fail } = options;
  let id = options.id;
  if (id || preview) {
    let voices: DeviceVoice[];
    try {
      voices = await readDeviceVoices(engine.getAvailableVoicesAsync);
    } catch {
      if (!current()) return;
      if (preview)
        return fail(
          "Could not check device voices. Reopen the voice list and try again.",
        );
      voices = [];
    }
    if (!current()) return;
    if (id && !voices.some((v) => v.identifier === id && canChoose(v))) {
      if (preview) return fail(PREVIEW_UNAVAILABLE);
      notice(DEFAULT_FALLBACK);
      id = undefined;
    }
    if (preview && !id && voices.some((v) => v.localService !== undefined)) {
      const defaultVoice = voices.find((v) => v.isDefault);
      if (defaultVoice?.localService !== true) {
        return fail(
          "Choose a local voice to preview. The browser could not confirm a local system default.",
        );
      }
      id = defaultVoice.identifier;
    }
  }

  function play(voice?: string) {
    if (!current()) return;
    let finished = false;
    let started = false;
    const finish = () => {
      if (!finished && current()) done();
      finished = true;
    };
    const onError = () => {
      if (finished || !current()) return;
      finished = true;
      // Never repeat a message the person has already started saying.
      if (voice && !preview && !started) {
        notice(DEFAULT_FALLBACK);
        play();
      } else {
        fail(
          preview
            ? "Could not play this preview. Check the voices in device settings."
            : "Device speech is unavailable. Check the voices in device settings.",
        );
      }
    };
    try {
      engine.speak(text, {
        rate,
        ...(pitch === undefined ? {} : { pitch }),
        ...(voice ? { voice } : {}),
        onDone: finish,
        onStopped: finish,
        onStart: () => {
          started = true;
        },
        onError,
      });
    } catch {
      onError();
    }
  }
  play(id);
}
