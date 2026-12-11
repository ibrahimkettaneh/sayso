# AAC voice server

From the project root, copy `server/.env.example` to `server/.env`, set the two
provider keys and generate a random `AAC_CLIENT_TOKEN` of at least 24 characters.
Run `npm run server`. Enter the server URL and matching app access token in the
app's Settings, then explicitly enable cloud features. Provider keys stay here;
the app token is a separate credential granting access to these billable routes.

The default listener is `127.0.0.1:8787`. The client permits HTTPS origins and HTTP
loopback origins only. A phone's localhost normally refers to the phone itself;
use an explicitly configured USB reverse tunnel for local development, or an authenticated HTTPS
reverse proxy/private network for a remote phone. This is a single-owner service,
not multi-user production authentication. Do not expose the development listener
directly to the public internet. For Expo web, explicitly add its exact origin to
`AAC_ALLOWED_ORIGINS`; arbitrary origins and wildcard CORS are not supported.

- `GET /health`: provider configuration booleans, without credentials or user data.
- `POST /suggest`: JSON `{text, context, mode, history}`; returns editable drafts
  in compose mode, or `{reply, suggestions: []}` in assistant mode. No tools or
  automatic actions. The app decides whether to speak.
- `POST /rank`: JSON `{heard, candidates: [{id, label}]}` (≤300 chars, ≤350
  candidates); returns `{ids}` — up to 5 of the *given* ids, best first. The
  decider is `liquid/d1.3-ultra` through OpenRouter; any id it returns that was
  not in the request is discarded here, so this route can reorder the app's
  existing Listening tiles but can never add words. The app shows its offline
  suggestions immediately and treats this as a best-effort improvement.
- `POST /picture`: JSON `{label}` (≤100 characters); returns `{imageBase64,
  mimeType}`, one square picture for that tile label, drawn by
  `google/gemini-nano-banana-3` through OpenRouter's Images API (about 4 US
  cents and 11 seconds a picture when checked in December 2026). Only the
  label is sent. The app offers it as **Make a picture** when adding one of
  your own words, and the person or family decides whether to keep it.
- `POST /transcribe`: raw M4A/MP4, WebM, WAV or MP3 bytes, maximum 10 MiB. Uses
  Soniox `stt-async-v5`, so this is turn-based recorded listening, **not streaming**.
- `POST /speech`: JSON `{text, rate?}`; returns MP3 base64. Uses OpenRouter's
  `fish-audio/drama-3`, fixed to Fish Audio with one stable voice per server.

All POST routes need `Authorization: Bearer <AAC_CLIENT_TOKEN>`. The LLM is
`deepseek/deepseek-v4.1-flash` through OpenRouter. These names and voice availability
must be verified against the provider account during a live integration check.
There are no automatic fallback providers or automatic request retries. The
server bounds request size, in-flight work (4), rate (60/minute across this owner),
provider responses and request duration (40 seconds, or 70 for transcription).

Smarter ranking sends the heard sentence and tile labels (never messages or
audio) to OpenRouter; Listening sends the recorded audio to Soniox; suggestions send the entered text,
context and bounded conversation history to OpenRouter and its selected model
provider; cloud speech sends the chosen text to OpenRouter/Fish Audio. The server
does not persist or log audio, transcripts or replies. It deletes its own Soniox
job and uploaded file after success, failure or cancellation using independent
cleanup timeouts. Cleanup failures are reported, not treated as confirmed deletion.
Process crashes or network failures can leave provider resources; inspect the
Soniox console if cleanup is unconfirmed. Provider retention policies still apply.

Tests use synthetic inputs and injected fetch responses. They validate the API
contract and cleanup/authentication behavior without making billable provider calls.
