# Sayso server

Optional. The apps work without it. It adds the things that need a model in the
cloud: a more natural voice, smarter ranking of Listening suggestions, tile
pictures, and, for the web app, naming what a photo shows and reading a
screenshot. Every route is described once, in
[`shared/contract.ts`](../shared/contract.ts), and both this server and the
apps are checked against it.

From the project root, copy `server/.env.example` to `server/.env`, set the
provider keys and generate a random `AAC_CLIENT_TOKEN` of at least 24
characters. Run `npm run server`. Enter the server's address and the same token
in the app's Settings, then switch Cloud voice on. Provider keys stay here; the
app token is a separate credential granting access to these billable routes.

The default listener is `127.0.0.1:8787`. The apps accept HTTPS addresses and
HTTP loopback only, so a phone needs the server behind HTTPS: an authenticated
reverse proxy, a tunnel or a private network. This is a single-owner service,
not multi-user production authentication. Do not expose the development
listener directly to the public internet.

Browsers are allowed from the hosted web app
(`https://ibrahimkettaneh.github.io`) and the local development servers by
default. If you host the web app elsewhere, list its exact origin in
`AAC_ALLOWED_ORIGINS`; wildcards are not supported.

- `GET /health`: provider configuration booleans, without credentials or user data.
- `POST /rank`: JSON `{heard, candidates: [{id, label}]}` (≤300 chars, ≤350
  candidates); returns `{ids}`, up to 5 of the *given* ids, best first. The
  decider is `liquid/d1.3-ultra` through OpenRouter; any id it returns that was
  not in the request is discarded here, so this route can reorder the app's
  existing Listening tiles but can never add words.
- `POST /picture`: JSON `{label}` (≤100 characters); returns `{imageBase64,
  mimeType}`, one square picture for that tile label, drawn by
  `google/gemini-nano-banana-3` through OpenRouter's Images API (about 4 US
  cents and 11 seconds a picture when checked in December 2026). Only the
  label is sent.
- `POST /see`: JSON `{imageBase64, mimeType}`, one small photo; returns
  `{labels}`, up to 8 short lower-case names of everyday things in it, from
  `google/gemini-3.5-flash-lite`. Anything that is not a plain one-to-three
  word name is dropped here. The app then shows only tiles and folders the
  person already has for those names.
- `POST /read`: JSON `{imageBase64, mimeType}`, a screenshot of a symbol grid;
  returns `{rows}`, the label of every button row by row (`""` for an empty
  place, every row the same length, at most 12 by 12), from the same model.
  The app places its own tile for each label and the family checks the result.
- `POST /speech`: JSON `{text, rate?}`; returns MP3 base64. Uses OpenRouter's
  `fish-audio/drama-3`, fixed to Fish Audio with one stable voice per server.
- `POST /suggest` and `POST /transcribe`: older routes that no Sayso app calls.
  `/suggest` drafts text with `deepseek/deepseek-v4.1-flash`; `/transcribe`
  takes raw M4A/MP4, WebM, WAV or MP3 bytes (≤10 MiB) and returns text from
  Soniox `stt-async-v5`.

All POST routes need `Authorization: Bearer <AAC_CLIENT_TOKEN>`. Model names
and voice availability must be verified against the provider account during a
live check. `/see` and `/read` were run against the real model on 13 December
2026 with four photos and one screenshot of a 7 by 11 grid; each answer took
one to two seconds. There are no automatic fallback providers or retries. The
server bounds request size, in-flight work (4), rate (60 a minute across this
owner), provider responses and request duration (40 seconds, or 70 for
transcription).

What leaves the server: smarter ranking sends the heard sentence and tile
labels to OpenRouter; `/see` and `/read` send that one picture; `/picture`
sends one label; cloud speech sends the chosen text to OpenRouter and Fish
Audio; `/transcribe` sends the recording to Soniox. Chat and speech requests
to OpenRouter ask for providers that do not collect data. The server does not store or log
pictures, audio, transcripts or replies. It deletes its own Soniox job and
uploaded file after success, failure or cancellation, and reports a cleanup it
could not confirm. Provider retention policies still apply.

Tests use synthetic inputs and injected fetch responses. They check the
contract, authentication and cleanup without making billable provider calls.
