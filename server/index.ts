import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { ApiError, createProviders, type ProviderConfig } from "./providers";
import type { PictureRequest, RankRequest, SuggestRequest } from "../src/lib/types";

export type ServerConfig = ProviderConfig & {
  token: string;
  origins: string[];
  host?: string;
  port?: number;
};
export function configFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): ServerConfig {
  return {
    token: env.AAC_CLIENT_TOKEN?.trim() || "",
    sonioxKey: env.SONIOX_API_KEY?.trim(),
    routerKey: env.OPENROUTER_API_KEY?.trim(),
    speechVoice: env.AAC_SPEECH_VOICE?.trim(),
    origins: (
      env.AAC_ALLOWED_ORIGINS || "http://localhost:8081,http://localhost:19006"
    )
      .split(",")
      .map((value: string) => value.trim())
      .filter(Boolean),
    host: env.HOST || "127.0.0.1",
    port: Number(env.PORT || 8787),
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function string(value: unknown, maximum: number): value is string {
  return typeof value === "string" && value.length <= maximum;
}
export function validateSuggestion(value: unknown): SuggestRequest {
  if (
    !isObject(value) ||
    !string(value.text, 2000) ||
    !string(value.context, 8000) ||
    !["compose", "assistant"].includes(value.mode as string) ||
    !Array.isArray(value.history) ||
    value.history.length > 12 ||
    !value.history.every(
      (item) =>
        isObject(item) &&
        ["user", "assistant"].includes(item.role as string) &&
        string(item.content, 2000),
    ) ||
    (!value.text.trim() && !value.context.trim())
  )
    throw new ApiError(
      400,
      "Add a message (up to 2,000 characters) or conversation context (up to 8,000 characters).",
    );
  const result = value as unknown as SuggestRequest;
  if (
    result.history.reduce(
      (sum, item) => sum + item.content.length,
      result.text.length + result.context.length,
    ) > 12000
  ) {
    throw new ApiError(
      400,
      "This conversation is too long. Clear it and start a new conversation.",
    );
  }
  return {
    text: result.text,
    context: result.context,
    mode: result.mode,
    history: result.history.map(({ role, content }) => ({ role, content })),
  };
}

export function validatePicture(value: unknown): PictureRequest {
  if (!isObject(value) || !string(value.label, 100) || !value.label.trim())
    throw new ApiError(400, "Send the tile label (up to 100 characters).");
  return { label: value.label.trim() };
}

export function validateRank(value: unknown): RankRequest {
  if (
    !isObject(value) ||
    !string(value.heard, 300) ||
    !value.heard.trim() ||
    !Array.isArray(value.candidates) ||
    !value.candidates.length ||
    value.candidates.length > 350 ||
    !value.candidates.every(
      (item) =>
        isObject(item) &&
        string(item.id, 96) &&
        (item.id as string).trim() &&
        string(item.label, 120) &&
        (item.label as string).trim(),
    )
  )
    throw new ApiError(
      400,
      "Send the heard sentence (up to 300 characters) and 1 to 350 candidates.",
    );
  const input = value as unknown as RankRequest;
  return {
    heard: input.heard,
    candidates: input.candidates.map(({ id, label }) => ({ id, label })),
  };
}

async function readBody(
  request: IncomingMessage,
  limit: number,
  signal: AbortSignal,
): Promise<Buffer> {
  const declared = Number(request.headers["content-length"]);
  if (Number.isFinite(declared) && declared > limit)
    throw new ApiError(413, "This recording or message is too large.");
  const pieces: Buffer[] = [];
  let size = 0;
  const onAbort = () => request.destroy();
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    signal.throwIfAborted();
    for await (const piece of request) {
      signal.throwIfAborted();
      size += piece.length;
      if (size > limit)
        throw new ApiError(413, "This recording or message is too large.");
      pieces.push(Buffer.from(piece));
    }
    return Buffer.concat(pieces);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

function jsonBody(buffer: Buffer): unknown {
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    throw new ApiError(400, "The request must contain valid JSON.");
  }
}
function reply(response: ServerResponse, status: number, body: unknown) {
  if (response.destroyed) return;
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(body));
}

export function createAACServer(
  config: ServerConfig,
  providerFetch: typeof fetch = fetch,
) {
  const providers = createProviders(config, providerFetch);
  let active = 0;
  let windowStarted = Date.now();
  let requests = 0;
  const server = createServer(async (request, response) => {
    const origin = request.headers.origin;
    response.setHeader("Vary", "Origin");
    if (origin) {
      if (!config.origins.includes(origin))
        return reply(response, 403, {
          error: "This web origin is not allowed.",
        });
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader(
        "Access-Control-Allow-Headers",
        "Authorization, Content-Type",
      );
      response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    }
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.url === "/health" && request.method === "GET") {
      return reply(response, 200, {
        ok: true,
        providers: {
          stt: !!config.sonioxKey,
          llm: !!config.routerKey,
          tts: !!config.routerKey,
        },
      });
    }
    const supplied = request.headers.authorization || "";
    const expected = `Bearer ${config.token}`;
    if (config.token.length < 24)
      return reply(response, 503, {
        error:
          "Set AAC_CLIENT_TOKEN to a random token of at least 24 characters on the server.",
      });
    if (
      Buffer.byteLength(supplied) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
    ) {
      return reply(response, 401, {
        error: "The app access token is missing or incorrect. Check Settings.",
      });
    }
    if (
      request.method !== "POST" ||
      !["/suggest", "/rank", "/picture", "/speech", "/transcribe"].includes(
        request.url || "",
      )
    )
      return reply(response, 404, { error: "Endpoint not found." });
    if (Date.now() - windowStarted > 60000) {
      requests = 0;
      windowStarted = Date.now();
    }
    if (++requests > 60 || active >= 4)
      return reply(response, 429, {
        error: "Too many requests. Wait a moment and try again.",
      });
    active++;
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      request.url === "/transcribe" ? 70000 : 40000,
    );
    const disconnected = () => {
      if (!response.writableEnded) controller.abort();
    };
    request.on("aborted", disconnected);
    response.on("close", disconnected);
    try {
      const mime = (request.headers["content-type"] || "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      if (request.url === "/transcribe") {
        if (
          ![
            "audio/mp4",
            "audio/m4a",
            "audio/x-m4a",
            "audio/webm",
            "audio/wav",
            "audio/mpeg",
          ].includes(mime)
        )
          throw new ApiError(415, "Use an M4A, WebM, WAV or MP3 recording.");
        const body = await readBody(
          request,
          10 * 1024 * 1024,
          controller.signal,
        );
        if (!body.length)
          throw new ApiError(
            400,
            "The recording was empty. Please record again.",
          );
        reply(
          response,
          200,
          await providers.transcribe(body, mime, controller.signal),
        );
      } else {
        if (mime !== "application/json")
          throw new ApiError(415, "Use application/json for this request.");
        const value = jsonBody(
          await readBody(request, 64 * 1024, controller.signal),
        );
        if (request.url === "/suggest")
          reply(
            response,
            200,
            await providers.suggest(
              validateSuggestion(value),
              controller.signal,
            ),
          );
        else if (request.url === "/rank")
          reply(
            response,
            200,
            await providers.rank(validateRank(value), controller.signal),
          );
        else if (request.url === "/picture")
          reply(
            response,
            200,
            await providers.picture(validatePicture(value), controller.signal),
          );
        else {
          if (
            !isObject(value) ||
            !string(value.text, 2000) ||
            !value.text.trim() ||
            (value.rate !== undefined &&
              (typeof value.rate !== "number" ||
                !Number.isFinite(value.rate) ||
                value.rate < 0.5 ||
                value.rate > 2))
          ) {
            throw new ApiError(
              400,
              "Add speech text up to 2,000 characters and a rate between 0.5 and 2.",
            );
          }
          reply(
            response,
            200,
            await providers.speech(
              value.text.trim(),
              (value.rate as number | undefined) ?? 1,
              controller.signal,
            ),
          );
        }
      }
    } catch (error) {
      if (error instanceof ApiError)
        reply(response, error.status, { error: error.message });
      else if (controller.signal.aborted)
        reply(response, 504, {
          error:
            "The voice request was stopped or timed out. Please try again.",
        });
      else
        reply(response, 502, {
          error: "The voice provider is unavailable. Please try again.",
        });
    } finally {
      clearTimeout(timer);
      request.off("aborted", disconnected);
      response.off("close", disconnected);
      active--;
    }
  });
  server.requestTimeout = 75000;
  server.headersTimeout = 15000;
  return server;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const config = configFromEnv();
  if (
    !Number.isInteger(config.port) ||
    config.port! < 1 ||
    config.port! > 65535
  )
    throw new Error("PORT must be a valid TCP port.");
  if (config.token.length < 24)
    throw new Error(
      "Set AAC_CLIENT_TOKEN to a random token of at least 24 characters in server/.env.",
    );
  createAACServer(config).listen(config.port, config.host, () =>
    console.log(`AAC voice server listening on ${config.host}:${config.port}.`),
  );
}
