import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import * as Speech from "expo-speech";
import { Check } from "lucide-react-native";
import { Button, Input, Text } from "./ui";
import {
  VOICES_PER_PAGE,
  deviceVoiceChoices,
  readDeviceVoices,
  searchDeviceVoices,
} from "../../shared/device-voices";

type Props = {
  value?: string;
  speaking: boolean;
  onSave: (id?: string) => void;
  onPreview: (
    text: string,
    id: string | undefined,
    report: (message: string) => void,
  ) => Promise<void>;
  onStop: () => Promise<void>;
};

export function DeviceVoicePicker(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <View className="mt-3 gap-2">
      <Button
        variant="outline"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
      >
        <Text>{open ? "Close voice list" : "Choose device voice"}</Text>
      </Button>
      {open && <VoiceList {...props} onClose={() => setOpen(false)} />}
    </View>
  );
}

function VoiceList({
  value,
  speaking,
  onPreview,
  onSave,
  onStop,
  onClose,
}: Props & { onClose: () => void }) {
  const [voices, setVoices] = useState<ReturnType<typeof deviceVoiceChoices>>(
    [],
  );
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [attempt, setAttempt] = useState(0);
  const [id, setId] = useState(value);
  const [words, setWords] = useState("I have something to say.");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");
  const previewRequested = useRef(false);

  // The settings sheet and the inline list can both dismiss a pending preview.
  useLayoutEffect(
    () => () => {
      if (previewRequested.current) void onStop();
    },
    [onStop],
  );
  useEffect(() => {
    let active = true;
    readDeviceVoices(Speech.getAvailableVoicesAsync)
      .then((list) => {
        if (!active) return;
        setVoices(
          deviceVoiceChoices(
            list,
            Intl.DateTimeFormat().resolvedOptions().locale,
          ),
        );
        setStatus("ready");
      })
      .catch(() => {
        if (active) setStatus("failed");
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const matches = useMemo(
    () => searchDeviceVoices(voices, query),
    [voices, query],
  );
  const pages = Math.ceil(matches.length / VOICES_PER_PAGE);
  const selected = voices.find((voice) => voice.identifier === id);
  const available = !id || !!selected;

  function stopPreview() {
    if (previewRequested.current) void onStop();
    previewRequested.current = false;
  }

  function choose(next?: string) {
    stopPreview();
    setError("");
    setId(next);
  }

  return (
    <View className="gap-2 rounded-xl border border-[#c6d2c3] bg-white p-3">
      <Text accessibilityRole="header" className="font-semibold">
        Device voices
      </Text>
      <Text className="text-sm text-[#52604e]">
        The voice list may include voices that need internet or a download.
        To hear which work offline, turn off Wi-Fi and mobile data before
        previewing.
      </Text>
      <Text>Search by voice or language</Text>
      <Input
        accessibilityLabel="Search device voices by name or language"
        placeholder="Name or language code"
        autoCapitalize="none"
        autoCorrect={false}
        value={query}
        onChangeText={(text) => {
          setQuery(text);
          setPage(0);
        }}
      />
      <Button
        variant={!id ? "secondary" : "outline"}
        accessibilityRole="radio"
        accessibilityState={{ checked: !id }}
        onPress={() => choose()}
      >
        {!id && <Check size={18} color="#214f40" />}
        <Text>System default</Text>
      </Button>
      {status === "loading" && (
        <Text accessibilityLiveRegion="polite">Loading device voices…</Text>
      )}
      {status === "failed" && (
        <>
          <Text accessibilityRole="alert">
            Could not load device voices. You can still use the system default.
          </Text>
          <Button
            variant="outline"
            onPress={() => {
              setStatus("loading");
              setAttempt(attempt + 1);
            }}
          >
            <Text>Retry voice list</Text>
          </Button>
        </>
      )}
      {status === "ready" && matches.length === 0 && (
        <Text accessibilityLiveRegion="polite">
          {voices.length
            ? "No matching voices."
            : "The device listed no voices to choose from."}
        </Text>
      )}
      {matches
        .slice(page * VOICES_PER_PAGE, (page + 1) * VOICES_PER_PAGE)
        .map((voice) => (
          <Button
            key={voice.identifier}
            variant={id === voice.identifier ? "secondary" : "outline"}
            accessibilityRole="radio"
            accessibilityState={{ checked: id === voice.identifier }}
            onPress={() => choose(voice.identifier)}
          >
            {id === voice.identifier && <Check size={18} color="#214f40" />}
            <Text className="flex-shrink">
              {voice.name} · {voice.language}
            </Text>
          </Button>
        ))}
      {pages > 1 && (
        <>
          <Text accessibilityLiveRegion="polite">
            Voice list page {page + 1} of {pages}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={page === 0}
              onPress={() => setPage(page - 1)}
            >
              <Text>Previous voices</Text>
            </Button>
            <Button
              variant="outline"
              disabled={page + 1 === pages}
              onPress={() => setPage(page + 1)}
            >
              <Text>More voices</Text>
            </Button>
          </View>
        </>
      )}
      {id && !available && status === "ready" && (
        <Text accessibilityRole="alert">
          Your saved voice is unavailable. Speech will use the system default.
        </Text>
      )}
      <Text className="font-semibold">Preview words</Text>
      <Input
        accessibilityLabel="Words to preview"
        value={words}
        maxLength={2000}
        multiline
        onChangeText={(text) => {
          stopPreview();
          setError("");
          setWords(text);
        }}
      />
      <Text className="text-sm text-[#52604e]">
        {selected
          ? `${selected.name} · ${selected.language}`
          : (id ?? "System default")}
        {" · "}
        {selected?.localService === true
          ? "Reported as local"
          : "Offline availability unknown"}
      </Text>
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
      <View className="flex-row flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={
            !speaking && (!words.trim() || !available || status !== "ready")
          }
          onPress={() => {
            setError("");
            if (speaking) stopPreview();
            else {
              previewRequested.current = true;
              void onPreview(words, id, setError);
            }
          }}
        >
          <Text>{speaking ? "Stop preview" : "Preview voice"}</Text>
        </Button>
        <Button
          disabled={!available}
          onPress={() => {
            onSave(id);
            onClose();
          }}
        >
          <Text>Use this voice</Text>
        </Button>
      </View>
    </View>
  );
}
