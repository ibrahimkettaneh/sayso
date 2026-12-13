import {
  errorBody,
  routes,
  type RouteInput,
  type RouteName,
  type RouteOutput,
} from "./contract";
import { serverAddress } from "./model";
import type { Settings } from "./types";

/** The part of `fetch` this client needs, so each platform can pass its own. */
export type Fetch = (
  url: string,
  init: {
    method: "POST";
    redirect: "error";
    signal: AbortSignal;
    headers: Record<string, string>;
    body: string;
  },
) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export type Connection = Pick<
  Settings,
  "cloudConsent" | "serverUrl" | "accessToken"
>;

/**
 * A typed caller for the Sayso server. The route name fixes the shape of the
 * input, and the reply is checked against the contract before it is returned,
 * so nothing unchecked reaches the app.
 */
export function createApi(request: Fetch) {
  return async function call<K extends RouteName>(
    settings: Connection,
    name: K,
    input: RouteInput<K>,
    signal: AbortSignal,
  ): Promise<RouteOutput<K>> {
    if (!settings.cloudConsent)
      throw new Error(
        "Enable cloud voice in Settings before sending audio or text.",
      );
    const address = serverAddress(settings.serverUrl);
    if (!settings.accessToken.trim())
      throw new Error("Enter your voice server access token in Settings.");
    const route = routes[name];
    const timeout = new AbortController();
    const abort = () => timeout.abort();
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) timeout.abort();
    // Short on purpose: a hung server must not keep someone waiting to be
    // heard; the caller falls back to the device voice.
    const timer = setTimeout(abort, route.timeoutMs);
    try {
      const response = await request(address + route.path, {
        method: "POST",
        redirect: "error",
        signal: timeout.signal,
        headers: {
          Authorization: `Bearer ${settings.accessToken.trim()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(input),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const failure = errorBody.safeParse(data);
        throw new Error(
          failure.success
            ? failure.data.error.slice(0, 200)
            : "Voice server unavailable. Check Settings or use device speech.",
        );
      }
      const reply = route.output.safeParse(data);
      if (!reply.success)
        throw new Error("The server sent a reply this app could not read.");
      // One route, one schema: the name ties this reply to its own output type.
      return reply.data as RouteOutput<K>;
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
  };
}
