# Using Sayso: every feature

This is the full reference. For the short version, see the [README](../README.md).

## On the board

- **Board:** tap a tile to add it to the message strip; folder tiles (square
  corner, folder mark) open another board. Tiles never move or scroll, and empty
  slots stay empty. Each word is spoken as it is tapped unless that is turned
  off in settings.
- **Message strip:** tap the strip or **Speak** to say the whole message. The
  two small buttons remove the last word and clear the message; after a clear,
  the same button brings the message back.
- **Send as text** (web version): the share button beside the message strip
  hands the message, as plain text, to the phone's own share sheet, for
  Messages, mail or any other app. Sayso does not send anything itself, and
  nothing is spoken.
- **Edit message:** tap the pencil beside the message strip, pick the item to change,
  then choose a board or personal photo tile, type new words, or remove the item. Save
  applies the change while keeping the rest of the draft. Cancel keeps the
  original message. The correction is silent until the person chooses to speak.
- **Quick answers:** Yes, No, Maybe, I don't know and Wait sit in the same row
  on every screen and speak at once without touching the message, so a
  question can be answered before the conversation moves on. Hold a quick
  answer to show its words in large type. In the web version the large-type
  card has **Turn it round**, for someone sitting opposite. In Settings → Quick answers, set a
  button's short label and the exact words it speaks, then choose Save answer.
  Use original loads that slot's original wording for review before saving.
- **Fixed controls:** Home, Back, My phrases, My words, Keyboard, Show,
  Settings. While the voice talks, Speak becomes Stop.
- **My phrases:** tap to say a phrase at once without changing the message
  (for "Wait, I am not finished"). The expand button beside a phrase shows it
  in large type. The plus button adds the phrase to your unfinished message
  silently so you can continue with symbols or typing. Hold a phrase to edit or delete it. Messages
  spoken this session are listed below; tap to say again, hold to save.
- **My words:** a personal board of names, places, foods, shows and pets, with
  photos from the gallery. Hold the star to add, change, move or delete words.
  Personal words keep their page, row and column when the phone rotates or a
  neighbor is deleted. The editor previews which tiles a move will swap.
- **Spelling boards:** select letters to build a word, use Space to start another,
  and backspace to correct the last character. For example, tapping c, a, t
  produces “cat”. The separate phone keyboard can also supply an unfamiliar name.
- **Listening (optional, off by default):** a supporter can turn on
  Listening in settings. An ear button appears; while it is on, the phone
  turns the conversation partner's speech into text and the app points to
  matching answers in a row above the board: choices the partner offered in
  their own words ("tea or coffee?" becomes two tappable tiles), personal
  words that were mentioned, and existing tiles or folders. It never invents
  sentences and never speaks by itself. Recognition runs on the phone
  (on-device when supported) and nothing is sent to the Sayso server. A
  practice box in settings tries any typed sentence without the microphone.
  An optional **Smarter ranking** switch (needs the cloud voice server) sends
  the heard sentence and the person's tile names to their own server, where a
  decider model picks the most likely of those existing tiles. The server
  discards anything that is not a pre-existing tile id, so the model can
  rank but never write; suggestions from the phone appear instantly either way.
