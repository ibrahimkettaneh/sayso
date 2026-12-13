import type { QuickOverrides } from "./quick-replies";
export type Settings = {
  serverUrl: string;
  voice: "device" | "drama";
  /** Omit to follow the system's default speech voice. */
  deviceVoiceId?: string | undefined;
  rate: number;
  speakOnTap: boolean;
  quickReplies: QuickOverrides;
  /** Key into the sets in shared/data: which vocabulary the board shows. */
  vocabulary: string;
  /** Listening for the partner's questions (opt-in; speech-to-text runs on the phone). */
  listenEnabled: boolean;
  /** Rank Listening suggestions with the server's decider (still only existing tiles). */
  listenSmart: boolean;
  /** Offer the person's own most likely next word, learned on this phone only. */
  suggestNextWords: boolean;
  /** A camera button that points to tiles for what a photo shows (on the phone). */
  seeEnabled: boolean;
  cloudConsent: boolean;
  accessToken: string;
};
export type Phrase = { id: string; text: string; category: string };
/** A personal tile. `photo` is a file name in the app's my-words folder. */
export type MyWord = {
  id: string;
  /** Zero-based position across all personal board pages. */
  slot: number;
  label: string;
  say?: string;
  photo?: string;
};
