import type { QuickOverrides } from "./quick-replies";
export type VoiceMode = "compose" | "assistant";
export type Message = { role: "user" | "assistant"; content: string };
export type Settings = {
  serverUrl: string;
  voice: "device" | "drama";
  /** Omit to follow the system's default speech voice. */
  deviceVoiceId?: string;
  rate: number;
  speakOnTap: boolean;
  quickReplies: QuickOverrides;
  /** Key into src/data sets: which vocabulary the board shows. */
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
export type SuggestRequest = {
  text: string;
  context: string;
  mode: VoiceMode;
  history: Message[];
};
export type SuggestResponse = { suggestions: string[]; reply?: string };
/** A decider request: pick among existing candidates, never write text. */
export type RankRequest = {
  heard: string;
  candidates: { id: string; label: string }[];
};
export type RankResponse = { ids: string[] };
/** A picture for one tile label. The label is the person's; the model only draws it. */
export type PictureRequest = { label: string };
export type PictureResponse = { imageBase64: string; mimeType: "image/png" | "image/jpeg" | "image/webp" };
export type SpeechResponse = { audioBase64: string; mimeType: "audio/mpeg" };
/** A personal tile. `photo` is a file name in the app's my-words folder. */
export type MyWord = {
  id: string;
  /** Zero-based position across all personal board pages. */
  slot: number;
  label: string;
  say?: string;
  photo?: string;
};
