import { useCallback, useEffect, useRef, useState } from "react";

// The Web Speech recognition API is not in TypeScript's DOM types; this is
// the part of it used here. Safari still names it with a webkit prefix.
type RecognitionResult = { isFinal: boolean; 0?: { transcript: string } };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<RecognitionResult>;
      }) => void)
    | null;
  onerror: ((event: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
};
type RecognitionWindow = {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
const Recognizer =
  typeof window === "undefined"
    ? undefined
    : ((window as RecognitionWindow).SpeechRecognition ??
      (window as RecognitionWindow).webkitSpeechRecognition);

/** Whether this browser can turn speech into text at all. */
export const canListen = !!Recognizer;

/**
 * Listening for the conversation partner, with the browser's own speech
 * recognition. The audio never reaches a Sayso server. The browser decides
 * where it is recognised: on an iPhone that is Apple's dictation. The app
 * reads only the finished text of each sentence and keeps nothing.
 */
export function useListen(enabled: boolean, onHeard: (text: string) => void) {
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wanted = useRef(false);
  const session = useRef<Recognition | null>(null);
  const last = useRef("");
  const heard = useRef(onHeard);
  heard.current = onHeard;

  const stop = useCallback(() => {
    wanted.current = false;
    setActive(false);
    const recognition = session.current;
    session.current = null;
    if (!recognition) return;
    recognition.onend = null;
    recognition.onerror = null;
    recognition.onresult = null;
    try {
      recognition.abort();
    } catch {
      // Not started; nothing to stop.
    }
  }, []);

  const begin = useCallback(() => {
    if (!Recognizer) return;
    const recognition = new Recognizer();
    session.current = recognition;
    last.current = "";
    recognition.lang = "en-US";
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result?.[0]?.transcript.trim();
        // Some browsers repeat a finished sentence within a session; use it once.
        if (!result?.isFinal || !text || text === last.current) continue;
        last.current = text;
        if (wanted.current) heard.current(text);
      }
    };
    recognition.onerror = (event) => {
      if (!wanted.current) return;
      // Silence is routine; the end event starts the next session.
      if (event.error === "no-speech" || event.error === "aborted") return;
      stop();
      setError(
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Listening needs the microphone. Allow it for this site in the browser's settings (on an iPhone, Dictation must also be on), or keep Listening off."
          : `Listening stopped: ${event.message || event.error}`,
      );
    };
    // Recognisers end a session on silence; keep listening until switched off.
    recognition.onend = () => {
      if (session.current !== recognition) return;
      if (!wanted.current) return setActive(false);
      try {
        begin();
      } catch {
        stop();
        setError("Listening stopped. Tap the ear to listen again.");
      }
    };
    recognition.start();
  }, [stop]);

  const start = useCallback(() => {
    setError(null);
    if (!Recognizer) {
      setError(
        "This browser cannot listen. On an iPhone, open Sayso in Safari.",
      );
      return;
    }
    wanted.current = true;
    setActive(true);
    try {
      begin();
    } catch {
      stop();
      setError("Listening could not start. Tap the ear to try again.");
    }
  }, [begin, stop]);

  // Leaving the page, or turning the feature off, always releases the microphone.
  useEffect(() => {
    if (!enabled && wanted.current) stop();
    const hidden = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      stop();
    };
  }, [enabled, stop]);

  return { active, error, start, stop };
}
