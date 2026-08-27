# Daily Discovery

A daily **Knowledge Map** for a pre-literate child. It greets Ayushman by name
and walks him along a five-stop trail: a machine to feed, a fable to act out, a
kindness to choose, something to spot, and a pattern to finish. Every stop is
read aloud. Nothing on screen has to be read to be played.

Built with Expo (SDK 57) and React Native, in TypeScript, with Zod validating
every piece of content before a child sees it.

---

## Quick start

```bash
npm install
npm start          # then press i / a, or scan the QR code with Expo Go
```

That is the whole setup. **The app is fully playable with no network, no API
key and no server** - it ships with a library of 73 hand-authored activities
across 56 topics. The LLM Content Engine is an upgrade you switch on later.

```bash
npm run check      # typecheck + the whole test suite
npm test           # 155 unit tests, no device or emulator needed
npm run web        # the same app in a browser
```

## Play it in a browser

The quickest way to get it in front of a child on a tablet - no app store, no
sign-in.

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

Two things behave differently in a browser: audio and speech stay silent until
the page has been touched once (a browser rule, not ours), and progress lives in
that browser's storage.

---

## The Knowledge Map

Five nodes, walked in order, shown as a trail of stops across the top. Each stop
wears the emoji for the kind of thinking it asks for, so the day is legible at a
glance to someone who cannot read.

| Node | What it is | What the child does |
| --- | --- | --- |
| 🔧 `machine_lab` | How a machine works | Feeds the steam engine, and hears *why* coal moves it |
| 📖 `story_page` | A fable from Panchatantra, ancient history or Chinese philosophy | Taps to act out the story, then answers for the moral |
| 💗 `social_eq` | A feelings scenario | Chooses the kind thing, and hears why it was kind |
| 🔎 `identify_object` | General knowledge | Spots the dump truck, the whale, the aeroplane |
| 🔁 `sequence_logic` | A repeating pattern | Picks what comes next |

The first four are the PRD's categories. `sequence_logic` is an addition -
pattern recognition is core early-childhood work, the schema already supported
it, and the LLM is not asked to produce it; it appears only in the bundled maps.

A fable is the one node with two beats. The story is read, the child taps the
bamboo (or the pebble, or the mouse), and only then does the comprehension
question appear. The tiles are inert until they have taken part - a fable you
can skip is not a fable.

### Why it does not repeat itself

The library is stored as a **flat pool of activities tagged by topic**, not as
fixed five-node maps. A pre-baked map is the same map every time it comes round;
a pool assembles into thousands of different days.

Each session the assembler picks one activity per category plus a wildcard,
ranking candidates by:

1. **Never seen** beats seen. The app remembers the last 40 activities played.
2. **Coldest topic first** - whatever has come up least often wins.
3. **No topic twice** in the same map.
4. Seeded randomness among equals, so ties are not always broken the same way.

The result is deterministic for a given day (reopening the app gives the same
map back) and different for the next one. A test plays ten consecutive sessions
and fails if a single activity comes round twice; another fails if ten sessions
cover fewer than thirty topics.

Each day is then named after what is actually in it - "Bicycles and Animal
Fables", "Trains and Wise Old Stories", "Cars and Long, Long Ago" - and a name
used recently is skipped.

### Update content: the reasoning layer

Behind the gear icon, **Update content** asks the Content Engine for material on
topics the child has *not* met yet. It runs in two stages, on purpose:

1. **Reasoning.** The model is handed every topic already covered and asked to
   work out where the gaps are, spread across the four categories. Asked to
   "generate more content" in one breath, a model drifts back to trains and
   lions every time; asked first to find the gaps, it does not.
2. **Writing.** A second call writes one activity per newly chosen topic.

Everything that survives Zod validation is merged into the device's library and
**saved to the device**, so new activities are available offline from then on.
Bundled activities always win a collision, and an activity the app already knows
is counted as a duplicate rather than stored twice. The sheet reports exactly
what happened: added, already known, and how many failed validation.

