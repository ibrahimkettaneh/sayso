import { fetch } from "expo/fetch";
import type { Settings } from "./types";
import { serverAddress } from "./model";

export async function voiceRequest<T>(
  settings: Settings,
  path: "/suggest" | "/rank" | "/picture" | "/speech" | "/transcribe",
  body: unknown,
  signal: AbortSignal,
  contentType = "application/json",
  timeoutMs = 15_000,
): Promise<T> {
  if (!settings.cloudConsent)
    throw new Error(
      "Enable cloud voice in Settings before sending audio or text.",
    );
  const address = serverAddress(settings.serverUrl);
  if (!settings.accessToken.trim())
    throw new Error("Enter your voice server access token in Settings.");
  const timeout = new AbortController();
  const abort = () => timeout.abort();
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) timeout.abort();
  // Short on purpose: a hung server must not keep someone waiting to be heard;
  // the caller falls back to the device voice.
  const timer = setTimeout(() => timeout.abort(), timeoutMs);
  try {
    const response = await fetch(address + path, {
      method: "POST",
      redirect: "error",
      signal: timeout.signal,
      headers: {
        Authorization: `Bearer ${settings.accessToken.trim()}`,
        "Content-Type": contentType,
      },
      body:
        contentType === "application/json"
          ? JSON.stringify(body)
          : (body as BodyInit),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as {
        error?: unknown;
      } | null;
      throw new Error(
        typeof data?.error === "string"
          ? data.error.slice(0, 200)
          : "Voice server unavailable. Check Settings or use device speech.",
      );
    }
    return (await response.json()) as T;
  } catch (error) {
    if (timeout.signal.aborted && !signal.aborted)
      throw new Error(
        "The voice request timed out. You can retry or use device speech.",
      );
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}
