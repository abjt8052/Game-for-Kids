# Daily Discovery

A daily puzzle game for a pre-literate child. It greets Ayushman by name, reads
five puzzles aloud, and celebrates every right answer with confetti. Nothing on
screen has to be read to be played.

Built with Expo (SDK 57) and React Native, in TypeScript.

---

## Quick start

```bash
npm install
npm start          # then press i / a, or scan the QR code with Expo Go
```

That is the whole setup. **The app is fully playable with no network, no API
key and no server** - it ships with six themed packs of hand-authored puzzles.
The LLM Content Engine is an upgrade you switch on later (see below).

```bash
npm run check      # typecheck + the whole test suite
npm test           # 87 unit tests, no device or emulator needed
npm run typecheck
npm run web        # the same app in a browser, handy for quick iteration
```

## Play it in a browser

The app runs on the web as well as on a phone, which is the quickest way to get
it in front of a child on a tablet - no app store, no sign-in.

**Hosted on GitHub Pages.** Turn it on once, in **Settings -> Pages -> Source:
"GitHub Actions"**. Every push to `main` then builds and publishes the game to

```
https://abjt8052.github.io/Game-for-Kids/
```

Add that URL to the tablet's home screen and it opens full-screen, like an app.

**As a single file.** `npm run build:web` produces `site/index.html`: one
self-contained page with the JavaScript and both sound effects inlined, and no
external requests at all. Drop it on any static host, email it, or open it
straight off a USB stick.

```bash
npm run build:web     # -> site/index.html (~1.5MB, no other files needed)
```

Two things behave differently in a browser:

- **The chime and the boop wait for a tap.** Browsers block audio and speech
  until the page has been touched once, so the home screen's spoken greeting may
  be silent on the very first load. Everything from the PLAY button onwards
  speaks normally.
- **Progress lives in that browser's storage.** Stars and the streak are per
  browser and per device; clearing site data resets them.

## Screenshots

| Home | A puzzle | A pattern |
| --- | --- | --- |
| ![Home screen](docs/screenshots/home.png) | ![An identification puzzle](docs/screenshots/puzzle.png) | ![A pattern puzzle](docs/screenshots/pattern.png) |

| Try again | Celebration | Reward |
| --- | --- | --- |
| ![A wrong tile, greyed out](docs/screenshots/try-again.png) | ![Confetti over the right answer](docs/screenshots/celebration.png) | ![The reward screen](docs/screenshots/reward.png) |

The grown-ups sheet, behind the gear icon:

![The grown-ups sheet](docs/screenshots/grown-ups.png)

---

## What a session looks like

1. **Home** - "Hi Ayushman!" is spoken aloud, over one enormous PLAY button.
2. **Five puzzles**, each of which is either
   - *identify_object* - "Which one of these is an insect?" 🦋 🚗 🌳
   - *sequence_logic* - a pattern strip ending in `?`, plus the tiles that
     might continue it.

   The question is read aloud the instant the puzzle appears. A 🔊 button
   repeats it. A right tap fires a chime, a haptic buzz and screen-wide
   confetti, then moves on by itself. A wrong tap plays a soft boop, shakes
   that one tile, greys it out, and says *"Let's try another one!"* - the
   puzzle stays open and nothing is lost.
3. **Reward** - one to three stars, the day's theme, and the two buttons a
   child might want: play again, or go home.

Counting puzzles ("Which one shows three eggs?") are expressed as
`identify_object` with a repeated emoji - `"icon": "🥚🥚🥚"` - so maths fits the
PRD payload schema without adding a puzzle type.

---

## How it is put together