It is on demand by design - a grown-up decides when to spend a generation.

### Working offline

This is a hard requirement, not a fallback:

- **Opening the app makes no network call at all.** A test fails if one happens.
- Today's map is assembled on the device from the library and pinned to the
  calendar day, so reopening continues the same day.
- Speech, sounds, animations and progress are all local.
- Downloaded activities are persisted, so the library only ever grows. Verified
  by cutting the network after an update: the count stays up and the game plays.

The only things that need a network are the background pre-fetch, a "Surprise
me!" with an empty queue, and "Update content" - and each of those falls back to
the on-device library when it cannot reach anything.

### Screenshots

| Home | Machine lab | A fable |
| --- | --- | --- |
| ![Home screen](docs/screenshots/home.png) | ![Feeding the digger](docs/screenshots/machine-lab.png) | ![Tap the stone](docs/screenshots/story-page.png) |

| After the tap | Being kind | Spot it |
| --- | --- | --- |
| ![The comprehension question](docs/screenshots/story-question.png) | ![A social scenario](docs/screenshots/social-eq.png) | ![General knowledge](docs/screenshots/identify-object.png) |

| Reward | Surprise me! | Update content |
| --- | --- | --- |
| ![Stars and the surprise button](docs/screenshots/reward.png) | ![The blocking loading overlay](docs/screenshots/surprise-loading.png) | ![The grown-ups sheet after an update](docs/screenshots/update-content.png) |

---

## How it is put together

```
App.tsx                        three screens and one modal, switched by `phase`
index.ts                       Expo entry point

src/
  config.ts                    EXPO_PUBLIC_* build-time settings
  theme/tokens.ts              colours, spacing, radii, springs - one source of truth
  content/
    schema.ts                  the Zod schemas and the tolerant parser
    fallbackData.json          the hardcoded offline activity library
    library.ts                 loads it, and merges in anything downloaded
    assemble.ts                builds a fresh, non-repeating map each session
    mapCache.ts                today's map and the pre-fetched queue
    contentEngine.ts           open -> pre-fetch -> surprise, all fallback-safe
    prompt.ts                  the PRD system prompt + the JSON Schema
  state/
    gameReducer.ts             all session arithmetic, as a pure reducer
    progress.ts                stars and the daily streak
    history.ts                 what has been played, so the next map moves on
    settings.ts                name and mute preferences
    useDailySession.ts         wires the reducer to speech, sound and timing
  services/
    audioController.ts         the one place TTS is triggered from
    sound.ts                   expo-audio + expo-haptics
    storage.ts                 AsyncStorage, treated as untrusted and optional
  components/                  BouncyPressable, EmojiTile, KnowledgeMapTrail,
                               NodeStage, SequenceStrip, Confetti, LoadingOverlay
  screens/                     Home, Map, Reward, GrownUpsModal

server/contentServer.ts        the Content Engine (holds the API key)
scripts/generateAssets.mjs     regenerates the sounds and both Lottie animations
scripts/bundleWebArtifact.mjs  folds the web export into one self-contained file
tests/                         155 unit tests over the pure logic
```

The split that matters: **`src/content/*`, `src/state/*` and `src/utils/*`
import nothing from React or React Native.** All of the app's rules therefore
run - and are tested - in plain Node, and the same validator protects the app,
the server and the test suite from drifting apart.

---

## Validation: nothing reaches a child unchecked

`src/content/schema.ts` holds Zod schemas for every node type, and
`parseTrajectory()` is the only way content enters the app - bundled,
generated, or read back from a device cache written by an older build.

It never throws, and it validates **node by node**, so one bad node costs one
node rather than the whole day. Whatever survives is topped back up to five from
the bundled maps.

The constraints the PRD asks for, enforced rather than hoped for:

- `distractors` is **exactly 2**. Not "at most" - exactly, so the tile grid is a
  fixed shape at every screen size. (The one exception is a fable's
  comprehension question, where the PRD's own example offers a single wrong
  answer; that takes 1 or 2.)
