# Borrowed Scale — GamePix conversion notes

GamePix build: `dist/html5/Borrowed Scale/` (7.2 MB) + upload pack
`dist/gpx-upload/` (zip 3,505,311 bytes, cover 1360x850, icon 256x256,
description/instructions/tags). GamePix SDK v3, manual lifecycle.
Borrowed Scale has NO GameDistribution portal entry yet (game_id was
PLACEHOLDER; the GD pack in `dist/gd-upload/` is ready but unlisted),
so the GD lane for this game is just the local pack — untouched here.

## What the conversion changed (GamePix SDK v3, no native extension)

- `main/gpx.lua` + `tools/inject_gamepix.py`: copied verbatim from
  One Pan (diff-verified identical to Second Seat's copies). Pure-Lua
  bridge over `html5.run` (`pcall(require, "html5")`, so the game runs
  fully without the SDK). `loaded()` (once: `lifecycle.loading(100)` +
  `loaded()`, sets `window.__gpx_loaded_called=1`), `game_start()`
  (once, sets `window.__gpx_started=1`), `show_interstitial()`
  (fire-and-forget `GamePix.ads.interstitial()`),
  `happy_moment(kind)` / `sad_moment(kind)`, `poll_paused()` (true when
  `__gpx_paused` or `__gpx_hidden` is 1), `sdk_present()`. All calls
  guarded.
- `main/game.script`: GD listener block (`gd_ads.init` with the
  SDK_GAME_PAUSE / SDK_GAME_START callbacks) removed; NEW `update()`
  added (Borrowed Scale had none) polling `gpx.poll_paused()` once per
  frame and applying ad-pause transitions (mute + `ad_pause` /
  `ad_resume` GUI messages); `gpx.show_interstitial()` for the pre-roll
  on first Play tap and on Next Level; `gpx.loaded()` in `show_title`
  (once-only guard inside); `gpx.game_start()` in `start_level`;
  `happy_moment("level_complete")` on `ui_level_won`;
  `sad_moment("game_over")` (endless) / `"level_failed"` (normal) on
  `ui_level_lost`. No message rename was needed: the GUI already
  handles `ad_pause` / `ad_resume`.
- `main/gd_ads.lua`: deleted (One Pan pattern; nothing references it
  after the game.script edit).
- `game.project`: `[library] include_dirs = gamedistribution` and
  `[gamedistribution] game_id = PLACEHOLDER` removed.
- `gamedistribution/` folder moved OUT of the project to sibling backup
  `~/workspace/defold/projects/borrowed-scale-gd-extension/` (Defold
  discovers extensions by scanning for `ext.manifest`; removing the
  game.project lines alone does NOT stop bob from using it). The backup
  holds the extension contents at its top level (`api/`,
  `ext.manifest`, `include/`, `lib/`, `manifests/`, `src/`), matching
  one-pan's layout. The folder is tracked in git, so history preserves
  it too.
- `tools/inject_gamepix.py`: post-processes the built `index.html` —
  inserts `window.GamePixConfig = { lifecycle: 'manual' }` + the SDK
  script (`https://integration.gamepix.com/sdk/v3/gamepix.sdk.js`) +
  glue JS as the first scripts in `<head>`; glue registers
  pause/resume handlers setting `window.__gpx_paused`, tracks
  visibility in `window.__gpx_hidden`, calls `lifecycle.loading(0)`;
  adds `body{touch-action:none}`; verifies SDK present and NO
  GameDistribution residue; idempotent. Run after every rebuild.
- Ads: pre-roll interstitial on first Play tap, interstitial on
  Next Level (level complete). Pause during ads is automatic (SDK calls
  our pause handler before the ad, resume after); the game also mutes
  audio while paused. No rewarded ads (no reward flow in the game).

## Audits: banner fix already in place, no missing-self calls

- The mission banner (2.5s timer) was ALREADY fixed before this
  conversion: the banner node is tracked as `self.banner_node` and
  deleted directly on timer expiry, paused or not (the old
  `clear_overlay` path was gated on not-paused, so a pre-roll ad in the
  first 2.5s would have left it covering the play area for the whole
  level — the same latent bug found in the other seven games' GamePix
  runs). The fix is in the original commit `bbe2398`, before the GD
  pack was built, so the GD pack carries the fixed code too. Verify
  confirms it: shot 02 (taken just after the pre-roll ad) still shows
  the banner legitimately (only ~0.3s of game time has passed at
  headless speed), but shot 10 (endless, long after level start) shows
  NO banner — it expired and was deleted.
- Colon-defined functions: NONE in the project (`grep 'function
  [A-Za-z_]*:' main/` empty) — all `weigh.*` calls are dot-style
  module calls, so the missing-self bug that broke Pigeon Post's
  DELIVER on GD cannot occur here. No conversion defects were found.

## Build (canonical, proven Nov 24, 2026)

From the project dir, with the egress truststore in JAVA_TOOL_OPTIONS:

```
export JAVA_TOOL_OPTIONS="-Djava.net.preferIPv4Stack=true -Djavax.net.ssl.trustStore=$HOME/workspace/tools/egress-truststore.jks -Djavax.net.ssl.trustStorePassword=changeit"
export _JAVA_OPTIONS="-Djava.io.tmpdir=$HOME/workspace/tmp-bob"
~/workspace/defold/run-bob.sh --platform wasm-web --variant release --archive --bundle-output dist/html5 resolve build bundle
python3 tools/inject_gamepix.py "dist/html5/Borrowed Scale"
```

No `--build-server` needed (no native extensions in the GamePix build).
The `resolve build bundle` verbs are REQUIRED (without them bob exits 0
and writes no bundle). `build/` and `dist/html5/` were cleaned before
this build (extension removed — bob's incremental build reuses the
cached GD template otherwise). Always confirm the bundle timestamp
before injecting.

## Verify — Chrome 157 LNA lesson (Nov 24, 2026)

Headless Chrome 157 blocks navigation to ANY loopback http origin with
`ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS`. The working route is
**file://**: serve nothing, load
`file:///.../dist/html5/Borrowed Scale/index.html` directly. The Defold
template does NOT auto-boot from file://, so the harness calls
`EngineLoader.load("canvas", "BorrowedScale")` manually after load. The
GamePix SDK script loads fine from file:// (https CDN via the 3129
forwarding proxy — start `~/workspace/tools/egress-proxy-forward.py`
first) and localStorage works there, so the SDK checks still run for
real. Harness: `verify/verify_gpx.js` (adapted from the GD `verify.js`
plus the GamePix checks from Second Seat's harness), with a full
12-level autoplay sweep in `verify/sweep_gpx.js` (adapted from the GD
`sweep_levels.js`). Harness lessons kept: 150-250ms key taps (long
holds risk OS key-repeat double-toggling P/A), state-driven waits
(tapKeyExpect, 30s, up to 3 attempts, never a blind second tap), held
mouse clicks (~800ms).

Verify run 1 (Nov 30, 2026): **44/46 PASS** — all GamePix SDK checks
pass (SDK loads, loaded()/gameStart() from Lua, pre-roll + level-
complete interstitials pause then resume with sawPause=true, no GD
residue, no errors); gameplay: weigh/load/unload, wrong submit
rejected, autoplay wins L1 (score 1125), L5 (1235), L12 two-hold
(1625), sealed-bag double-weigh, endless scores + ends after 3 wrong
loads, mute toggle. The 2 FAILs were BOTH proven harness timing flakes
by targeted probe `verify/gpx/probe_overshoot.js` (PASS on both):
(1) the first title-state read raced the first report tick (game time
runs ~5-10x slower than real time headless, so a bare state() read
right after the 9s boot sleep can still be empty — the title screen
itself rendered, shot 01 proves it); fixed by waiting state-driven for
screen==='title' (30s) before the first check. (2) the wrong-submit
setup loop used 150ms key holds and several presses fell between
engine frame polls (hold stuck at 13, bags 4/5 never loaded); the probe
with 250ms holds overshoots cleanly (hold 20 > target 18 after 3
bags: 2+9+9). The harness now uses 250ms holds in that loop.

Verify run 2 (Nov 30, 2026): **46/46 PASS** — beats the GD build's
43/43 (the 3 extra checks are the GamePix SDK checks). See
`verify/gpx/results.json`.

Sweep run 1 (Nov 30, 2026): **0/12** — every level tile click lost.
Two harness causes, both proven by probe `verify/gpx/probe_levels.js`
(tile click WORKS with a settle): (a) the tile click fired immediately
after the levels report, landing in the same dead phase of the engine
frame cycle every time — a 3s settle after the levels screen opens
breaks the phase lock; the sweep now also retries the tile click via
clickExpect. (b) The save is FRESH per browser launch (Playwright
launches use a temp profile — probe screenshot shows 0 stars and locks
on nights 2-12, so the U unlock press had missed and tapKeyExpect
could not detect it: its predicate, screen==='title', is already
true). The sweep re-run below landed its U press, so all 12 tiles
were unlocked; the harness keeps the settle + retries, and the U
press is the known fragile step if a future sweep ever shows locks
again — re-press U (idempotent) and re-run.

Sweep run 2 (Nov 30, 2026): **12/12 levels won by autoplay** — L1
1135 (34s), L2 1180 (38s), L3 1180 (53s), L4 1235 (57s), L5 1235
(44s), L6 1280 (61s), L7 1180 (79s), L8 1235 (53s), L9 1580 (29s),
L10 1525 (41s), L11 1715 (79s), L12 1615 (94s); 0 wrong loads in
every win. Scores match the GD sweep exactly (deterministic deals).
See `verify/gpx/sweep_results.json`. Game time runs ~5-10x slower
than real time headless, so the battery took ~11 minutes and the
sweep ~14 minutes.

## Assets (all from real GamePix-build gameplay, verify/gpx/)

- Cover 1360x850 (`dist/gpx-upload/cover_1360x850.jpg`, 116,493
  bytes): endless shot 10 (confetti, TARGET HIT! +930, revealed bags
  with weights, hold chips, scale reading 11 kg, no banner), title at
  the TOP over the night sky (GD-thumbnail treatment). Two framing
  fixes during the build: the first crop (y0=20) let HUD fragments
  (Score/clock/II/MENU) peek over the title and the title clipped the
  TARGET label — the crop now starts below the HUD strip (y0=100) and
  the title is at scale 0.7 so it clears the "32 kg" target text.
  Note: in shot 10 bags 1/4/5 are loaded (listed as hold chips) so
  the row shows three bags and one "3 kg" label floats over empty
  runway — a live-game quirk, barely noticeable at cover size.
- Icon 256x256 (`dist/gpx-upload/icon_256x256.jpg`, 15,169 bytes):
  square crop on the scale (dial + tipped beam + base + "11 kg"
  readout), stacked BORROWED / SCALE title at the TOP (the first icon
  put the title over the hint text at the bottom, unreadable).
- Built with `~/workspace/defold/projects/tools/make_gpx_assets.py
  borrowed-scale` (scoped run — the tool takes a project argument so
  one game's asset build never re-writes another game's loose files).

## Listing (GamePix dashboard)

- Description: `dist/gpx-upload/description.txt` (371 chars, fits the
  100-500 char field, no em-dashes) — reused verbatim from the GD
  listing copy. Instructions: `dist/gpx-upload/instructions.txt`
  (328 chars, fits the ≤500 char How to Play field) — also reused
  verbatim from GD. Tags: `dist/gpx-upload/tags.txt` — puzzle
  (main), brain, casual, arcade. All 3 extras are from the verified
  GamePix tag list; the GD tags logic/thinking/relaxing/matching do
  NOT exist on GamePix and were dropped.
- Category: Puzzle. Main tag: puzzle. Orientation: Landscape
  (game is 1136x640). Engine: HTML5-JS. SDK integration: checked.
  Desktop + Mobile friendly: both checked.
- "Allow Distribution": ON (owner maximises distribution; non-exclusive).
- REVIEW LOCK: once submitted for review the build is LOCKED (no
  withdraw/cancel; Build tab hides Browse) — the Review tab DOES have a
  "Cancel review" button, so it is not literally irreversible, but
  submit only the verified final build.
- Title flag: "Borrowed Scale" is 14 chars — check the title is not
  taken globally on GamePix ("Tile Garden" was taken by another
  developer).
- Owed preview tests: NONE specific to this game — every click-through
  (PLAY, level tiles, LOAD, MENU, mute) was verified headless, and
  both interstitials were observed pausing then resuming
  (sawPause=true). The dashboard preview still gets its normal
  play-test (title loads, L1 plays, SDK log clean), but there is no
  headless gap to close, unlike Pocket Escape.

## Re-enable GameDistribution (GD lane, do NOT do this for GamePix)

1. Copy the contents of
   `~/workspace/defold/projects/borrowed-scale-gd-extension/` back into
   the project as `gamedistribution/` (api/, ext.manifest, include/,
   lib/, manifests/, src/).
2. Restore `game.project` from git: `[library] include_dirs =
   gamedistribution` + `[gamedistribution] game_id = PLACEHOLDER`
   (no GD portal entry exists yet — get the real HEX ID from the
   portal Upload tab when one is created).
3. Restore `main/gd_ads.lua` and the GD listener block in
   `main/game.script` from git (the GamePix edit replaced the
   `gd_ads.init` block with the `update()` poll and deleted gd_ads.lua).
4. Rebuild with the extender reverse proxy + `--build-server
   http://127.0.0.1:8080` (GD extension needs the extender), verbs
   `resolve build bundle`, then re-zip into `dist/gd-upload/`.
5. The GamePix files (`main/gpx.lua`, injector, verify_gpx.js) stay in
   the repo unused by the GD build.
