# Developing Sayso

An Expo / React Native communication board for someone who communicates with
symbols. It opens straight onto a fixed grid of picture tiles, keeps the chosen
symbols in a message strip, and speaks through the phone’s speech engine.
Offline audio depends on which voices are installed on the device.
The UI uses NativeWind, CVA and React Native Primitives in the shadcn pattern.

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

Each set becomes `src/data/sets/<key>.ts`; `src/data/index.ts`,
`src/data/symbols.ts` and the credits are rebuilt from all sets, and symbols
no set uses are deleted.

## Run

Requires Node 22.13+ and npm. Dependencies are locked in `package-lock.json`.

```sh
npm ci
npm start
```

Use a matching Expo Go version, or build an Android development app with
`npm run android` after installing the Android SDK / Java required by Expo SDK 58.
`npm run web` starts the web client. On a physical phone, Metro must be reachable
from that phone; the USB-connected laptop and this source host are separate machines.
See the owner's `aac-android-device` skill for their device route. Do not install
over another app or uninstall to resolve signing conflicts.

The Android app has a small native module in `modules/sayso-native` (text
reading and image labels through ML Kit, NFC sticker writing), so reading a
screenshot, camera choices and sticker writing need a real build and are absent
in Expo Go and on the web. `plugins/with-sayso-android.js` adds the NFC link
filter and compresses native libraries, which keeps the APK under 100 MB.

`scripts/build-web.sh` builds the web version into `dist-web/` for hosting under
`/sayso-web/` (set `SAYSO_BASE_URL` for another path, or empty for the root). It
also writes the file list the service worker in `public/sw.js` uses to keep the
site working offline. The public copy is the `sayso-web` repository's `main`
branch, served by GitHub Pages; publishing is a copy of `dist-web/` plus
`LICENSE` and `assets/symbols/CREDITS.md`. If the address changes, update
`WEB_APP_URL` in `src/lib/links.ts`, which the printed QR codes point at.

`eas.json` includes a `preview` APK profile for a configured Expo/EAS account:
`npx eas-cli build --platform android --profile preview`. EAS account/project setup
and signing are needed before this produces an installable APK. No phone install
or EAS deployment is performed by this repository's setup commands.

## Optional cloud voice

Follow [server/README.md](../server/README.md). The app uses only its `/speech`
route: OpenRouter / Fish Audio `fish-audio/drama-3` with a fixed server-selected
voice. If the request or playback fails, the message is spoken with the device
voice and a note is shown. The server's `/suggest` (DeepSeek) and `/transcribe`
(Soniox) routes remain for later trials; the app does not call them.

Provider keys belong only in `server/.env`; never in Expo public environment
variables. In Settings, enter the server's HTTPS URL and app access token and
switch the cloud voice on (it starts off each launch). This is a single-owner
service with a shared app token, not multi-user authentication.

Saved phrases and settings persist locally through AsyncStorage, without
app-level encryption. The app token uses SecureStore on native and memory only
on web. The message being built is kept in memory only. Cloud speech files are
temporary and removed after playback.

## Validate

```sh
npm run typecheck
npm test
npx expo install --check
npm run export:web
npx expo export --platform android --output-dir dist/android-bundle
```

Tests use synthetic provider responses, covering authentication, input bounds,
provider payloads, cancellation, Soniox cleanup and local state protection, and
check that every board tile has a grid slot, a symbol file and a valid link. Exports
verify web packaging and the Android JavaScript/Hermes bundle; they do not produce
an APK or establish device/audio acceptance. Live provider operation needs the
owner's credentials and a reachable backend. Test voices, permissions, audio focus,
accessibility on the intended phone before relying on it.

Expo's dependency tree currently reports moderate glob/minimatch advisories in its
build tools. The suggested automated audit fix downgrades Expo across major SDKs;
it has not been applied. Recheck upstream compatible fixes before distribution.