- `icon` is **exactly one emoji**. ZWJ sequences and skin-tone modifiers count
  as one; ASCII letters and digits are rejected outright, because a tile reading
  "cat" is useless to a child who cannot read.
- A distractor may not repeat the answer's word *or* its emoji - two right tiles
  is worse than a missing node.
- Prompts are bounded (a fable gets more room than a question), labels are
  bounded, and every string is stripped of control characters and tidied.
- Unknown fields are stripped, not fatal, so the model can send a uniform node
  shape without every node needing every field.

---

## The Content Engine (optional)

The app asks a small HTTP service for a fresh map; that service calls Claude.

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

> Changing an `EXPO_PUBLIC_*` value needs the bundler cache cleared, or the old
> value stays baked in: `npx expo start --clear`. `npm run build:web` already
> passes `--clear` for exactly this reason.

### Pre-fetching, so nobody waits

Opening the app **never touches the network**:

1. Today's map, if the cache already holds one for this calendar day.
2. Otherwise a map the background pre-fetch generated earlier.
3. Otherwise a bundled map.

Only *after* the child has something to play does the engine quietly generate
**tomorrow's** map and park it in a small queue. That is the whole trick: the
LLM is never on the critical path of opening the app.

### "Surprise me!"

On the reward screen. It checks the pre-generated queue first, so the usual case
is instant. Only an empty queue reaches the network, and only then does a
blocking Lottie overlay appear - the one moment the app cannot respond, made
honestly visible rather than leaving taps to fall into a dead UI. If the request
fails or times out, a bundled map plays instead; there is no dead end.

| Setting | Where | Default |
| --- | --- | --- |
| `EXPO_PUBLIC_CONTENT_API_URL` | app | empty - play offline |
| `EXPO_PUBLIC_CONTENT_TIMEOUT_MS` | app | `12000` |
| `EXPO_PUBLIC_CONTENT_UPDATE_URL` | app | derived from the content URL |
| `EXPO_PUBLIC_CONTENT_UPDATE_TIMEOUT_MS` | app | `90000` |
| `ANTHROPIC_API_KEY` | server | required |
| `CONTENT_MODEL` | server | `claude-opus-5` |
| `PORT` | server | `8787` |
| `CONTENT_CACHE_MS` | server | `0` (no caching) |

### Two deliberate differences from the PRD's API settings

The PRD specifies `temperature: 0.3` and
`response_format: { type: "json_object" }`. Both are OpenAI parameters:

- **`temperature` is rejected by current Claude models** (a 400 error), so the
  server does not send one. The value is still recorded in
  `src/content/prompt.ts` as `CONTENT_TEMPERATURE` for anyone swapping in a
  provider that accepts it.
- **`response_format: json_object` is replaced by a structured output**
  (`output_config.format` with the trajectory JSON Schema). This is strictly
  stronger: the model is held to the exact node shape rather than to "some JSON
  object".

The PRD's system prompt itself is used verbatim - `tests/prompt.test.ts` fails
if anyone edits the wording. As required, **no image-generation API is called
anywhere**; all artwork is emoji.

---

## Audio

`services/audioController.ts` is the only place `expo-speech` is called from,
and **every call cancels whatever is currently speaking before it starts**. That
interrupt rule is the whole reason the module exists: a child mashing the
speaker button would otherwise stack four sentences on top of each other.

It also reports whether anything will actually be spoken, which matters more
than it sounds. When a node has a `success_voice` - "Coal burns to make steam,
and steam pushes the wheels!" - the app waits for that sentence to finish before
moving on. With speech muted or unavailable there is nothing to wait for, so the
wait is skipped, and a ceiling timer means a stuck speech engine can never
strand a child on a celebration screen.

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
| Minimum touch target | `96x96` |
| Answer tile | scales with the screen, `96` to `240` |
| Answer emoji | ~55% of the tile, capped at `120px` |
| Max content width | `560` - a tablet gets a centred column, not stranded tiles |

Every tappable element is a `BouncyPressable`: it springs to `0.95` under a
finger and back on release.

