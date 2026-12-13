import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  AUDIO_UPLOAD_TYPES,
  health,
  invalidMessage,
  routeNames,
  routes,
  transcribe,
  type Health,
  type RouteName,
  type RouteOutput,
} from "../shared/contract";
import { ApiError, createProviders, type ProviderConfig } from "./providers";

export type ServerConfig = ProviderConfig & {
  token: string;
  origins: string[];
  host?: string;
  port?: number;
};
/** Browsers allowed by default: the hosted web app and the local dev servers. */
const DEFAULT_ORIGINS =
  "https://ibrahimkettaneh.github.io,http://localhost:5173,http://localhost:8081";
export function configFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): ServerConfig {
  return {
    token: env.AAC_CLIENT_TOKEN?.trim() || "",
    sonioxKey: env.SONIOX_API_KEY?.trim(),
    routerKey: env.OPENROUTER_API_KEY?.trim(),
    speechVoice: env.AAC_SPEECH_VOICE?.trim(),
    origins: (env.AAC_ALLOWED_ORIGINS || DEFAULT_ORIGINS)
      .split(",")
      .map((value: string) => value.trim())
      .filter(Boolean),
    host: env.HOST || "127.0.0.1",
    port: Number(env.PORT || 8787),
  };
}

const routeAt = new Map<string, RouteName>(
  routeNames.map((name) => [routes[name].path, name]),
);
const isAudioUpload = (
  mime: string,
): mime is (typeof AUDIO_UPLOAD_TYPES)[number] =>
  (AUDIO_UPLOAD_TYPES as readonly string[]).includes(mime);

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
  /** Check the request, run its handler, check the answer: both ends of the contract. */
  async function run<K extends RouteName>(
    name: K,
    value: unknown,
    signal: AbortSignal,
  ): Promise<RouteOutput<K>> {
    const input = routes[name].input.safeParse(value);
    if (!input.success)
      throw new ApiError(400, invalidMessage(name, input.error));
    // The name ties the checked input to its own handler and output schema.
    const handler = providers[name] as (
      input: unknown,
      signal: AbortSignal,
    ) => Promise<unknown>;
    const output = routes[name].output.safeParse(
      await handler(input.data, signal),
    );
    if (!output.success)
      throw new ApiError(
        502,
        "The provider returned a reply that could not be used.",
      );
    return output.data as RouteOutput<K>;
  }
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
    if (request.url === health.path && request.method === "GET") {
      const body: Health = {
        ok: true,
        providers: {
          stt: !!config.sonioxKey,
          llm: !!config.routerKey,
          tts: !!config.routerKey,
        },
      };
      return reply(response, 200, body);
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
    const name = routeAt.get(request.url ?? "");
    const upload = request.url === transcribe.path;
    if (request.method !== "POST" || (!name && !upload))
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
    const timer = setTimeout(() => controller.abort(), upload ? 70000 : 40000);
    const disconnected = () => {
      if (!response.writableEnded) controller.abort();
    };
    request.on("aborted", disconnected);
    response.on("close", disconnected);
    try {
      const mime = (request.headers["content-type"] ?? "")
        .split(";", 1)
        .join("")
        .trim()
        .toLowerCase();
      if (!name) {
        if (!isAudioUpload(mime))
          throw new ApiError(415, "Use an M4A, WebM, WAV or MP3 recording.");
        const body = await readBody(
          request,
          transcribe.maxBytes,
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
          transcribe.output.parse(
            await providers.transcribe(body, mime, controller.signal),
          ),
        );
      } else {
        if (mime !== "application/json")
          throw new ApiError(415, "Use application/json for this request.");
        const value = jsonBody(
          await readBody(request, routes[name].maxBytes, controller.signal),
        );
        reply(response, 200, await run(name, value, controller.signal));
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
  const port = config.port ?? 0;
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PORT must be a valid TCP port.");
  if (config.token.length < 24)
    throw new Error(
      "Set AAC_CLIENT_TOKEN to a random token of at least 24 characters in server/.env.",
    );
  createAACServer(config).listen(port, config.host, () =>
    console.log(`Sayso server listening on ${config.host}:${port}.`),
  );
}
