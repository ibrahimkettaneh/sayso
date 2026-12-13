import type { DeviceVoice, SpeechEngine } from "../../shared/device-voices";

/**
 * The browser's own voice (on an iPhone, the system voices), behind the same
 * small interface the Android app uses.
 *
 * iPhone Safari only lets a page speak once a tap has started speech, so the
 * first tap anywhere says a silent blank. After that, speech may also start
 * later, for example when a cloud voice fails and the device voice takes over.
 */
const synth: SpeechSynthesis | undefined =
  typeof speechSynthesis === "undefined" ? undefined : speechSynthesis;
// Safari drops an utterance nobody holds on to before it has finished.
let current: SpeechSynthesisUtterance | undefined;

const describe = (voice: SpeechSynthesisVoice): DeviceVoice => ({
  identifier: voice.voiceURI,
  name: voice.name,
  language: voice.lang,
  localService: voice.localService,
  isDefault: voice.default,
});

// A voice must not be silenced by the switch that silences ringtones. Where
// Safari lets a page say what kind of sound it makes, call it playback, the
// kind that switch leaves alone.
type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

export function unlockSpeech() {
  try {
    const session = (navigator as AudioSessionNavigator).audioSession;
    if (session) session.type = "playback";
  } catch {
    // An older Safari: the hint is simply not available.
  }
  if (!synth) return;
  const blank = new SpeechSynthesisUtterance(" ");
  blank.volume = 0;
  synth.speak(blank);
}

export function stopDeviceSpeech() {
  // Only cancel our own speech: cancelling an empty queue upsets some Safari versions.
  if (!current) return;
  current = undefined;
  synth?.cancel();
}

export const deviceSpeech: SpeechEngine = {
  getAvailableVoicesAsync() {
    if (!synth) return Promise.reject(new Error("No speech in this browser"));
    const voices = synth.getVoices();
    if (voices.length) return Promise.resolve(voices.map(describe));
    // Chrome fills the list a moment after the page loads.
    return new Promise((resolve) => {
      const done = () => {
        synth.removeEventListener("voiceschanged", done);
        resolve(synth.getVoices().map(describe));
      };
      synth.addEventListener("voiceschanged", done);
      setTimeout(done, 1000);
    });
  },
  speak(text, options) {
    if (!synth) throw new Error("No speech in this browser");
    stopDeviceSpeech();
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = options.voice
      ? synth.getVoices().find((item) => item.voiceURI === options.voice)
      : undefined;
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    utterance.rate = options.rate;
    if (options.pitch !== undefined) utterance.pitch = options.pitch;
    const mine = () => current === utterance;
    utterance.onstart = () => {
      if (mine()) options.onStart();
    };
    utterance.onend = () => {
      if (!mine()) return;
      current = undefined;
      options.onDone();
    };
    utterance.onerror = (event) => {
      if (!mine()) return;
      current = undefined;
      // Being stopped on purpose is not a failure.
      if (event.error === "canceled" || event.error === "interrupted")
        options.onStopped();
      else options.onError();
    };
    current = utterance;
    synth.speak(utterance);
  },
};

// One audio element for the server's voice. iPhone Safari lets an element
// play later without a tap once a tap has played it, so `primeAudio` runs
// inside the tap, before the audio has been fetched.
const SILENCE =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
let player: HTMLAudioElement | undefined;
let playing: string | undefined;

export function primeAudio() {
  player ??= new Audio();
  player.onended = null;
  player.onerror = null;
  player.src = SILENCE;
  void player.play().catch(() => {});
}

export function stopAudio() {
  if (!player) return;
  player.onended = null;
  player.onerror = null;
  player.pause();
  if (playing) URL.revokeObjectURL(playing);
  playing = undefined;
}

export function playAudio(
  base64: string,
  done: () => void,
  failed: () => void,
) {
  stopAudio();
  player ??= new Audio();
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
  playing = url;
  player.onended = () => {
    stopAudio();
    done();
  };
  player.onerror = () => {
    stopAudio();
    failed();
  };
  player.src = url;
  player.play().catch(() => {
    if (playing !== url) return;
    stopAudio();
    failed();
  });
}