**A note on the font.** The PRD asks for Nunito "or a system rounded
equivalent". Nunito ships with neither iOS nor Android, and naming a font that
is not installed is a runtime hazard, so this uses each platform's system face
at heavy weights. To switch to real Nunito: bundle the `.ttf`, load it with
`expo-font`, and set `fontFamily.rounded` in `tokens.ts` - every text style in
the app reads from that one token.

**On Reanimated and Lottie.** The PRD defers both to a later phase, but also
requires a Lottie loading overlay for "Surprise me!". Both libraries are in and
working, and both animations fall back to a pure-Reanimated version behind an
error boundary, so neither the celebration nor the loading overlay can fail into
a blank screen.

---

## Assets

`assets/audio/*.wav` and `assets/lottie/*.json` are generated, not downloaded,
by `npm run generate:assets`. That keeps the repository self-contained and the
licensing unambiguous, and it means the "cheerful chime" is re-tuned by editing
numbers rather than opening an audio editor.

App icons are still the Expo template placeholders.

---

## Testing

```bash
npm test
```

155 tests run in plain Node (via its built-in test runner and TypeScript type
stripping - no Jest, no transform config, no emulator). They cover:

- **`schema`** - every rejection rule, all four node types, emoji counting, the
  exactly-two-distractors constraint, unknown-field stripping.
- **`assemble`** - the diversity guarantees: no repeat across ten consecutive
  sessions, four categories every day, no topic twice in a map, same-seed
  determinism, and downloaded activities joining the rotation.
- **`library`** - every bundled activity validated, topic spread, no single
  topic dominating, merges that never overwrite bundled content.
- **`history`** - bounds, re-play handling, and defensive parsing.
- **`gameReducer`** - scoring, double-tap protection, the fable's two phases,
  advancing past the end, tile-order stability.
- **`contentEngine`** - that opening the app makes no network call, day pinning,
  pre-fetch, "Surprise me!", corrupt caches, storage that throws, and the whole
  update flow (accumulating batches, duplicates, rejects, failures leaving the
  library untouched).
- **`mapCache`** - queue bounds, de-duplication, unparseable entries.
- **`fallbackData`** - every bundled node re-validated, and checked for the four
  PRD categories, single-emoji icons, and over-long prompts.
- **`progress`**, **`settings`**, **`prompt`**, **`random`**.

### What has been verified by hand

The screenshots above are real. The web build was driven end to end in a
headless browser at both phone (390x844) and tablet (820x1180) sizes - every
node type, the fable's tap gate, wrong answers, the celebration, the reward
screen, and "Surprise me!" starting a fresh map - with **no console errors**.

The blocking overlay was verified against a content server that never responds:
the overlay appears, swallows every touch, and after the timeout the app falls
back to a library map rather than hanging.

Three sessions were played back to back in the browser: **fifteen questions,
fifteen distinct** - and three differently named maps. "Update content" was run
against a stub server: the sheet went from *73 activities across 56 topics* to
*77 across 60*, and after cutting the network and reloading, the count held and
the game still played.

`npx expo export` bundles cleanly for both Android and web, which is what proves
every import, the Reanimated worklets Babel plugin, and the generated assets
actually resolve.

### What is *not* covered

- **There are no automated render tests.** The browser walkthroughs were
  one-offs; nothing in `npm test` mounts a screen.
- **The live LLM call has not been exercised.** The server starts, routes, and
  typechecks against the real SDK, but `/content` has never been run against the
  API from this repository - that costs money and needs a key. Run
  `curl localhost:8787/content` once with a key before trusting it.
- **Nothing has run on a physical device.** Speech, haptics, the audio session
  and both Lottie animations are native paths; each swallows its own errors, so
  the worst case is a silent app rather than a broken one.

---

## Roadmap

1. Render tests for the map screen and its node types.
2. Bundle Nunito properly.
3. Real app icon and splash screen.
4. A weekly "grown-ups" summary of what was tried and missed.
5. More node types once the schema earns them (sorting, odd-one-out).