```
App.tsx                     three screens, switched by one `phase` value
index.ts                    Expo entry point

src/
  config.ts                 EXPO_PUBLIC_* build-time settings
  theme/tokens.ts           colours, spacing, radii, springs - one source of truth
  content/
    schema.ts               the payload contract + the validator (zero imports)
    fallbackPacks.ts        six themed packs of offline puzzles
    contentEngine.ts        live fetch -> cache -> offline, always returns 5 puzzles
    prompt.ts               the PRD system prompt + the JSON Schema for the model
  state/
    gameReducer.ts          all session arithmetic, as a pure reducer
    progress.ts             stars and the daily streak
    settings.ts             name and mute preferences
    useDailySession.ts      wires the reducer to speech, sound and timing
  services/
    speech.ts               expo-speech, tuned for a five-year-old
    sound.ts                expo-audio + expo-haptics
    storage.ts              AsyncStorage, treated as untrusted and optional
  components/               BouncyPressable, EmojiTile, SequenceStrip,
                            ProgressDots, Confetti
  screens/                  Home, Puzzle, Reward, GrownUpsModal

server/contentServer.ts     the Content Engine (holds the API key)
scripts/generateAssets.mjs  regenerates the sounds and the confetti animation
scripts/bundleWebArtifact.mjs  folds the web export into one self-contained file
.github/workflows/          builds and publishes the web version to Pages
tests/                      87 unit tests over the pure logic
```

The split that matters: **`src/content/schema.ts`, `src/state/*` and
`src/utils/*` import nothing from React or React Native.** All of the app's
rules therefore run - and are tested - in plain Node, and the same validator
protects the app, the server and the test suite from drifting apart.

### Everything is validated before a child sees it

`parsePack()` is the only way content enters the app. It never throws. It drops
any puzzle that would confuse or stall a five-year-old:

- an icon that is text (`"cat"`, `"3"`) rather than emoji;
- a distractor that repeats the answer's word or emoji, leaving two right tiles;
- a prompt that is missing, too short, or a paragraph long;
- a pattern with fewer than two items;
- more than four tiles, or fewer than two.

Whatever survives is topped back up to five puzzles from the built-in packs, so
a half-broken payload still produces a complete session.

---

## The Content Engine (optional)

The app asks a small HTTP service for a fresh pack; that service calls Claude.

**The app never holds an API key.** `EXPO_PUBLIC_*` variables are inlined into
the JavaScript bundle, and a mobile bundle is readable by anyone who downloads
it - so the key lives on the server, and the device only ever learns a URL.

```bash
# terminal 1 - the engine
ANTHROPIC_API_KEY=sk-ant-... npm run server

# terminal 2 - the app
cp .env.example .env
# set EXPO_PUBLIC_CONTENT_API_URL to your machine's LAN address, e.g.
#   http://192.168.1.20:8787/content
npm start
```

The gear icon on the home screen shows a grown-up whether the engine is
connected and where the last session's puzzles came from.

| Setting | Where | Default |
| --- | --- | --- |
| `EXPO_PUBLIC_CONTENT_API_URL` | app | empty - play offline |
| `EXPO_PUBLIC_CONTENT_TIMEOUT_MS` | app | `8000` |
| `ANTHROPIC_API_KEY` | server | required |
| `CONTENT_MODEL` | server | `claude-opus-5` |
| `PORT` | server | `8787` |
| `CONTENT_CACHE_MS` | server | `0` (no caching) |

Failure is not an error state. If the engine is slow, down, unreachable or
returns nonsense, the app replays the last good pack from storage, and failing
that plays its built-in packs. The child never sees a spinner that does not
end, and never sees an error message.

### Two deliberate differences from the PRD's API settings

The PRD specifies `temperature: 0.2` and
`response_format: { type: "json_object" }`. Both are OpenAI parameters:

- **`temperature` is rejected by current Claude models** (a 400 error), so the
  server does not send one. The value is still recorded in
  `src/content/prompt.ts` as `CONTENT_TEMPERATURE` for anyone swapping in a
  provider that accepts it.
- **`response_format: json_object` is replaced by a structured output**
  (`output_config.format` with the puzzle JSON Schema). This is strictly
  stronger: the model is held to the exact puzzle shape rather than to "some
  JSON object".

The PRD's system prompt itself is used verbatim - `tests/prompt.test.ts` fails
if anyone edits the wording.

