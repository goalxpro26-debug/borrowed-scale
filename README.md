# Borrowed Scale

An original night-airstrip weigh-to-reveal puzzle for GameDistribution
(HTML5), built with Defold 1.14.0. Game 10 of the GD factory queue.
Landscape 1136x640. Category: Puzzle.

## The game

A small Highland airstrip at night; you are the lone night loader. The
only scale in the shed is BORROWED and must go back at dawn, so every
flight is a race against the departure deadline.

- **Weigh to reveal**: each level shows a target weight (kg) and a row of
  unlabelled bags and cases. Tap a bag to put it on the borrowed scale:
  the beam tips and the scale reveals its exact weight, but every weigh
  costs 3 seconds of the deadline.
- **Load the hold**: tap a weighed bag to load it into the plane hold;
  the hold shows the running total. Tap a loaded bag to unload it again.
- **Press LOAD** when the hold exactly equals the target to clear the
  level. A wrong LOAD costs 5 seconds and counts against you.
- **Difficulty ramps**: levels 1-12, targets grow, more bags, tighter
  deadlines. Sealed bags (levels 7-8, 10, 12) need two weighs before
  they can be loaded. Levels 9-12 add a second hold: split the load
  across two holds, each with its own target.
- **Missions per level**: hit the target, hit it in N or fewer weighs,
  no wrong load, beat the clock with time to spare. Stars by score
  (score from time left, weighs used and wrong loads). Progress saved.
- **Endless night shift**: targets keep coming, one deadline each,
  streak scoring, 3 wrong loads end the run, best score saved.
- **Controls**: mouse / touch (tap bags, holds, LOAD), keyboard
  (number keys 1-0 select a bag, W weigh, L load/unload, Enter LOAD,
  P pause, M mute). Hidden verification aid: quick-tap **A** to toggle
  an auto-play bot (weighs bags in order, solves the exact subset,
  loads it, submits); **U** on the title screen unlocks all levels.
- **Audio**: 10 synthesized SFX + 2 music loops + plane drone, all
  generated locally by `tools/synth_audio.py` (numpy, no AI audio, no
  downloads).
- **Art**: all sprites drawn in code by `tools/make_art.py` (PIL, no AI
  images, no copied assets). Night airstrip background, platform scale
  with tilting beam, three bag types, small plane, clock.
- **Animations**: scale beam tilts, bag pop onto the scale, bag flies
  into the hold, hold fill bars, deadline clock pulse under 15s, win
  confetti, button squash, mission banner slide-in.

## GameDistribution SDK

- Extension vendored locally under `gamedistribution/` (bob cannot fetch
  the zip through the egress proxy) + `[library] include_dirs =
  gamedistribution` in `game.project`.
- `game.project` has `[gamedistribution] game_id = PLACEHOLDER` — the
  parent fills the real HEX Game ID from the portal Upload tab before
  upload.
- Ads only on user input: pre-roll interstitial on the first Play tap,
  interstitial when the player taps Next on a level-complete screen.
- `SDK_GAME_PAUSE` pauses the game + mutes audio; `SDK_GAME_START` /
  `CONTENT_RESUME_REQUESTED` resumes + unmutes; `SDK_ERROR` / `AD_ERROR`
  / `AD_SDK_CANCELED` also resume if ad-paused (ad-error resume fix).
  `show_play` resets `user_paused` (stale-pause fix). All `gdsdk` calls
  are guarded (`if gdsdk then pcall(...) end`) so the game runs fine
  with no SDK / no network.

## Building (this VM)

```bash
# extender reverse proxy (127.0.0.1:8080) + egress forwarder (127.0.0.1:3129)
# must both be listening; restart per this README if dead:
setsid nohup python3 ~/workspace/tools/extender-reverse-proxy.py \
  >/tmp/extender-rproxy.log 2>&1 &
setsid nohup python3 ~/workspace/tools/egress-proxy-forward.py \
  >/tmp/egress-proxy.log 2>&1 &
cd ~/workspace/defold/projects/borrowed-scale
export JAVA_TOOL_OPTIONS="-Djava.net.preferIPv4Stack=true \
  -Djavax.net.ssl.trustStore=$HOME/workspace/tools/egress-truststore.jks \
  -Djavax.net.ssl.trustStorePassword=changeit"
~/workspace/defold/run-bob.sh --build-server http://127.0.0.1:8080 \
  --platform wasm-web --variant release --archive \
  --bundle-output dist/html5 resolve build bundle
# -> dist/html5/Borrowed Scale/  (~7.3 MB)
```

HTML5 platform is `wasm-web` (not `js-web`). Engine artifacts are
pre-seeded in `~/workspace/defold/bob-root/wasm_pthread-web/`. The
egress-proxy CA rotates: rebuild `egress-truststore.jks` from
`/run/hatch/egress-tls/ca-bundle.pem` (last cert only) if extender builds
start failing with PKIX errors.

## Verifying

The game reports live state in `document.title`
(`BORROWEDSCALE|screen=...|level=...|endless=...|score=...|time=...|
weighs=...|wrong=...|revealed=...|loaded=...|target1=...|hold1=...|
target2=...|hold2=...|paused=...|muted=...|auto=...|mission=...|
streak=...|bags=...|selected=...|sealed=...`) which the verify script polls.
Screenshots land in `verify/`.

```bash
# serve the bundle on port 8909 (PLAIN http server, not COOP/COEP,
# or the GD SDK script is blocked), then:
cd dist/html5/"Borrowed Scale" && python3 -m http.server 8909 &
node verify/verify.js \
  "file:///home/hatch/workspace/defold/projects/borrowed-scale/verify/redirect.html"
# (redirect.html navigates to http://localhost:8909/index.html)
```

**Headless-verification gotchas (carry over from the other games):**
1. Defold HTML5 input is **polled once per engine frame**; headless
   SwiftShader runs at a few FPS, so quick clicks fall between frames.
   Use **held inputs** (down, hold ~800 ms, up).
2. Input action x/y are in **GUI space (origin bottom-left, y up)**,
   but Playwright clicks in **page space (origin top-left, y down)**.
   A GUI point (x, y) in this 1136x640 game must be clicked at page
   (x, 640 - y).
3. Canvas blankness: decode the screenshot PNG and count distinct
   colors (drawImage returns blank without preserveDrawingBuffer).
4. `bob` without a command only **builds**; the bundle is written only
   when the `bundle` command is passed.
5. Keys are event-driven: a SHORT 150ms tap is reliable; a long hold
   risks OS key-repeat toggling P/A back to where they started.

## Files

- `main/` — `game.script` (controller/save/GD/music), `gui.gui_script`
  (all screens, airstrip, scale, bags, holds, input, animations),
  `weigh.lua` (pure weigh/load/submit model + subset solvers),
  `levels.lua` (12 level defs + endless), `audio.lua`, `gd_ads.lua`
- `art/` — PIL-drawn PNGs + `atlas.atlas`
- `audio/` — synthesized WAVs + `.sound` files + `audio.go`
- `tools/` — `make_art.py`, `synth_audio.py`
- `input/game.input_binding` — mouse + touch + keyboard
- `verify/` — Playwright verification script + screenshots
