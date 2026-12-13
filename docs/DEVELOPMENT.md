# Developing Sayso

Sayso is first a web app, made to be opened on an iPhone, and second an Android
app. Both draw the same boards from the same logic.

| Folder | What it is |
|---|---|
| `web/` | **The main app.** React and TypeScript, built with Vite, styled with Tailwind. Plain DOM: real buttons, the browser's `<dialog>`, CSS grid. |
| `server/` | The optional Sayso server (Node, no framework). Speaks, ranks, draws and reads pictures through model providers. |
| `shared/` | Everything both apps and the server agree on: the boards (`data/`), the board logic, saved-data readers, and `contract.ts`, the one description of the server's API. No React, no browser or phone APIs. |
| `native/` | The Android app (Expo / React Native, NativeWind). Kept working; new work goes to `web/` first. |
| `modules/`, `plugins/`, `app.json`, `index.ts`, `metro.config.js`, `babel.config.js`, `tailwind.config.js`, `global.css` | Expo plumbing for the Android app. They must sit at the top level. |

## Type safety, end to end

- **One contract.** `shared/contract.ts` holds a [zod](https://zod.dev) schema
  for the input and output of every server route. The server parses each
  request with it and checks its own answer against it before replying
  (`server/index.ts`). The apps call through `createApi` in `shared/api.ts`:
  the route name fixes the input type, and the reply is parsed with the same
  schema before it is returned. A handler that is missing or has the wrong
  shape does not compile (`Handlers` in `server/providers.ts`).
- **Provider replies are parsed too.** Nothing from OpenRouter or Soniox is
  used before a schema has accepted it; there is no `any` in the server.
- **Saved data is read, never trusted.** What comes back from storage or a
  backup file goes through `readSaved`, `readBackup`, `readMyBoard` and
  `readQuickOverrides`, which return typed values or throw without overwriting
  what was stored.
- **Strict compiler settings.** `web/` and `server/`, and through them all of
  `shared/`, compile under `tsconfig.strict.json`: `strict`,
  `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `noImplicitReturns`, `noUnusedLocals` and more. The Android app compiles
  under Expo's base settings with `strict`.

To add a server route: add it to `routes` in `shared/contract.ts`, add its
handler in `server/providers.ts` (the compiler will insist), and call it with
`callServer(settings, "name", input, signal)`.

## Vocabularies

Two vocabularies are bundled, both in
[Open Board Format](https://www.openboardformat.org):

- **CommuniKate 20** (`communikate20`, the default) by Kate McCallum: 96 linked
  boards on a 4×5 grid. Boards CC BY-NC-SA.
- **Vocal Flair 40** (`vocalflair40`) by OpenAAC: 95 boards on a 5×8 grid
  (landscape), about 2,300 words, with core words on the first page and topic
  folders (questions, people, actions, places, time, feelings, describe).
  Boards CC BY 4.0. CoughDrop-only features (word endings, dynamic suggestions)
  are left out.

Symbols are ARASAAC (CC BY-NC-SA), Mulberry (CC BY-SA), Sclera (CC BY-NC),
Twemoji, Noun Project icons and others, credited per set in
[assets/symbols/CREDITS.md](../assets/symbols/CREDITS.md). **These licences allow
non-commercial use only.** Neither is a clinically fitted vocabulary; choose
the set and words with the person who will use it.

To add or replace a set (needs `rsvg-convert` and `curl`):

```sh
mkdir /tmp/boards && unzip set.obz -d /tmp/boards
node scripts/import-obz.mjs mykey /tmp/boards "Display name"
# a public CoughDrop board and everything it links to, as .obf files:
node scripts/fetch-coughdrop.mjs vocal-flair/vocal-flair-40 /tmp/vf40
node scripts/import-obz.mjs vocalflair40 /tmp/vf40 "Vocal Flair 40"
```

Each set becomes `shared/data/sets/<key>.ts`; `shared/data/index.ts`,
`native/symbols.ts` and the credits are rebuilt from all sets, and symbols no
set uses are deleted. The web app needs no generated list: it loads
`symbols/<id>.png` by the id in the board data.

## Run

Requires Node 22.13+ and npm. Dependencies are locked in `package-lock.json`.

```sh
npm ci
npm run dev        # the web app at http://localhost:5173
npm run build      # the web app into dist-web/, ready for any static host
npm run preview    # serve dist-web/ locally
npm run server     # the optional Sayso server (see server/README.md)
```

`npm run build` also copies the tile pictures into `dist-web/symbols/`, writes
`precache.json` (every file, for the offline cache) and stamps the service
worker `web/public/sw.js` with a fingerprint of the build, so a new build
replaces the old cache. The build uses relative addresses, so the same files
work under a sub-path or at the top of a domain.

The public copy is the `sayso-web` repository's `main` branch, served by GitHub
Pages: publishing is a copy of `dist-web/` plus `LICENSE`,
`assets/symbols/CREDITS.md` and that repository's small README. If the address
changes, update `WEB_APP_URL` in `shared/links.ts`, which the Android app's
printed QR codes point at. The web app itself builds its links from wherever
it is served.

### What the web app does for the iPhone

These are in `web/src/main.tsx`, `web/src/speech.ts` and `web/src/styles.css`,
each with a comment saying why:

- Safari lets a page speak only after a tap has started speech, so the first
  tap anywhere speaks a silent blank, and the server voice primes its audio
  element inside the tap before the audio has been fetched.
- The page never scrolls, bounces or zooms on a double tap; holding a tile does
  not select text or open the picture menu; fields use 16 px text so focusing
  one does not zoom the page.
- The app is as tall as the visible viewport, so the keyboard does not cover
  the Speak button, and it pads the notch and home-indicator areas itself.
- Labels shrink to fit their tile with CSS container units instead of
  splitting a word.
- Saved data uses the same `localStorage` key and IndexedDB store as the
  earlier web version, so words saved there are still there.

### The Android app

```sh
npm run android:start   # Expo dev server
npm run android         # build and run a development app
```

Use a matching Expo Go version, or build a development app after installing the
Android SDK and Java required by Expo SDK 58. On a physical phone, Metro must
be reachable from that phone. Do not install over another app or uninstall to
resolve signing conflicts.

The Android app has a small native module in `modules/sayso-native` (text
reading and image labels through ML Kit, NFC sticker writing), so reading a
screenshot, camera choices and sticker writing need a real build and are absent
in Expo Go. `plugins/with-sayso-android.js` adds the NFC link filter and
compresses native libraries, which keeps the APK under 100 MB.

`eas.json` includes a `preview` APK profile for a configured Expo/EAS account:
`npx eas-cli build --platform android --profile preview`. EAS account/project setup
and signing are needed before this produces an installable APK.

## The optional server

Follow [server/README.md](../server/README.md). Provider keys belong only in
`server/.env`. In the app's Settings, enter the server's HTTPS address and
access token and switch Cloud voice on (it starts off each time the app is
opened). This is a single-owner service with a shared app token, not
multi-user authentication.

Saved words and settings are kept without app-level encryption: in the
browser's `localStorage` (photos in IndexedDB) on the web, in AsyncStorage on
Android. The server token is kept in `localStorage` on the web and in
SecureStore on Android. The message being built is kept in memory only.

## Validate

```sh
npm run typecheck   # web and server under the strict settings, then the Android app
npm test            # shared logic, the contract, and the server with stand-in providers
npm run build
npx expo export --platform android --output-dir dist/android-bundle
```

Tests use synthetic provider responses. They cover authentication, input
bounds, provider payloads, cancellation, Soniox cleanup, local state
protection, the typed client against a live server, and that every board tile
has a grid slot, a symbol file and a valid link. The Android export checks the
JavaScript bundle; it does not produce an APK or establish device or audio
acceptance. Live provider operation needs the owner's credentials. Test voices,
permissions and accessibility on the intended phone before relying on it.

Expo's dependency tree currently reports moderate glob/minimatch advisories in its
build tools. The suggested automated audit fix downgrades Expo across major SDKs;
it has not been applied. Recheck upstream compatible fixes before distribution.
