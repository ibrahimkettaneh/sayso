import { useState, type ReactNode } from "react";
import { AudioLines, Check, LayoutGrid, Volume2, X } from "lucide-react";
import { sets, type VocabularySet } from "../../../shared/data";
import { canListen } from "../listen";
import { Button, Card, Input, Modal, SwitchRow } from "../ui";
import type { AAC } from "../use-aac";
import { DeviceVoicePicker } from "./device-voice-picker";
import { QuickReplyEditor } from "./quick-reply-editor";
import { StickerMaker } from "./sticker-maker";
import { VocabularyBackup } from "./vocabulary-backup";

const RATES = [
  { value: 0.8, label: "Slower" },
  { value: 1, label: "Natural" },
  { value: 1.2, label: "Faster" },
] as const;
const PITCHES = [
  { value: 0.8, label: "Lower" },
  { value: 1, label: "Natural" },
  { value: 1.25, label: "Higher" },
] as const;
const HOLDS = [
  { value: 0, label: "Off" },
  { value: 200, label: "0.2 s" },
  { value: 400, label: "0.4 s" },
] as const;
const GAPS = [
  { value: 0, label: "Off" },
  { value: 300, label: "0.3 s" },
  { value: 600, label: "0.6 s" },
  { value: 1000, label: "1 s" },
] as const;

