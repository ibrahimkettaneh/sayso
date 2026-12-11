import { requireOptionalNativeModule } from "expo";

export type TextLine = { text: string; x: number; y: number; width: number; height: number };
export type ReadText = { width: number; height: number; lines: TextLine[] };
type Native = {
  readText(uri: string): Promise<ReadText>;
  labelImage(uri: string): Promise<{ label: string; confidence: number }[]>;
  nfcState(): Promise<"on" | "off" | "none">;
  writeTag(uri: string): Promise<void>;
  cancelWrite(): Promise<void>;
};

/** Null on the web and on iOS, where these features are hidden. */
export const SaysoNative = requireOptionalNativeModule<Native>("SaysoNative");
