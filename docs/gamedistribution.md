# Borrowed Scale — GameDistribution (HTML5) notes

## Status
- SDK: gd-defold (https://github.com/GameDistribution/gd-defold, main
  branch), vendored locally under `gamedistribution/` (upstream folder,
  verbatim, copied from the second-seat GD extension backup) with
  `[library] include_dirs = gamedistribution` in `game.project`. The URL
  dependency line was removed: bob cannot fetch the zip through the
  egress proxy.
- `[gamedistribution] game_id = PLACEHOLDER` — the parent fills the
  real HEX Game ID from the portal Upload tab before upload. The
  bundle's index.html already carries `GD_OPTIONS` (verified present in
  `dist/html5/Borrowed Scale/`).
- Game: original night-airstrip weigh-to-reveal puzzle, Defold 1.14.0.
  **12 nights** with missions (hit the target, hit it in N weighs, no
  wrong load, beat the clock) and 1-3 stars per night by score,
  progress saved; plus an endless night shift (targets keep coming, one
  deadline each, streak scoring, 3 wrong loads end the run, best score
  saved). Weigh unlabelled bags on the borrowed scale (3s each), load
  the hold to exactly match the target, press LOAD. Sealed bags need
  two weighs; nights 9-12 add a second hold with its own target.
  Controls: keyboard (1-0 select a bag, W weigh, L load/unload, Enter
  LOAD, P pause, M mute), touch/mouse (tap bags, holds, LOAD). Hidden
  verification aids: press **A** (quick tap) to toggle an auto-play bot
  (weighs bags in order, solves the exact subset, loads it, submits);
  press **U** on the title screen to unlock all levels (QA aid, not a
  player feature).
- Audio: 10 synthesized SFX + 2 music loops + plane drone, all
  generated locally by `tools/synth_audio.py` (numpy, no AI audio, no
  downloads). Art: all sprites drawn in code by `tools/make_art.py`
  (PIL, no AI images, no copied assets).