As required, **no image-generation API is called anywhere.** All artwork is
emoji rendered at large font sizes.

---

## Design system

From the PRD, centralised in `src/theme/tokens.ts`:

| Token | Value |
| --- | --- |
| Primary | `#3B82F6` |
| Success | `#22C55E` |
| Warning | `#F97316` (never red - red reads as failure) |
| Background | `#F8FAFC` |
| Text | `#1E293B` |
| Corner radius | `24`+ |
| Minimum touch target | `80x80` |
| Answer tile | scales with the screen, `80` to `240` |
| Answer emoji | ~55% of the tile, capped at `120px` |
| Max content width | `560` - a tablet gets a centred column, not stranded tiles |

Every tappable element is a `BouncyPressable`: it springs to `0.95` under a
finger and back on release, via `react-native-reanimated`.

**A note on the font.** The PRD asks for Nunito "or a system rounded
equivalent". Nunito ships with neither iOS nor Android, and naming a font that
is not installed is a runtime hazard, so Version-0 uses each platform's system
face at heavy weights. To switch to real Nunito: bundle the `.ttf`, load it with
`expo-font`, and set `fontFamily.rounded` in `tokens.ts` - every text style in
the app reads from that one token.

---

## Assets

`assets/audio/chime.wav`, `assets/audio/boop.wav` and
`assets/lottie/confetti.json` are generated, not downloaded, by
`npm run generate:assets`. That keeps the repository self-contained and the
licensing unambiguous, and it means the "cheerful chime" is re-tuned by editing
numbers rather than opening an audio editor.

The confetti renders through `lottie-react-native`, wrapped in an error
boundary that falls back to a pure Reanimated particle burst. The celebration
is the single most important piece of feedback in the app; it is not allowed to
fail quietly.

App icons are still the Expo template placeholders.

---

## Testing

```bash
npm test
```

87 tests run in plain Node (via its built-in test runner and TypeScript type
stripping - no Jest, no transform config, no emulator). They cover:

- **`schema`** - every rejection rule, emoji counting, ZWJ sequences.
- **`gameReducer`** - scoring, double-tap protection, tapping during the
  celebration, advancing past the end, tile-order stability.
- **`contentEngine`** - live/cached/offline fallbacks, timeouts, malformed
  payloads, short packs.
- **`fallbackPacks`** - every bundled puzzle is re-validated, and checked for
  duplicate tiles and over-long prompts.
- **`progress`**, **`settings`**, **`prompt`**.

### What has been verified by hand

The screenshots above are real: the web build was driven end to end in a
headless browser - home, all five puzzles, wrong answers, the celebration, and
the reward screen - with **no console errors**. That exercise is what caught the
layout bugs the tests could not (tiles falling into one column, the pattern's
`?` card scrolling off screen, a truncated name in the reward title).

`npx expo export --platform android` also bundles cleanly, which is what proves
every import, the Reanimated worklets Babel plugin, and the generated audio
assets actually resolve.

### What is *not* covered

Being explicit, since the PRD asks for stability above all:

- **There are no automated render tests.** The browser walkthrough above was a
  one-off; nothing in `npm test` mounts a screen. The next test to add is a
  `jest-expo` render test of `PuzzleScreen`.
- **The live LLM call has not been exercised.** The server starts, routes, and
  typechecks against the real SDK, but `/content` has never been run against the
  API from this repository - that costs money and needs a key. Run
  `curl localhost:8787/content` once with a key before trusting it.
- **Nothing has run on a physical device.** Speech, haptics, the audio session
  and the Lottie confetti are all native paths; each swallows its own errors, so
  the worst case is a silent app rather than a broken one, but they need a real
  phone to confirm.

---

## Roadmap

1. Render tests for the three screens.
2. Bundle Nunito properly.
3. Real app icon and splash screen.
4. More puzzle types once the schema earns them (odd-one-out, sorting).
5. A weekly "grown-ups" summary of what was tried and missed.
