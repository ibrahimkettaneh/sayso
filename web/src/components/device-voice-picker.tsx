import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import {
  VOICES_PER_PAGE,
  deviceVoiceChoices,
  readDeviceVoices,
  searchDeviceVoices,
} from "../../../shared/device-voices";
import { deviceSpeech } from "../speech";
import { Button, Input, TextArea } from "../ui";

type Props = {
  value?: string | undefined;
  speaking: boolean;
  onSave(id?: string): void;
  onPreview(
    text: string,
    id: string | undefined,
    report: (message: string) => void,
  ): Promise<void>;
  onStop(): void;
};

export function DeviceVoicePicker(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3 flex flex-col gap-2">
      <Button
        variant="outline"
        aria-expanded={open}
        onPress={() => setOpen(!open)}
      >
        {open ? "Close voice list" : "Choose device voice"}
      </Button>
      {open && <VoiceList {...props} onClose={() => setOpen(false)} />}
    </div>
  );
}

function VoiceList({
  value,
  speaking,
  onPreview,
  onSave,
  onStop,
  onClose,
}: Props & { onClose(): void }) {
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

  // Closing the list or the settings sheet stops a preview that is still playing.
  useLayoutEffect(
    () => () => {
      if (previewRequested.current) onStop();
    },
    [onStop],
  );
  useEffect(() => {
    let active = true;
    readDeviceVoices(deviceSpeech.getAvailableVoicesAsync)
      .then((list) => {
        if (!active) return;
        setVoices(deviceVoiceChoices(list, navigator.language));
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
    if (previewRequested.current) onStop();
    previewRequested.current = false;
  }
  function choose(next?: string) {
    stopPreview();
    setError("");
    setId(next);
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[#c6d2c3] bg-white p-3">
      <h4 className="font-semibold">Device voices</h4>
      <p className="text-sm text-[#52604e]">
        These are the voices this phone or computer already has. On an iPhone,
        more voices can be added in the Settings app, under Accessibility,
        Spoken Content, Voices.
      </p>
      <span>Search by voice or language</span>
      <Input
        label="Search device voices by name or language"
        placeholder="Name or language code"
        autoCapitalize="none"
        autoCorrect="off"
        value={query}
        onText={(text) => {
          setQuery(text);
          setPage(0);
        }}
      />
      <Button
        variant={!id ? "secondary" : "outline"}
        role="radio"
        aria-checked={!id}
        onPress={() => choose()}
      >
        {!id && <Check size={18} />}
        System default
      </Button>
      {status === "loading" && <p aria-live="polite">Loading device voices…</p>}
      {status === "failed" && (
        <>
          <p role="alert">
            Could not load device voices. You can still use the system default.
          </p>
          <Button
            variant="outline"
            onPress={() => {
              setStatus("loading");
              setAttempt(attempt + 1);
            }}
          >
            Retry voice list
          </Button>
        </>
      )}
      {status === "ready" && matches.length === 0 && (
        <p aria-live="polite">
          {voices.length
            ? "No matching voices."
            : "The device listed no voices to choose from."}
        </p>
      )}
      {matches
        .slice(page * VOICES_PER_PAGE, (page + 1) * VOICES_PER_PAGE)
        .map((voice) => (
          <Button
            key={voice.identifier}
            variant={id === voice.identifier ? "secondary" : "outline"}
            role="radio"
            aria-checked={id === voice.identifier}
            onPress={() => choose(voice.identifier)}
          >
            {id === voice.identifier && <Check size={18} />}
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {voice.name} · {voice.language}
            </span>
          </Button>
        ))}
      {pages > 1 && (
        <>
          <p aria-live="polite">
            Voice list page {page + 1} of {pages}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={page === 0}
              onPress={() => setPage(page - 1)}
            >
              Previous voices
            </Button>
            <Button
              variant="outline"
              disabled={page + 1 === pages}
              onPress={() => setPage(page + 1)}
            >
              More voices
            </Button>
          </div>
        </>
      )}
      {id && !available && status === "ready" && (
        <p role="alert">
          Your saved voice is unavailable. Speech will use the system default.
        </p>
      )}
      <span className="font-semibold">Preview words</span>
      <TextArea
        label="Words to preview"
        value={words}
        maxLength={2000}
        onText={(text) => {
          stopPreview();
          setError("");
          setWords(text);
        }}
      />
      <p className="text-sm text-[#52604e]">
        {selected
          ? `${selected.name} · ${selected.language}`
          : (id ?? "System default")}
        {" · "}
        {selected?.localService === true
          ? "Reported as on this device"
          : "May need the internet"}
      </p>
      {!!error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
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
          {speaking ? "Stop preview" : "Preview voice"}
        </Button>
        <Button
          disabled={!available}
          onPress={() => {
            onSave(id);
            onClose();
          }}
        >
          Use this voice
        </Button>
      </div>
    </div>
  );
}
