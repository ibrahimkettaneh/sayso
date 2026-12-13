# Sayso

**A free backup board for someone who communicates with picture tiles.**

Sayso opens in the web browser of an iPhone, an iPad or any other phone,
tablet or computer, with nothing to install:
**[open Sayso](https://ibrahimkettaneh.github.io/sayso-web/)**.
There is also an Android app.

[![Watch the video](docs/img/video-poster.png)](videos/sayso-backup-for-aac-families.mp4)

*71 seconds, with captions. Everything on the phone screen in the video is the real app.*

**New in version 0.9:** [a 67-second video](videos/sayso-new-in-0.9.mp4) of the
home page arranged like theirs, the browser version, camera choices, stickers
and tile pictures. It has captions and says on screen where a clip was not
recorded on a real phone.

## If your family already uses Proloquo2Go, keep it

Sayso is not here to replace a system someone has spent years learning. Their
words live where their hands expect them, and that is worth protecting.

Sayso is for the times that system is out of reach:

- the battery is flat, or the tablet is away for repair
- it was left at school, in the car or in a backpack
- you are at the pool, on the beach or in a hospital waiting room
- a grandparent, sibling or support worker has only their own phone with them

At those times a spare phone with Sayso on it means they can still say
what they mean, in their own words, instead of everyone guessing.

## What it does

<table>
<tr>
<td width="25%"><img src="docs/img/board-offline.png" alt="The Sayso board with a message being built, recorded in airplane mode"></td>
<td width="25%"><img src="docs/img/hears-question.png" alt="Tea and coffee offered as two tiles above the board"></td>
<td width="25%"><img src="docs/img/next-word.png" alt="After I want, the board offers apple as the next word"></td>
<td width="25%"><img src="docs/img/word-endings.png" alt="The word go changed to went with one tap"></td>
</tr>
<tr>
<td><b>A fixed board that speaks.</b> Recorded in airplane mode.</td>
<td><b>Optional: choices from a spoken question.</b></td>
<td><b>Optional: their usual next word.</b></td>
<td><b>Endings in one tap.</b> <i>go</i> becomes <i>went</i>.</td>
</tr>
<tr>
<td><img src="docs/img/my-board.png" alt="A home page of 77 tiles arranged in 7 rows and 11 columns"></td>
<td><img src="docs/img/camera-choices.png" alt="After a photo of a cup of coffee, the board offers cup, coffee and the Food folder"></td>
<td><img src="docs/img/sticker.png" alt="A QR code that opens the Food page"></td>
<td></td>
</tr>
<tr>
<td><b>My board.</b> A home page read from a screenshot of another app, rebuilt with Sayso's own tiles.</td>
<td><b>Optional: camera choices.</b> A photo of a coffee cup.</td>
<td><b>Stickers.</b> This one opens Food.</td>
<td></td>
</tr>
</table>

**A fixed board of picture tiles.** Every tile keeps its row and column, and
nothing reshuffles itself. Tap tiles to build a message, then tap the message
to say it out loud. The layout is Sayso's own, not Proloquo2Go's.

**A home page in the places they already know** (new). For someone who finds
words by where they are, a different layout is the biggest cost of a second
app. In Settings, **My board** lets you arrange one home page yourself, with
any grid up to 12 by 12. You can also start from a screenshot of their usual
home page: Sayso reads the words and puts its own tile for each word in the
same row and column, for you to check and correct. The Android app reads the
screenshot on the phone. In a browser, reading it needs
[your own Sayso server](#three-promises). It copies
the positions and wording only, never another app's pictures, and only this one
page; the folders behind it keep Sayso's own layout.

**It works with the internet off.** The board, the symbols and the speech all
run on the phone. There is no account and nothing to sign in to. In a browser,
open it once with the internet on; the pictures then download in the
background, and after that it opens without a connection. The Android clip in
the video was recorded in airplane mode. Speech uses a voice already installed
on the phone, so check once that it speaks with Wi-Fi off before you rely on
it.

**Five answers that are always one tap away.** Yes, No, Maybe, I don't know and
Wait sit in the same place on every screen. They speak at once and leave the
message being built untouched. You can change their wording.

**Choices from a spoken question** (optional, and off until you switch it on). With Listening on, when someone asks "Do you want tea or coffee?", the
two choices appear as tiles above the board. They tap one. It offers the
asker's own words, or tiles, folders and saved phrases the person already has.
Read [the third promise](#three-promises) before you turn it on.

**Their usual next word** (optional, off until you switch it on). After *I* it
may offer *want*; after *want*, the thing they usually ask for. It remembers
which of their words go together from sentences they have actually spoken. It
keeps those counts on that phone only, and offers only their own tiles.

**Tiles for what is in front of them** (optional). A camera button takes a
photo and points to tiles and folders they already have for what it shows. In
the Android app it runs on the phone, with the internet off. In a browser it
needs [your own Sayso server](#three-promises). Either way the photo is not
kept. It recognises broad things, such as food, a cup or a dog, so it often
leads to the right folder and not the exact word.

**Stickers that open the right page.** Print a QR code from Settings, put it on
the fridge, and pointing a phone's camera at it opens Food. The Android app can
also write a cheap NFC sticker that opens the page at a touch. A sticker only
opens a page. It never says anything.

**Small things that add up.** Change *go* to *went* in one tap. Fix one word in
the middle of a message without starting over. Show the message full screen in
a noisy room, and turn it round for someone sitting opposite. Send a message
they built as a text, through the phone's own share sheet. Add your own
people, places and foods with photos from the phone. Save personal words,
photos, phrases and quick answers to a backup file.

**Made for hands and days that are not always steady** (new, in the browser
version). The screen stays on while a message is being built. A half-built
message comes back if the phone reloads the page. Two touch settings ignore a
tile that was only brushed, or a second tap that came by accident. The voice
can be made deeper or lighter. And there are ready phrases for when building a
sentence is too much, such as "It is too loud" and "Something hurts", next to
ones for plain conversation, such as "Guess what?".

**And a paper copy.** [The same board as a printable PDF](print/communikate20-communication-book.pdf),
for when there is no phone at all.

Every feature is described in the [full guide](docs/GUIDE.md).

## Three promises

1. **It never writes their sentences.** Nothing in the app composes anything.
   What it offers is always something they already have (a tile, a folder, a
   saved phrase) or a word the other person just said. Nothing enters the
   message unless they tap it.
2. **It never speaks for them.** Sayso says only what they tapped, when they
   tap it.
3. **By default, nothing leaves the phone.** No account, no ads, no analytics.
   We run no server. The microphone is used only by Listening, and only while
   the ear button on the board is red. The camera is used only when someone
   taps the camera button, which is not there unless you switch it on.

   Listening is the one thing to think about. Sayso itself never receives the
   sound. The phone turns the speech into text: on an iPhone that is Apple's
   dictation, on Android usually Google's, and either may send the sound to
   that company over the internet. If you do not want that, leave Listening
   off. Everything else works without it.

A few extras use the internet, and all of them stay off unless you set up your
own Sayso server and switch it on: a more natural cloud voice; "smarter
ranking", which sends the heard sentence and the names of their tiles so a
language model can pick among those tiles; "make a picture", which sends one
word you typed so an image model can draw a tile picture for it; and, in a
browser only, camera choices and reading a screenshot for My board, which send
that one picture to be described. None of them can add words to a message. Most
families will never see any of them.

## What Sayso is not

You should hear this from us first.

- **Not a replacement for Proloquo2Go.** It has a smaller vocabulary, no
  grammar system beyond word endings, and only the voices your phone provides.
- **Not laid out like Proloquo2Go.** Out of the box, word positions do not
  match Crescendo. My board can put one home page of words in the places they
  know, but every page behind it is still Sayso's own. This is the main reason
  we suggest Sayso as a backup for short, urgent messages and not as a second
  full system.
- **Not able to import a Proloquo2Go vocabulary.** Personal words have to be
  added again by hand, under My words.
- **Not a medical device.** It has not been clinically evaluated or reviewed by
  a speech-language therapist. Please involve theirs.
- **Not in the App Store.** On an iPhone or iPad it is a web page that you add
  to the Home Screen. It cannot write NFC stickers there. See
  [where it runs](#where-it-runs-today).
- **Not finished.** The browser version was rebuilt in 0.10 to be the main
  version, and the touch settings, send as text and keeping the screen on are
  new in 0.11. We have tested it in the Safari engine at iPhone size on a
  computer, and not yet on a real iPhone, so the voice and the microphone
  there are still to be confirmed. Listening works in English only, and has
  been tested with typed sentences and on an emulator, not yet in a noisy
  kitchen with a real conversation. NFC stickers have been written in code but
  not yet tried with a real sticker. If you try any of it, tell us what
  happens.

## Try it on an iPhone, or in any browser

1. In Safari, open <https://ibrahimkettaneh.github.io/sayso-web/>. Nothing is
   installed and there is no sign-up.
2. Tap **hello**, then **Food**, and choose something. Tap **Speak**. If you
   hear nothing, check the volume and the silent switch.
3. Tap the Share button, then **Add to Home Screen**. Sayso then opens full
   screen like an app. This step also protects their words: Safari can clear
   what a website has saved when the site has not been opened for a while, and
   it does not do that to a site on the Home Screen.

Their own words, photos and My board are kept in that browser on that phone.
**Settings → Vocabulary backup** saves them to a file. Keep one.

## Or on a spare Android phone

You need an Android phone or tablet running Android 7 or later (64-bit, which
covers most phones sold since about 2017).

1. On that phone, open [`apk/sayso-0.9.0-arm64.apk`](apk/sayso-0.9.0-arm64.apk)
   and use the download button.
2. Open the downloaded file. Android will warn you, because Sayso is not in the
   Play Store and nobody independent has reviewed this file. If you are not
   comfortable with that, stop here.
3. Open Sayso. It starts on the board, with no sign-up. Tap **I**, **want**,
   **Food**, **Fruit**, then **apple**.
4. Turn on airplane mode and tap **Speak**.

Then show it to them, and let them decide whether it is any use.

To undo all of this, uninstall it like any other app. There is no account to
close.

About the install file: it was built from the code in this repository. The
only things Sayso will ever ask you for are the microphone, if you switch
Listening on, and the camera, if you switch camera choices on and tap the
camera button. It does not ask for contacts, location or storage.
SHA-256 of the file: `3026cb240afc1b5a02f9b8608d42f44ca5f32ba3b27acd71103dc47da2490dd8`

## Next to Proloquo2Go

| | Proloquo2Go | Sayso |
|---|---|---|
| Price | $249.99 | Free |
| Runs on | iPhone and iPad, with a Watch companion; Mac app sold separately | Any web browser, including iPhone and iPad; Android app |
| Vocabulary | Crescendo, deep and well proven | Two open vocabularies, the larger about 2,200 words |
| Grammar | Tenses and possessives from a hold on any word | Word endings only |
| Voices | Many, including real children's voices | The voices on your phone |
| Track record | Years of daily use and clinical experience | New |
| Offers the choices from a spoken question | Not that we know of | Yes (optional) |
| Suggests the next word as a symbol | Word prediction on the keyboard | Yes, from their own tiles (optional) |
| Can you read and change the code | No | Yes, the code is public domain |

Proloquo2Go is the better communication system. Sayso is the one that can sit
on a spare phone for nothing.

## Questions families ask

**Will a second layout get in their way?**
It might. The two boards are arranged differently, and that matters for
someone who finds words by position. My board lets you put one home page of
words where they already expect them. Beyond that, start small: the five quick
answers and a handful of personal tiles for urgent things. Let them decide whether it is
useful, and ask their speech-language therapist.

**Will it sound like their Proloquo2Go voice?**
No. Sayso uses the voices already on the phone, so it will sound different.
On an iPhone those are Apple's voices; more can be added in the iPhone's
Settings, under Accessibility, Spoken Content, Voices. You can choose among the
phone's voices and change the pace in Sayso's Settings.

**What is the catch?**
There is no money or data catch. Nothing is sold, shown or collected. The real
limits are listed under [What Sayso is not](#what-sayso-is-not).

**What if you stop working on it?**
The copy on your phone keeps working, because it does not depend on any
server. The code is in the public domain, so anyone can keep it going, and
nobody, including us, can start charging for it.

**Is the microphone always listening?**
No. Listening is off until you switch it on in Settings. Even then the
microphone is live only while the ear button on the board is red, and it stops
when you leave the app.

**Does it use AI to talk for them?**
No. Nothing in the app generates sentences. Its suggestions come from matching
what was said against things they already have, and from counting which of
their own words they have used together.

**Can I change the tiles?**
You can add personal tiles with your own photos and wording, change the five
quick answers, and save phrases. The main boards are fixed on purpose so that
positions stay stable.

## For speech-language therapists

Sayso ships two openly licensed vocabularies converted from
[Open Board Format](https://www.openboardformat.org): CommuniKate 20 (96 linked
boards on a 4 by 5 grid) and Vocal Flair 40 (95 boards on a 5 by 8 grid, about
2,200 words). Tiles keep their row and column. By default nothing is uploaded.
If "their usual next word" is switched on, the app keeps counts of word pairs
on the phone, and nowhere else. Neither
vocabulary has been clinically fitted to any individual.

## Where it runs today

| Device | Status |
|---|---|
| iPhone, iPad and any other web browser | The main version, at <https://ibrahimkettaneh.github.io/sayso-web/>. The board, speech, your own words and photos, My board, phrases, stickers as QR codes, backups and Listening are in the page itself. Camera choices, reading a screenshot, the cloud voice and "make a picture" need your own Sayso server. Not yet tried on a real iPhone. |
| Android phone or tablet | Ready as an app. Install the file in [`apk/`](apk/). Camera choices and reading a screenshot run on the phone, and it can write NFC stickers. |
| App Store | Not there. An installable iPhone app needs a Mac and an Apple developer account. |

## Who made it, and the licence

Sayso is made by Ibrahim Kettaneh. It is not a company product.

The Sayso code is dedicated to the public domain under [CC0 1.0](LICENSE): copy
it, change it and share it, with no credit needed. The bundled vocabularies and
symbols keep their own licences, credited in
[assets/symbols/CREDITS.md](assets/symbols/CREDITS.md); several of them allow
non-commercial use only. Details are in [LICENSE](LICENSE).

## More

- [Every feature, step by step](docs/GUIDE.md)
- [Building and changing Sayso](docs/DEVELOPMENT.md)
- [The optional Sayso server](server/README.md)
