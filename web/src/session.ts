import { z } from "zod";
import type { Item } from "./draft";
import { photoName, photoUrl } from "./photos";
import { symbolUrl } from "./ui";

/**
 * What the person was in the middle of: the message, the typed text, the page
 * and what they said recently. iPhone Safari reloads a page it has put in the
 * background to save memory; without this, a half-built message is gone when
 * they come back. It lives in sessionStorage, so it survives a reload and is
 * forgotten when the tab or the Home Screen app is closed.
 */
const KEY = "sayso.session.v1";
const text = z.string().max(2000);
const saved = z.object({
  draft: z
    .array(
      z.object({
        label: text,
        say: text,
        spelled: z.boolean().optional(),
        spaceAfter: z.boolean().optional(),
        /** A picture is saved as what it is, never as an address that dies with the page. */
        symbol: z
          .string()
          .regex(/^\w{1,64}$/)
          .optional(),
        photo: z.string().max(120).optional(),
      }),
    )
    .max(300),
  path: z.array(z.string().max(100)).max(30),
  typed: text,
  recent: z.array(text).max(20),
});
export type Session = {
  draft: Item[];
  path: string[];
  typed: string;
  recent: string[];
};

const symbolIn = (url: string) => /^symbols\/(\w+)\.png$/.exec(url)?.[1];

export function saveSession(session: Session) {
  const value: z.input<typeof saved> = {
    ...session,
    draft: session.draft.map(({ label, say, spelled, spaceAfter, image }) => {
      const symbol = image ? symbolIn(image) : undefined;
      const photo = image && !symbol ? photoName(image) : undefined;
      return {
        label,
        say,
        ...(spelled ? { spelled } : {}),
        ...(spaceAfter ? { spaceAfter } : {}),
        ...(symbol ? { symbol } : {}),
        ...(photo ? { photo } : {}),
      };
    }),
  };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // No room or no storage: the message simply is not kept across a reload.
  }
}

/** Null when there is nothing to pick up, or it cannot be read. Call after photos have loaded. */
export function loadSession(): Session | null {
  let raw: unknown;
  try {
    raw = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
  const session = saved.safeParse(raw);
  if (!session.success) return null;
  return {
    ...session.data,
    draft: session.data.draft.map(
      ({ label, say, spelled, spaceAfter, symbol, photo }) => {
        const image = symbol ? symbolUrl(symbol) : photo ? photoUrl(photo) : "";
        return {
          label,
          say,
          ...(spelled ? { spelled } : {}),
          ...(spaceAfter ? { spaceAfter } : {}),
          ...(image ? { image } : {}),
        };
      },
    ),
  };
}
