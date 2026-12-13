import { z } from "zod";

/**
 * The one description of every request the apps can send to a Sayso server.
 * The server checks what arrives and what it sends back against these
 * schemas, and the apps call through them, so a change here is a compile
 * error on both sides until they agree.
 *
 * Nothing here lets a model write the person's words: a route may rank tiles
 * they already own, read labels off a picture, draw a picture or speak text
 * they chose.
 */

const upTo = (max: number) => z.string().max(max);
const notBlank = (value: string) => value.trim().length > 0;
const base64 = (max: number) => upTo(max).regex(/^[A-Za-z0-9+/]+={0,2}$/);

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const AUDIO_UPLOAD_TYPES = [
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/webm",
  "audio/wav",
  "audio/mpeg",
] as const;
export const MAX_GRID_SIDE = 12;

const TOO_LONG =
  "This conversation is too long. Clear it and start a new conversation.";
const SUGGEST_INVALID =
  "Add a message (up to 2,000 characters) or conversation context (up to 8,000 characters).";

type Route<I extends z.ZodType, O extends z.ZodType> = {
  path: `/${string}`;
  input: I;
  output: O;
  /** Shown when the request does not fit `input`. */
  invalid: string;
  /** Largest request body the server reads. */
  maxBytes: number;
  /** How long the app waits before giving up. */
  timeoutMs: number;
};
const route = <I extends z.ZodType, O extends z.ZodType>(value: Route<I, O>) =>
  value;

const picture = z.object({
  imageBase64: base64(4_000_000),
  mimeType: z.enum(IMAGE_TYPES),
});

export const routes = {
  /** Legacy drafting route. No Sayso app calls it; kept for existing servers' clients. */
  suggest: route({
    path: "/suggest",
    input: z
      .object({
        text: upTo(2000),
        context: upTo(8000),
        mode: z.enum(["compose", "assistant"]),
        history: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: upTo(2000),
            }),
          )
          .max(12),
      })
      .refine((value) => notBlank(value.text) || notBlank(value.context), {
        message: SUGGEST_INVALID,
      })
      .refine(
        (value) =>
          value.history.reduce(
            (sum, item) => sum + item.content.length,
            value.text.length + value.context.length,
          ) <= 12_000,
        { message: TOO_LONG },
      ),
    output: z.object({
      suggestions: z.array(upTo(600)).max(3),
      reply: upTo(2000).optional(),
    }),
    invalid: SUGGEST_INVALID,
    maxBytes: 64 * 1024,
    timeoutMs: 15_000,
  }),

  /** Pick the likeliest of the person's existing tiles for what was heard. */
  rank: route({
    path: "/rank",
    input: z.object({
      heard: upTo(300).refine(notBlank),
      candidates: z
        .array(
          z.object({
            id: upTo(96).refine(notBlank),
            label: upTo(120).refine(notBlank),
          }),
        )
        .min(1)
        .max(350),
    }),
    output: z.object({ ids: z.array(upTo(96)).max(5) }),
    invalid:
      "Send the heard sentence (up to 300 characters) and 1 to 350 candidates.",
    maxBytes: 64 * 1024,
    timeoutMs: 15_000,
  }),

  /** Draw one picture for a tile label the person wrote. */
  picture: route({
    path: "/picture",
    input: z.object({ label: upTo(100).trim().min(1) }),
    output: z.object({
      imageBase64: base64(16_000_000),
      mimeType: z.enum(IMAGE_TYPES),
    }),
    invalid: "Send the tile label (up to 100 characters).",
    maxBytes: 64 * 1024,
    timeoutMs: 60_000,
  }),

  /** Speak text the person chose, in the server's voice. */
  speech: route({
    path: "/speech",
    input: z.object({
      text: upTo(2000).trim().min(1),
      rate: z.number().min(0.5).max(2).default(1),
    }),
    output: z.object({
      audioBase64: base64(20_000_000),
      mimeType: z.literal("audio/mpeg"),
    }),
    invalid:
      "Add speech text up to 2,000 characters and a rate between 0.5 and 2.",
    maxBytes: 64 * 1024,
    timeoutMs: 15_000,
  }),

  /** Name the everyday things in a photo, so the board can point to tiles for them. */
  see: route({
    path: "/see",
    input: picture,
    output: z.object({ labels: z.array(upTo(40).trim().min(1)).max(8) }),
    invalid: "Send one PNG, JPEG or WebP photo of up to 3 MB.",
    maxBytes: 6 * 1024 * 1024,
    timeoutMs: 30_000,
  }),

  /** Read the words on a screenshot of a symbol grid, row by row. */
  read: route({
    path: "/read",
    input: picture,
    output: z.object({
      /** Every row has the same number of cells; "" is an empty place. */
      rows: z
        .array(z.array(upTo(40)).min(1).max(MAX_GRID_SIDE))
        .min(1)
        .max(MAX_GRID_SIDE)
        .refine((rows) => rows.every((row) => row.length === rows[0]?.length)),
    }),
    invalid: "Send one PNG, JPEG or WebP screenshot of up to 3 MB.",
    maxBytes: 6 * 1024 * 1024,
    timeoutMs: 45_000,
  }),
} as const;

export type RouteName = keyof typeof routes;
/** What a caller passes. */
export type RouteInput<K extends RouteName> = z.input<
  (typeof routes)[K]["input"]
>;
/** What a handler receives, after checking, trimming and defaults. */
export type RouteRequest<K extends RouteName> = z.output<
  (typeof routes)[K]["input"]
>;
export type RouteOutput<K extends RouteName> = z.output<
  (typeof routes)[K]["output"]
>;
export const routeNames = Object.keys(routes) as RouteName[];

/** The one upload route: its body is the recording itself, not JSON. */
export const transcribe = {
  path: "/transcribe",
  output: z.object({ text: upTo(12_000) }),
  maxBytes: 10 * 1024 * 1024,
} as const;

export const health = {
  path: "/health",
  output: z.object({
    ok: z.literal(true),
    providers: z.object({
      stt: z.boolean(),
      llm: z.boolean(),
      tts: z.boolean(),
    }),
  }),
} as const;
export type Health = z.output<typeof health.output>;

/** Every failure is this shape, with a sentence that can be shown as it is. */
export const errorBody = z.object({ error: z.string() });

/** The message for a request that failed its schema: a rule's own sentence, else the route's. */
export function invalidMessage(name: RouteName, error: z.ZodError): string {
  const custom = error.issues.find(
    (issue) => issue.code === "custom" && issue.message !== "Invalid input",
  );
  return custom?.message ?? routes[name].invalid;
}