- **Word endings:** when the last word in the strip is a plain word, small
  `-s · -ing · -ed · -er` keys appear beside it (as in Weave Chat's core row).
  One tap turns *want* into *wanted* or *go* into *went* — common irregulars
  included — without retyping or a popup. Names and phrases are never changed.
- **Suggest my next word (optional, off by default):** shows up to three of
  the person's own tiles they usually tap next (after *I*, perhaps *want*).
  It learns only from sentences they have actually spoken with the app,
  stores the counts only on this phone, and suggests only tiles and personal
  words that already exist — a tap is the only way a suggestion is used.
- **Keyboard:** a typing page using the phone's own keyboard and its word
  suggestions. Speak the text straight away, or add it to the message silently.
  **Find a board word** searches tile labels and spoken wording offline. Select
  a result to see its route from Home and highlight its tile. Tap the highlighted
  tile when you want to add it. Holding the keyboard icon opens the finder directly.
- **Show:** the message full screen in large letters, for noisy places or when
  the voice wasn't heard. Tap to close.
- **Settings:** tap the gear and choose Open settings, or hold the gear. Vocabulary (CommuniKate 20 or Vocal Flair 40),
  voice, pace, per-word speech and the optional
  cloud voice live here, away from everyday use.

In Settings, choose Device and open the voice picker to search voices reported
by the system, preview your own wording and save a voice. Preview uses the
device speech engine. Some system voices need internet or a download. Try the
chosen voice with Wi-Fi and mobile data off before relying on it offline.

The app requests no camera permission, and asks for the microphone only when Listening is switched on. Sayso contacts its voice
server only when the person enables the cloud voice and selects Drama 3, or
turns on Smarter ranking for Listening.

My phrases are shown grouped under their categories (Everyday, Needs, and any
category a saved phrase carries), so a growing phrase bank stays scannable.

## Touch, for hands that brush or double-tap

Under **Settings**, two settings change how a tap on a tile is read. Both are
off to begin with.

- **Hold a tile before it counts** (0.2 or 0.4 seconds): a touch shorter than
  that is ignored, so tiles brushed on the way to the right one do nothing.
  The tile shows a blue edge when it is ready to let go.
- **Ignore a second tap for** (0.3, 0.6 or 1 second): after a tile counts,
  taps on any tile are ignored for that long, so an accidental double tap adds
  one word, not two.

They apply to the tiles, quick answers, suggestions, phrases and your own
words, and not to the buttons in Settings.

## Give a clue or show a silent card

Open **My phrases → Give a clue** or use the same button in **Find a word**.
Choose **Who**, **Where**, **What it does**, **What it’s like**, **What kind**
or **When** to browse the current board’s pictures. **Choose from My words**
also offers personal tiles when available. Each selection builds a separate
clue. **Show clue** displays the pictures and wording, **Speak clue** reads
them, and **Add to message** puts them in the draft. Closing the clue returns
to the unfinished message.

In **Settings → Quick answers**, choose a slot, enter the words for a partner
and enable **Show silently on tap**. Save the answer. A tap now shows that
message alone in large print. Tap the card or use Back to return. This option
travels with the vocabulary backup. Restoring a backup containing silent cards
requires Sayso 0.6.0 or later.

## My board: a home page arranged your way

For someone whose hands already know where words are in another app, the
position of a word matters as much as the word. **Settings → My board** lets
the family arrange one home page with any grid from 1 by 1 to 12 by 12.

- **By hand:** choose **Start with an empty grid**, set the rows and columns,
  tap a place, and type a word or folder name. Pick one of Sayso's tiles, a
  folder, or one of your own words, or choose **Words only, no picture** for a
  word Sayso does not have.
- **From a screenshot:** take a screenshot of the other app's home page and
  choose **Copy places from a screenshot**. Sayso reads the words, works out
  the rows and columns, and puts its own tile for each word in the same place.
  Words it has no tile for stay as plain text. Check every tile against the
  original and correct any that are wrong.
  - *In the Android app* the picture is read on the phone and nothing is
    uploaded. Crop it to just the buttons; if the grid size is wrong, correct
    the rows and columns and the tiles are placed again.
  - *In a browser* (iPhone included) the button appears once Cloud voice is on,
    because the screenshot is sent to your own Sayso server to be read. It is
    not kept.

My board becomes the first page. The Home button returns to it; from My board
the same button (shown as a grid) opens the full vocabulary, labelled **All
words**. Folders on My board open Sayso's own pages, which keep their own
layout. Only the positions and wording are copied, never another app's
pictures. My board travels in the vocabulary backup (Sayso 0.9.0 or later).

## Camera choices

Off until switched on in Settings. A camera button appears in the row above the
board. Tap it, take a photo of what is in front of you, and Sayso shows tiles
and folders you already have for what the photo shows. Hold the button to
choose an existing photo instead. It recognises broad things (food, fruit, a
cup, a dog), so it often leads to the right folder and not the exact word. The
photo is not kept.

In the Android app, recognition happens on the phone and works with the
internet off; Android asks for the camera the first time. In a browser the
button appears only while Cloud voice is on: the photo is made small and sent
to your own Sayso server, which names what it shows.

## Stickers that open a page

In **Settings → Stickers**, with the page you want open behind Settings:

- **Show a QR code to print:** any phone's camera can scan it. It opens that
  page in the browser. The link under the code can also be written to an NFC
  sticker with any NFC writing app.
- **Write an NFC sticker** (Android app, on phones with NFC): hold a blank NFC
  sticker to the back of the phone. Afterwards, touching the phone to that
  sticker opens that page in the Sayso app.

A sticker can open Home, My words, Phrases or any folder. It only opens a
page; it never adds a word or speaks.

## On an iPhone, or in any web browser

The main version of Sayso is a web page:
<https://ibrahimkettaneh.github.io/sayso-web/>. On an iPhone or iPad open it in
Safari, tap Share, then **Add to Home Screen**. It then opens full screen from
its own icon. Open it once with the internet on; after the pictures have
downloaded in the background it also opens with the internet off.

- **The screen stays on** while Sayso is in use, and for five minutes after
  the last touch, so it does not lock in the middle of a slow message. After
  that the phone's own Auto-Lock applies again. To keep the phone on Sayso
  itself, use the iPhone's Guided Access (Settings, Accessibility).
- **A message is not lost when the page reloads.** An iPhone reloads a page it
  has put in the background. The message being built, the typed text, the
  page they were on and what was said recently come back. They are forgotten
  when Sayso is closed.
- **Voice.** Speech uses the voices on the device. **Voice pitch** in Settings
  makes the chosen voice deeper or lighter. On an iPhone, more voices
  can be added in the iPhone's Settings under Accessibility, Spoken Content,
  Voices, and then chosen in Sayso's Settings. If nothing is heard, check the
  volume and the silent switch.
- **Their words stay on that phone.** Personal words, photos, phrases and My
  board are kept in that browser on that device. Safari can clear what a
  website has saved when it has not been opened for a while; a site on the
  Home Screen is not cleared that way. Either way, keep a file from
  **Settings → Vocabulary backup**. The same file moves everything to another
  phone.
- **Listening** uses the browser's own speech recognition. On an iPhone that is
  Apple's dictation, so Dictation must be on, and Safari asks for the
  microphone the first time. Sayso never receives the sound.
- **Camera choices, reading a screenshot, the cloud voice and Make a picture**
  need your own Sayso server. Enter its address and token under **Settings →
  Cloud voice** once; they are remembered. Cloud voice itself starts off each
  time Sayso is opened.
- **NFC stickers** cannot be written from a web page. Print the QR code
  instead.

## Back up or restore

In **Settings → Vocabulary backup**, choose **Save backup to folder** and select
a folder in Android’s file picker (in a browser, **Download backup file**). The JSON file contains the saved phrases,
personal words and photos, My board, tile positions and pronunciations, quick answers,
vocabulary, voice choice, pace and tap speech preference. Anyone with the file
can read it. The file excludes drafts, history, provider credentials, server
address and cloud consent. Limits are 32 MiB per file and 12 MiB per photo.

On the receiving phone, choose **Choose backup to restore**, pick the file,
review its word, phrase and photo counts, then choose **Replace from backup**.
Cancel keeps the current vocabulary. Restore switches cloud speech off. The
system supplies available device voices on each phone. The app checks the whole
file and stages its photos before replacing the saved vocabulary.

## Paper communication books

Print page 1 of the book matching the person's board, then the numbered folder
pages they want to use. Tapping a numbered tile in a PDF viewer follows the
same route. Both books use the bundled symbols, cell locations and default
quick answers. Personal photos and edited quick replies live on the device.

The generator reads the actual vocabulary sets. With the project dependencies,
Python 3 and ReportLab installed, regenerate both landscape Letter PDFs with

```sh
python3 scripts/print-boards.py dist-android/print
```
