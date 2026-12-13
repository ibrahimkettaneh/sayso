import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";

/**
 * Listening for the conversation partner. Speech never reaches this app's
 * server: Android's own recognizer turns it into text, on the device when
 * the phone supports it. The app only reads the final text of each
 * utterance, hands it to the caller, and keeps nothing.
 */
export function useListen(enabled: boolean, onHeard: (text: string) => void) {
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Restart decisions must see the latest intent, not a stale closure.
  const wantedRef = useRef(false);
  const onDeviceRef = useRef(true);
  const heard = useRef(onHeard);
  heard.current = onHeard;

  const begin = useCallback((onDevice: boolean) => {
    onDeviceRef.current = onDevice;
    ExpoSpeechRecognitionModule.start({
      lang: "en-US",
      interimResults: false,
      continuous: true,
      requiresOnDeviceRecognition: onDevice,
      addsPunctuation: false,
    });
  }, []);

  const stop = useCallback(() => {
    wantedRef.current = false;
    setActive(false);
    try {
      ExpoSpeechRecognitionModule.abort();
    } catch {
      // Not started; nothing to stop.
    }
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (Platform.OS === "web") {
      setError("Listening needs the Android or iOS app.");
      return;
    }
    const permission =
      await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted) {
      setError(
        "Listening needs the microphone. Allow it in Android settings, or keep Listening off.",
      );
      return;
    }
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
      setError("This phone has no speech recognition service.");
      return;
    }
    wantedRef.current = true;
    setActive(true);
    begin(ExpoSpeechRecognitionModule.supportsOnDeviceRecognition());
  }, [begin]);

  useSpeechRecognitionEvent("result", (event) => {
    const text = event.results[0]?.transcript?.trim();
    if (event.isFinal && text && wantedRef.current) heard.current(text);
  });
  // Recognizers end a session on silence; keep listening until switched off.
  useSpeechRecognitionEvent("end", () => {
    if (wantedRef.current) begin(onDeviceRef.current);
    else setActive(false);
  });
  useSpeechRecognitionEvent("error", (event) => {
    if (!wantedRef.current) return;
    // Silence is routine ("no-speech"); the end event restarts the session.
    if (event.error === "no-speech" || event.error === "speech-timeout") return;
    if (onDeviceRef.current) {
      // No on-device model for this language: fall back to the phone's
      // networked recognizer (still Android's service, never our server).
      onDeviceRef.current = false;
      return;
    }
    wantedRef.current = false;
    setActive(false);
    setError(`Listening stopped: ${event.message || event.error}`);
  });

  // Leaving the app, or turning the feature off, always releases the mic.
  useEffect(() => {
    if (!enabled && wantedRef.current) stop();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") stop();
    });
    return () => {
      sub.remove();
      stop();
    };
  }, [enabled, stop]);

  return { active, error, start, stop };
}