/** One setting chosen from a short row of buttons. */
function Choice<T extends number>({
  title,
  options,
  value,
  onChange,
  children,
}: {
  title: string;
  options: readonly { value: T; label: string }[];
  value: number;
  onChange(value: T): void;
  children?: ReactNode;
}) {
  return (
    <section>
      <h3 className="mb-3 font-semibold text-[#31513d]">{title}</h3>
      <div role="group" aria-label={title} className="flex gap-2">
        {options.map((option) => (
          <Button
            key={option.value}
            className="flex-1 px-2 text-sm"
            variant={value === option.value ? "secondary" : "outline"}
            aria-pressed={value === option.value}
            onPress={() => onChange(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      {children && (
        <p className="mt-2 text-xs leading-5 text-[#65705f]">{children}</p>
      )}
    </section>
  );
}

const VOICES = [
  ["device", "Device", Volume2],
  ["drama", "Drama 3", AudioLines],
] as const;

type AppleNavigator = Navigator & { standalone?: boolean };
/** Opened from the Home Screen, where the browser keeps a site's saved data. */
const installed =
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as AppleNavigator).standalone === true;
const apple =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

export function Settings({
  aac,
  set,
  here,
  onClose,
  onEditBoard,
  onTryHeard,
  onListeningOff,
  onSeeingOff,
}: {
  aac: AAC;
  set: VocabularySet;
  /** The page open behind Settings: what a sticker made now would open. */
  here: { label: string; slug: string | null };
  onClose(): void;
  onEditBoard(): void;
  onTryHeard(text: string): void;
  onListeningOff(): void;
  onSeeingOff(): void;
}) {
  const [busy, setBusy] = useState(false);
  const [practice, setPractice] = useState("");
  const { settings, updateSettings } = aac;
  const tryHeard = () => {
    if (practice.trim()) onTryHeard(practice.trim());
  };

  return (
    <Modal
      kind="sheet"
      label="Voice and settings"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div
        inert={busy}
        className="flex max-h-[92%] w-full max-w-xl flex-col rounded-t-[32px] bg-[#f8faf4] p-6 pb-0"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="flex-1 text-2xl font-bold text-[#214f40]">
            Voice &amp; settings
          </h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close settings"
            onPress={onClose}
          >
            <X size={22} />
          </Button>
        </div>
        <div className="scroll-y flex min-h-0 flex-1 flex-col gap-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
          {!installed && (
            <Card className="flex flex-col gap-2 border-[#c6d2c3] bg-[#eef3ea]">
              <h3 className="font-semibold text-[#31513d]">
                Keep Sayso on the Home Screen
              </h3>
              <p className="text-sm leading-6 text-[#31513d]">
                {apple
                  ? "In Safari, tap the Share button, then “Add to Home Screen”. Sayso then opens full screen like an app. It also matters for keeping your words: Safari can clear what a website has saved when it has not been opened for a while, and it does not do that to a site on the Home Screen."
                  : "Use your browser’s menu to install Sayso or add it to the Home Screen. It then opens full screen like an app, and the browser is less likely to clear your saved words."}
              </p>
            </Card>
          )}

          <section>
            <h3 className="mb-3 font-semibold text-[#31513d]">Vocabulary</h3>
            <div className="flex gap-2">
              {Object.entries(sets).map(([key, item]) => (
                <Button
                  key={key}
                  className="flex-1 px-2 text-sm"
                  variant={set === item ? "default" : "outline"}
                  aria-pressed={set === item}
                  onPress={() => updateSettings({ vocabulary: key })}
                >
                  {item.name}
                </Button>
              ))}
            </div>
            <p className="mt-2 text-xs leading-5 text-[#65705f]">
              CommuniKate 20 has 20 big tiles a page. Vocal Flair 40 has 40
              smaller tiles and about 2,200 words. Changing it moves every tile,
              so choose once and keep it.
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="font-semibold text-[#31513d]">My board</h3>
            <p className="text-xs leading-5 text-[#65705f]">
              One home page you arrange yourself, so words can sit in the rows
              and columns their hands already know from another app.
            </p>
            <Button variant="outline" onPress={onEditBoard}>
              <LayoutGrid size={18} />
              {aac.myBoard ? "Change my board" : "Set up my board"}
            </Button>
          </section>

          <VocabularyBackup aac={aac} onBusy={setBusy} />
          <QuickReplyEditor
            value={settings.quickReplies}
            onSave={(quickReplies) => updateSettings({ quickReplies })}
          />

          <section>
            <h3 className="mb-3 font-semibold text-[#31513d]">
              Speaking voice
            </h3>
            <div className="flex gap-2">
              {VOICES.map(([voice, label, Icon]) => (
                <Button
                  key={voice}
                  className="flex-1"
                  variant={settings.voice === voice ? "default" : "outline"}
                  aria-pressed={settings.voice === voice}
                  onPress={() => updateSettings({ voice })}
                >
                  <Icon size={18} />
                  {label}
                </Button>
              ))}
            </div>
            <p className="mt-2 text-xs leading-5 text-[#65705f]">
              {settings.voice === "drama" && !aac.cloudReady
                ? "Drama 3 is not connected yet, so the device voice is being used. Turn on the cloud voice below."
                : "Device uses the voices already on this phone or computer. Drama 3 sends each message to Fish Audio through your server, and falls back to the device voice if that fails."}
            </p>
            {apple && (
              <p className="mt-2 text-xs leading-5 text-[#65705f]">
                No sound? Turn the volume up with the side buttons, and check
                the silent switch on the side of the iPhone.
              </p>
            )}
            {settings.voice === "device" && (
              <DeviceVoicePicker
                value={settings.deviceVoiceId}
                speaking={aac.speaking}
                onPreview={aac.previewDeviceVoice}
                onStop={aac.stop}
                onSave={(deviceVoiceId) => updateSettings({ deviceVoiceId })}
              />
            )}
          </section>

          <Choice
            title="Speaking pace"
            options={RATES}
            value={settings.rate}
            onChange={(rate) => updateSettings({ rate })}
          />
          <Choice
            title="Voice pitch"
            options={PITCHES}
            value={settings.pitch}
            onChange={(pitch) => updateSettings({ pitch })}
          >
            Makes the device voice sound deeper or lighter, so it can be more
            their own. Preview it with the voice list above. The Drama 3 voice
            is not changed.
          </Choice>

          <Choice
            title="Hold a tile before it counts"
            options={HOLDS}
            value={settings.holdMs}
            onChange={(holdMs) => updateSettings({ holdMs })}
          >
            For a hand that brushes tiles on the way to the right one. A touch
            shorter than this is ignored, and the tile shows a blue edge when it
            is ready to let go.
          </Choice>
          <Choice
            title="Ignore a second tap for"
            options={GAPS}
            value={settings.repeatGapMs}
            onChange={(repeatGapMs) => updateSettings({ repeatGapMs })}
          >
            For a hand that taps twice by accident. After a tile counts, taps on
            any tile are ignored for this long.
          </Choice>

          <SwitchRow
            title="Say each word when tapped"
            checked={settings.speakOnTap}
            onChange={(speakOnTap) => updateSettings({ speakOnTap })}
          >
            Off builds the message silently until Speak.
          </SwitchRow>
          <SwitchRow
            title="Suggest my next word"
            checked={settings.suggestNextWords}
            onChange={(suggestNextWords) =>
              updateSettings({ suggestNextWords })
            }
          >
            Shows up to three of your own tiles you usually tap next. Learns
            only from sentences you have spoken, only in this browser. Nothing
            is ever added without your tap.
          </SwitchRow>
          <SwitchRow
            title="Camera choices"
            checked={settings.seeEnabled}
            onChange={(seeEnabled) => {
              updateSettings({ seeEnabled });
              if (!seeEnabled) onSeeingOff();
            }}
          >
            Adds a camera button. Take a photo of what is in front of you and
            Sayso points to tiles and folders you already have for it. In a
            browser this needs your Sayso server (Cloud voice, below): the photo
            is made small, sent there to be named, and not kept. It recognises
            broad things (food, a cup, a dog), not exact ones.
          </SwitchRow>

          <StickerMaker label={here.label} slug={here.slug} />

          <Card className="flex flex-col gap-3">
            <SwitchRow
              title="Listening"
              label="Enable listening"
              checked={settings.listenEnabled}
              onChange={(listenEnabled) => {
                updateSettings({ listenEnabled });
                if (!listenEnabled) onListeningOff();
              }}
            >
              Point to answers when someone asks a question.
            </SwitchRow>
            <p className="text-sm leading-6 text-[#65775b]">
              When on, an ear button appears. While the ear is red, the other
              person&rsquo;s speech is turned into text and Sayso points to
              matching answers: the choices they offered in their own words,
              your words, and tiles or folders you already have. It never writes
              new sentences and never speaks on its own. The speech is
              recognised by this browser, not by the Sayso server; on an iPhone
              that is Apple&rsquo;s dictation, which may send the sound to
              Apple. Sayso records nothing.
            </p>
            {!canListen && (
              <p className="text-sm leading-6 text-amber-900">
                This browser cannot listen. On an iPhone or iPad, open Sayso in
                Safari. You can still try a typed sentence below.
              </p>
            )}
            <SwitchRow
              title="Smarter ranking"
              label="Rank listening suggestions with the server"
              checked={settings.listenSmart}
              disabled={!settings.cloudConsent}
              onChange={(listenSmart) => updateSettings({ listenSmart })}
            >
              Needs cloud voice. Sends what was heard and your tile names to
              your own server, which picks the best of your existing tiles. It
              can only choose, never write.
            </SwitchRow>
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                tryHeard();
              }}
            >
              <Input
                label="Try a sentence someone might say"
                placeholder='Try it: "Do you want tea or coffee?"'
                value={practice}
                maxLength={300}
                enterKeyHint="go"
                onText={setPractice}
                className="flex-1"
              />
              <Button
                variant="outline"
                disabled={!practice.trim()}
                aria-label="Show answers for the typed sentence"
                onPress={tryHeard}
              >
                Try
              </Button>
            </form>
          </Card>

          <Card className="flex flex-col gap-3">
            <SwitchRow
              title="Cloud voice"
              label="Allow cloud voice"
              checked={settings.cloudConsent}
              onChange={(cloudConsent) => updateSettings({ cloudConsent })}
            >
              Starts off each time Sayso is opened. Used by the Drama 3 voice,
              smarter ranking, camera choices, reading a screenshot for My board
              and &ldquo;Make a picture&rdquo;.
            </SwitchRow>
            <p className="text-sm leading-6 text-[#65775b]">
              When on, what those features need goes to your own Sayso server,
              then to OpenRouter and its model providers (Fish Audio for the
              voice). Their retention policies apply. With it off, nothing you
              say or tap leaves this browser. The address and token below are
              kept in this browser.
            </p>
            <Input
              label="Voice server URL"
              type="url"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="https://your-voice-server.example"
              value={settings.serverUrl}
              onText={(serverUrl) => updateSettings({ serverUrl })}
            />
            <Input
              label="Voice server access token"
              type="password"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              placeholder="Server access token"
              value={settings.accessToken}
              onText={(accessToken) => updateSettings({ accessToken })}
            />
          </Card>

          <p className="text-xs leading-5 text-[#65705f]">
            {set.name}. {set.licence} Symbols include Mulberry (CC BY-SA),
            ARASAAC (Sergio Palao, Government of Aragón, CC BY-NC-SA) and Sclera
            (CC BY-NC). Non-commercial use only.
          </p>
          <Button onPress={onClose}>
            <Check size={19} />
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
}