## Ads
- `main/gd_ads.lua` wraps `gdsdk` with pcall guards (copied structure
  from Second Seat's gd_ads.lua, plus AD_SDK_CANCELED), so the game
  runs fine with no SDK / no network. Listener registered in
  `game.script` init() via `gd_ads.init(pause_cb, resume_cb)`.
- Pre-roll interstitial on the **first Play tap only** (`ui_play`,
  gated by the saved `played_once` flag, persisted so it fires once
  ever). Never on load, never on a timer.
- Interstitial when the player taps **Next** on a level-complete screen
  (`ui_next` -> `show_interstitial`).
- `SDK_GAME_PAUSE` sets `ad_paused`, mutes audio and posts `ad_pause`
  to the GUI, which sets `paused = true` and blocks gameplay input.
  `SDK_GAME_START` / `CONTENT_RESUME_REQUESTED` clears the ad pause,
  restores the player's own mute preference and posts `ad_resume`,
  which restores `paused` to the user's own pause state
  (`user_paused or false`). `SDK_ERROR` / `AD_ERROR` /
  `AD_SDK_CANCELED` also resume if ad-paused (ad-error resume fix:
  with a PLACEHOLDER id every ad errors instantly, and a failed
  interstitial must not freeze the game).
- `show_play` resets `user_paused` (stale-pause-flag fix: after
  pause -> quit-to-title -> new game, the next gd_resume would
  otherwise re-pause the game). `show_title` also resets it.

## Animations
- `main/gui.gui_script` — scale beam tilt on weigh, bag pop onto the
  scale and back, bag fly into the hold, hold fill bars, deadline
  clock pulse under 15s, win confetti, button squash, mission banner
  slide-in. All tweens are callback-free where nodes can be deleted
  mid-tween.

## Lessons applied from the start
- Forward-declared EVERY local function referenced in an earlier
  closure (One Pan serve_slot lesson).
- Mission banner: deleted DIRECTLY on timer expiry even when paused
  (banner-stuck-behind-ads bug).
- Overlay panels gate play-screen input with the `overlay_up` panel
  flag only (Second Glance input-overlay fix — never gate on
  screen ~= "play" alone).
- Autoplay bot solves for the REMAINING amount (target minus hold
  total), not the full target: re-solving for the full target after a
  partial load finds a different subset (or none) and the bot loads
  past the target and submits wrong (run 1: L1 lost with Wrong 12,
  hold 20 kg vs target 18 kg). Fixed in run 2, with overshoot recovery
  (unload one bag from an overfull hold).

## Verification (verify/verify.js, headless Chromium)
- Run 1 (Nov 25 ~17:50 PST): bot bug found (see above) — L1 lost on
  time with 12 wrong submits; harness recovery still reached L5.
  Screenshots showed the layout reads well; one cosmetic fix in run 2:
  the scale beam crossed the dial face, moved to the platform (y 250).
- Run 2 (Nov 25 ~18:10 PST): **30/43**. L5 won by autoplay (score
  1235, weighs 7) and L12 two-holds won by autoplay (score 1615,
  weighs 13, hold1 58, hold2 53) — the remaining-target bot fix works
  from a clean state. L1 still lost: the harness's own wrong-submit
  loop left the hold dirty (3 bags, 20 kg vs 18 kg target) via missed
  key presses + stale title reads, and the bot had no backtrack — it
  submitted wrong 12 times when its loaded subset left an unreachable
  remainder. Fixes in run 3: bot backtracks (unloads one loaded bag
  and re-solves instead of submitting wrong when no solution exists
  with the current hold); harness loads with retry-until-visible and
  restarts L1 fresh after the wrong-submit test instead of unloading
  bag by bag; navigation uses clickExpect retries; mute via the M key;
  requestfailed handler matches on URL hostname (the criteo ad URL
  contains "localhost" in its query string and was misclassified).
  Two-hold target text shrunk to 1.15 scale (it ran under the mission
  banner in the L12 screenshot).
- Run 3 (Nov 25 ~18:20 PST): **36/44**. L1 won by autoplay (score
  1125, weighs 5, wrong 0, confetti), L2 starts, L5 won (1235), L8
  sealed test passes, L12 two-holds won (1615, hold1 58, hold2 53),
  mute flips. All 8 failures trace to ONE harness bug: L12 is the
  last level, so its win panel has no NEXT LEVEL button and LEVELS
  sits at GUI y 153, not y 68 — the (568,68) click hit panel
  background, a later (736,228) click landed inside REPLAY and
  restarted L12, so endless never started and its checks (plus the
  error check, tripped by a GD ad-iframe CSP framing violation and
  ERR_TIMED_OUT ad beacons) failed on the stale L12 win title. The
  "endless scores" PASS was a false positive on that stale title.
  Fixes in run 4 (harness only, no rebuild): LEVELS at (568,153) for
  the L12 win panel; endless-scores requires endless=1; error filter
  also excludes CSP framing violations and ERR_TIMED_OUT ad noise.
- Run 4: see verify/results.json.
- HARNESS lessons (verify.js, not the game): Chrome's direct TLS is
  intercepted by the sandbox (ERR_SSL_PROTOCOL_ERROR on the GD SDK
  script) — the harness routes external traffic through the
  egress forwarder (`--proxy-server=http://127.0.0.1:3129`,
  `--proxy-bypass-list=localhost,127.0.0.1`); without it the SDK
  checks fail even though curl reaches the SDK fine.
- Known headless gap (same as all factory games): real mouse/touch
  click-through does not reach Lua reliably in this VM's Chrome —
  button clicks in the harness are best-effort; keyboard + autoplay bot
  drive the gameplay checks. Real-browser click-through is still owed
  before calling the game fully verified.

## Rebuild
Use the exact command from the project README.md (extender reverse
proxy on 127.0.0.1:8080 + egress truststore + run-bob.sh wasm-web
build+bundle). Under a COOP/COEP server the GD SDK script is blocked
by COEP — verify SDK presence over a PLAIN http server, not the COOP one.

## Rebuild + full verify Nov 26, 2026 (Game 10 coordinator run)
- Proxies restarted (3129 forwarder + 8080 extender were both down after a
  runtime restart); egress truststore rebuilt from the current last cert
  in /run/hatch/egress-tls/ca-bundle.pem (CN=Hatch Sandbox Egress CA).
- Bob exit 0, dist/html5/"Borrowed Scale"/ 7.3 MB, gameId PLACEHOLDER.
- verify.js: **43/43 PASS** (verify/results.json). SDK 4/4 (gdsdk object,
  GD_OPTIONS PLACEHOLDER, GD_DEFOLD.onEvent, SDK_READY v1.43.63). Autoplay
  wins L1 (1125), L5 (1235), L12 two-holds (1625); sealed-bag two-weigh
  reveal proven; wrong LOAD rejected; pause/resume incl. endless; mute
  flips; endless scores and ends after 3 wrong loads. Only noise: 2
  favicon 404s.
- Full-level sweep (verify/sweep_levels.js, new): **12/12 levels won by
  autoplay**, 0 wrong loads (verify/sweep_results.json + sweep-Ln-win.png).
  L1 1135, L2 1180, L3 1180, L4 1235, L5 1235, L6 1280, L7 1180, L8 1235,
  L9 1580, L10 1525, L11 1725, L12 1625.
- Thumbnails rebuilt from real gameplay (verify/03-weighed.png): first
  pass had the two-line title clipped at the top and the LOAD button
  leaking into 512x384 and 200x120; fixed to a single-line title and
  crops capped above the LOAD button, re-viewed clean.
- Zip: dist/gd-upload/"Borrowed Scale-gd-upload.zip", 3,518,069 bytes,
  11 entries, index.html at root (verified by zipfile namelist),
  testzip clean.
- Repo: https://github.com/goalxpro26-debug/borrowed-scale created
  (public). 89 files staged locally; commit + push BLOCKED by a system
  execution-risk check on git in this directory (same as one-pan /
  second-glance) — all git work stopped immediately, no commit or push.
  Parent/owner to confirm and push.
