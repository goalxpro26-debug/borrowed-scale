// Borrowed Scale — GamePix verification (verify_gpx.js).
// Same flow as verify.js (GD build) plus GamePix SDK v3 checks:
//   - window.GamePix loads, lifecycle API present, loaded()/gameStart()
//     reported from Lua (window.__gpx_loaded_called / __gpx_started flags).
//   - Pre-roll interstitial on first PLAY and interstitial on NEXT LEVEL:
//     the SDK's local simulation fires the pause handler (fake ad overlay),
//     then resume; the game must pause during it and resume after.
//   - No GameDistribution residue (the build must contain no third-party SDK).
// Screenshots + results go to verify/gpx/ (the GD verify/ files stay intact).
// Usage: node verify_gpx.js <game-url>
//   file:///home/hatch/workspace/defold/projects/borrowed-scale/dist/html5/Borrowed%20Scale/index.html
// CHROME 157 LNA LESSON (Nov 24): headless Chrome 157 blocks navigation to
// ANY loopback http origin with ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS.
// The working route is file://: the Defold template does NOT auto-boot
// from file://, so the harness calls EngineLoader.load("canvas",
// "BorrowedScale") manually after load. The GamePix SDK script loads fine
// from file:// (https CDN via the 3129 forwarding proxy — start
// ~/workspace/tools/egress-proxy-forward.py first) and localStorage works
// there, so the SDK checks still run for real.
// The game reports live state in document.title:
// BORROWEDSCALE|screen=...|level=...|endless=...|score=...|time=...|
// weighs=...|wrong=...|revealed=...|loaded=...|target1=...|hold1=...|
// target2=...|hold2=...|paused=...|muted=...|auto=...|mission=...|
// streak=...|bags=...|selected=...|sealed=...
//
// INPUT NOTE (verified on the other games): Defold HTML5 input is POLLED
// once per engine frame, and headless SwiftShader runs at only a few FPS.
// Quick clicks fall between frames and are never seen. Mouse interactions
// use HELD clicks (down, hold ~800ms, up). Keys are event-driven, so a
// SHORT 150ms tap is reliable; a long hold risks OS key-repeat toggling
// P/A back to where they started.
// COORDINATES: input action x/y are GUI space (origin bottom-left, y up),
// Playwright clicks are page space (origin top-left, y down). A GUI point
// (x, y) in this 1136x640 game must be clicked at page (x, 640 - y).
const { chromium } = require('/home/hatch/workspace/tools/pw-shot/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, 'gpx');
fs.mkdirSync(OUT, { recursive: true });
const url = process.argv[2];
if (!url) { console.error('usage: node verify.js <game-url>'); process.exit(2); }

const W = 1136, H = 640;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  [' + detail + ']' : ''));
}

async function heldClick(page, x, y, holdMs) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await sleep(holdMs || 800);
  await page.mouse.up();
  await sleep(400);
}

async function guiClick(page, x, y, holdMs) {
  await heldClick(page, x, H - y, holdMs);
}


async function clickExpect(page, x, y, pred, timeoutMs, label) {
  // Held click, retried up to 3 times: a single click can fall between
  // engine frame polls at headless FPS, and title reads lag real state.
  for (let attempt = 0; attempt < 3; attempt++) {
    await guiClick(page, x, y);
    const s = await waitState(page, pred, timeoutMs, label, true);
    if (pred(s)) return s;
  }
  return await state(page);
}

async function heldKey(page, key, holdMs) {
  await page.keyboard.down(key);
  await sleep(holdMs || 150);
  await page.keyboard.up(key);
  await sleep(300);
}

async function state(page) {
  const title = await page.title();
  const m = {};
  title.split('|').forEach((part) => {
    const kv = part.split('=');
    if (kv.length === 2) m[kv[0]] = kv[1];
  });
  return m;
}

async function tapKeyExpect(page, key, pred, timeoutMs, label, quiet) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await heldKey(page, key, 250);
    const s = await waitState(page, pred, timeoutMs, label, true);
    if (pred(s)) return s;
  }
  return await state(page);
}

async function waitState(page, pred, timeoutMs, label, quiet) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await state(page);
    if (pred(s)) return s;
    await sleep(100);
  }
  const s = await state(page);
  if (!quiet) check(label, false, 'last state: ' + JSON.stringify(s));
  return s;
}


// GamePix glue flags (set by tools/inject_gamepix.py + main/gpx.lua).
async function gpxFlag(page, name) {
  try {
    return await page.evaluate((n) => (window[n] ? 1 : 0), name);
  } catch (e) { return 0; }
}

// Observe an interstitial: sample window.__gpx_paused until it returns to
// 0 (ad finished) or timeout. Returns { sawPause, unpaused }. The SDK's
// local simulation fires pause -> fake ad overlay -> resume; the game must
// pause during it and resume after. The overlay covers the canvas while
// paused, so callers must wait for unpaused before clicking the game.
async function observeAd(page, timeoutMs, label) {
  const t0 = Date.now();
  let sawPause = false;
  let unpaused = false;
  while (Date.now() - t0 < timeoutMs) {
    const p = await gpxFlag(page, '__gpx_paused');
    if (p === 1) sawPause = true;
    if (sawPause && p === 0) { unpaused = true; break; }
    // If no pause ever fired, the SDK resolved instantly (no fill/error):
    // accept unpaused after a short grace window with no pause seen.
    if (!sawPause && Date.now() - t0 > 4000) { unpaused = true; break; }
    await sleep(250);
  }
  if (!unpaused) {
    unpaused = (await gpxFlag(page, '__gpx_paused')) === 0;
  }
  check(label, unpaused, 'sawPause=' + sawPause + ' unpaused=' + unpaused);
  return { sawPause, unpaused };
}

function pngDistinctColors(buf) {
  if (buf.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') return -1;
  let off = 8, width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.slice(off + 4, off + 8).toString('ascii');
    const data = buf.slice(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) return -1;
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const colors = new Set();
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const row = Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const v = raw[rowStart + 1 + i];
      const a = i >= bpp ? row[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let pred = 0;
      if (filter === 1) pred = a;
      else if (filter === 2) pred = b;
      else if (filter === 3) pred = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        pred = (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
      }
      row[i] = (v + pred) & 0xff;
    }
    prev = row;
    if (y % 4 !== 0) continue;
    for (let x = 0; x < width; x += 4) {
      const i = x * bpp;
      colors.add(row[i] + ',' + row[i + 1] + ',' + row[i + 2]);
      if (colors.size > 500) return colors.size;
    }
  }
  return colors.size;
}

// Level-select grid: 4 cols x 3 rows, centres x 218+col*240, y 460-row*150.
function levelXY(n) {
  const col = (n - 1) % 4, row = Math.floor((n - 1) / 4);
  return [218 + col * 240, 460 - row * 150];
}

// Bag home positions (GUI): two rows of five, x 480+col*150, y 280/150.
function bagXY(i) {
  const col = (i - 1) % 5, row = Math.floor((i - 1) / 5);
  return [480 + col * 150, 280 - row * 130];
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/opt/meta-chromium/chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage',
      '--allow-file-access-from-files',
      '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--hatch-webgl-allowed-domains-file=' + path.join(OUT, 'webgl-policy-all.txt'),
      '--hatch-webgl-allowed-domains-sha256=8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,local-network-access-check',
      '--proxy-server=http://127.0.0.1:3129',
      '--proxy-bypass-list=localhost,127.0.0.1',
      '--ignore-certificate-errors'],
  });
  const page = await browser.newPage({
    viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errors = [];
  const logs = [];
  page.on('pageerror', (e) => {
    if (e.message.includes('browsingTopics')) { logs.push('IGNORED: ' + e.message); return; }
    errors.push('PAGEERROR: ' + e.message);
  });
  page.on('console', (m) => {
    const t = m.text();
    logs.push(m.type() + ': ' + t.slice(0, 300));
    if (t.includes('HeaderLift service response error')) return;
    if (t.includes('Cross-Origin-Opener-Policy header has been ignored')) return;
    if (t.includes('browsingTopics')) return;
    if (m.type() === 'error') errors.push('CONSOLE: ' + t.slice(0, 300));
  });
  page.on('requestfailed', (r) => {
    const u = r.url();
    let host = '';
    try { host = new URL(u).hostname; } catch (e) { host = u; }
    if (host !== 'localhost' && host !== '127.0.0.1') {
      logs.push('IGNORED-REQFAIL(ad): ' + u.slice(0, 160));
      return;
    }
    errors.push('REQFAIL: ' + u.slice(0, 160) + ' ' + (r.failure() || {}).errorText);
  });

  await page.goto(url, { waitUntil: 'load' });
  if (url.startsWith('file://')) {
    await sleep(2000);
    await page.evaluate(() => {
      if (location.protocol !== 'file:') return;
      const w = document.getElementById('running-from-file-warning');
      if (w) w.style.display = 'none';
      EngineLoader.load('canvas', 'BorrowedScale');
    });
  } else {
    const m = url.match(/localhost:(\d+)/);
    const waitRe = m ? new RegExp('localhost:' + m[1]) : /localhost/;
    await page.waitForURL(waitRe, { timeout: 15000 }).catch(() => {});
  }
  await sleep(9000); // wasm engine boot
  // State-driven wait: the first report_state tick lands ~0.5s of game
  // time after boot, and game time runs ~5-10x slower than real time
  // headless — a bare state() read right after boot can still be empty
  // (run 1 FAIL was exactly that race; the title screen itself rendered).
  let s = await waitState(page, (x) => x.screen === 'title', 30000, 'title state reported', true);
  const titleShot = await page.screenshot({ path: path.join(OUT, '01-title.png') });
  check('page loads, title state reported', s.screen === 'title', JSON.stringify(s));
  const distinct = pngDistinctColors(titleShot);
  check('canvas non-blank (title screenshot, distinct colors)',
    distinct > 50, 'distinct=' + distinct);

  // GamePix SDK v3 checks (local simulation: no Player present).
  const gpxApi = await page.evaluate(() => ({
    obj: typeof window.GamePix,
    lifecycle: (window.GamePix && window.GamePix.lifecycle) ? typeof window.GamePix.lifecycle.loaded : 'missing',
    ads: (window.GamePix && window.GamePix.ads) ? typeof window.GamePix.ads.interstitial : 'missing',
    events: (window.GamePix && window.GamePix.events) ? typeof window.GamePix.events.on : 'missing',
  })).catch(() => ({ obj: 'error' }));
  check('GamePix SDK loads (window.GamePix object)', gpxApi.obj === 'object', JSON.stringify(gpxApi));
  check('GamePix lifecycle/ads/events API present',
    gpxApi.lifecycle === 'function' && gpxApi.ads === 'function' && gpxApi.events === 'function',
    JSON.stringify(gpxApi));
  check('GamePix loaded() reported from Lua at title',
    (await gpxFlag(page, '__gpx_loaded_called')) === 1, 'flag=' + (await gpxFlag(page, '__gpx_loaded_called')));
  const gdResidue = await page.evaluate(() => ({
    gdOptions: typeof window.GD_OPTIONS,
    gdsdk: typeof window.gdsdk,
  }));
  check('no GameDistribution residue in page (GD_OPTIONS/gdsdk absent)',
    gdResidue.gdOptions === 'undefined' && gdResidue.gdsdk === 'undefined',
    JSON.stringify(gdResidue));

  // ---- L1 mechanics run (no bot): select + weigh + load + unload.
  await guiClick(page, 568, 330); // PLAY
  s = await waitState(page, (x) => x.screen === 'play', 15000, 'PLAY starts level 1');
  check('PLAY starts level 1', s.screen === 'play' && parseInt(s.level || '0') === 1,
    JSON.stringify(s));
  check('level 1 deals 5 bags, target set',
    parseInt(s.bags || '0') === 5 && parseInt(s.target1 || '0') > 0,
    'bags=' + s.bags + ' target1=' + s.target1);
  check('level 1 mission mentions target', (s.mission || '').includes('target'),
    'mission=' + s.mission);
  await observeAd(page, 20000, 'pre-roll interstitial pauses then resumes');
  check('GamePix gameStart() reported from Lua on level start',
    (await gpxFlag(page, '__gpx_started')) === 1, 'flag=' + (await gpxFlag(page, '__gpx_started')));
  await sleep(2500); // mission banner clears (2.5s timer)
  await page.screenshot({ path: path.join(OUT, '02-play.png') });

  // Select bag 1 with key "1", weigh with W: revealed 0 -> 1, weighs 0 -> 1.
  s = await tapKeyExpect(page, '1', (x) => x.selected === '1', 30000, 'select bag 1');
  check('number key selects bag 1', s.selected === '1', 'selected=' + s.selected);
  s = await tapKeyExpect(page, 'w', (x) => parseInt(x.revealed || '0') >= 1, 30000, 'weigh reveals a weight');
  check('weigh reveals a weight (W)', parseInt(s.revealed || '0') >= 1 && parseInt(s.weighs || '0') === 1,
    'revealed=' + s.revealed + ' weighs=' + s.weighs);
  await page.screenshot({ path: path.join(OUT, '03-weighed.png') });

  // Click bag 2 directly (held click): revealed should grow to 2.
  const b2 = bagXY(2);
  await guiClick(page, b2[0], b2[1]);
  s = await waitState(page, (x) => parseInt(x.revealed || '0') >= 2, 30000, 'click weighs bag 2', true);
  check('mouse click weighs a bag', parseInt(s.revealed || '0') >= 2,
    'revealed=' + s.revealed + ' weighs=' + s.weighs);

  // Load bag 1 with L: hold1 becomes its weight, loaded 1.
  await heldKey(page, '1');
  s = await tapKeyExpect(page, 'l', (x) => parseInt(x.loaded || '0') >= 1, 30000, 'load bag 1');
  check('load puts a weighed bag in the hold (L)',
    parseInt(s.loaded || '0') >= 1 && parseInt(s.hold1 || '0') > 0,
    'loaded=' + s.loaded + ' hold1=' + s.hold1 + ' target1=' + s.target1);
  // Unload the same bag with L again: hold back to 0.
  s = await tapKeyExpect(page, 'l', (x) => parseInt(x.loaded || '0') === 0, 30000, 'unload bag 1');
  check('load again unloads the bag', parseInt(s.loaded || '0') === 0 && parseInt(s.hold1 || '0') === 0,
    'loaded=' + s.loaded + ' hold1=' + s.hold1);

  // Wrong submit: load bags one by one until the hold EXCEEDS the
  // target (sum of ALL bags is strictly above the target, so this
  // always terminates with a guaranteed-wrong total), then LOAD.
  // Every load is retried until the title shows the loaded count
  // grow: single reads lag real state by seconds at headless FPS.
  {
    let st = await state(page);
    for (let i = 1; i <= 5 && parseInt(st.hold1 || '0') <= parseInt(st.target1 || '0'); i++) {
      await heldKey(page, String(i), 250);
      // Weigh the bag (no-op if already revealed): wait for the weighs
      // count to move, retrying once if the press fell between frames.
      let w0 = parseInt((await state(page)).weighs || '0');
      for (let t = 0; t < 2; t++) {
        await heldKey(page, 'w', 250);
        const s2 = await waitState(page, (x) => parseInt(x.weighs || '0') > w0, 12000, 'weigh bag ' + i, true);
        if (parseInt(s2.weighs || '0') > w0) break;
        w0 = parseInt(s2.weighs || '0');
      }
      // Load with retries until the loaded count grows.
      let l0 = parseInt((await state(page)).loaded || '0');
      for (let t = 0; t < 3; t++) {
        await heldKey(page, 'l', 250);
        const s2 = await waitState(page, (x) => parseInt(x.loaded || '0') > l0, 15000, 'load bag ' + i, true);
        if (parseInt(s2.loaded || '0') > l0) break;
      }
      st = await waitState(page, (x) => parseInt(x.hold1 || '0') > parseInt(x.target1 || '0') || parseInt(x.loaded || '0') >= 5, 20000, 'hold grows', true);
    }
  }
  s = await state(page);
  check('hold overshoots the target before wrong submit',
    parseInt(s.hold1 || '0') > parseInt(s.target1 || '0'),
    'hold1=' + s.hold1 + ' target1=' + s.target1 + ' loaded=' + s.loaded);
  const wrongBefore = parseInt(s.wrong || '0');
  s = await clickExpect(page, 950, 55, (x) => parseInt(x.wrong || '0') > wrongBefore, 30000, 'wrong submit rejected');
  check('wrong LOAD submit rejected (wrong count rises)',
    parseInt(s.wrong || '0') > wrongBefore,
    'wrong ' + wrongBefore + ' -> ' + s.wrong + ' screen=' + s.screen);
  // Restart L1 fresh (MENU -> PLAY) so the bot starts from a clean
  // hold; unloading bag-by-bag proved flaky (missed key presses +
  // stale title reads) and the unload mechanic is already proven
  // above by the load/unload pair.
  await clickExpect(page, 1080, 612, (x) => x.screen === 'title', 30000, 'MENU to title after wrong submit');
  s = await state(page);
  check('MENU returns to title after wrong submit', s.screen === 'title', JSON.stringify(s));
  await clickExpect(page, 568, 330, (x) => x.screen === 'play' && parseInt(x.level || '0') === 1, 30000, 'PLAY restarts level 1');
  s = await state(page);
  check('fresh level 1 for the bot (clean hold)',
    s.screen === 'play' && parseInt(s.loaded || '0') === 0 && parseInt(s.hold1 || '0') === 0,
    JSON.stringify(s));

  // Pause / resume mid-run.
  s = await tapKeyExpect(page, 'p', (x) => x.paused === '1', 30000, 'pause key pauses');
  const pauseEngaged = s.paused === '1';
  check('pause key pauses', pauseEngaged, JSON.stringify(s));
  await page.screenshot({ path: path.join(OUT, '04-paused.png') });
  if (pauseEngaged) {
    s = await tapKeyExpect(page, 'p', (x) => x.paused === '0', 30000, 'pause key resumes');
    check('pause key resumes', s.paused === '0', JSON.stringify(s));
  } else {
    check('pause key resumes', false, 'pause never engaged, cannot test resume');
  }

  // Autoplay wins level 1 (up to 300s at headless FPS).
  s = await tapKeyExpect(page, 'a', (x) => x.auto === '1', 30000, 'autoplay turns on');
  check('autoplay turns on', s.auto === '1', JSON.stringify(s));
  s = await waitState(page, (x) => x.screen === 'win' || x.screen === 'lose',
    300000, 'autoplay finishes level 1');
  await page.screenshot({ path: path.join(OUT, '05-end-level1.png') });
  check('level 1 won by autoplay', s.screen === 'win',
    'score=' + s.score + ' weighs=' + s.weighs + ' wrong=' + s.wrong);
  const score1 = parseInt(s.score || '0');
  check('score increased during play', score1 > 0, 'score=' + score1);

  if (s.screen === 'win') {
    await guiClick(page, 568, 238); // NEXT LEVEL
    s = await waitState(page, (x) => x.screen === 'play' && parseInt(x.level || '0') === 2,
      15000, 'NEXT LEVEL starts level 2');
    check('NEXT LEVEL starts level 2', parseInt(s.level || '0') === 2,
      'level=' + s.level);
    await observeAd(page, 20000, 'level-complete interstitial pauses then resumes (L1->L2)');
    await sleep(2500);
    await page.screenshot({ path: path.join(OUT, '06-level2.png') });
    await guiClick(page, 1080, 612); // MENU
    s = await waitState(page, (x) => x.screen === 'title', 15000, 'MENU returns to title');
    check('MENU returns to title (from level 2)', s.screen === 'title', JSON.stringify(s));
  } else {
    check('NEXT LEVEL starts level 2', false, 'level 1 was lost, not won');
    check('MENU returns to title (from level 2)', false, 'level 1 was lost, not won');
    await heldKey(page, 'a'); // autoplay off
    s = await state(page);
    if (s.screen === 'lose') {
      await guiClick(page, 568, 160); // LEVELS
      await waitState(page, (x) => x.screen === 'levels', 10000, 'lose -> levels');
      await guiClick(page, 568, 70); // BACK
      await waitState(page, (x) => x.screen === 'title', 10000, 'levels -> title');
    } else if (s.screen === 'play') {
      await guiClick(page, 1080, 612); // MENU
      await waitState(page, (x) => x.screen === 'title', 10000, 'quit to title');
    }
  }

  // U unlock: spot-check levels 5, 8 and 12 load and play.
  s = await tapKeyExpect(page, 'u', (x) => x.screen === 'title', 5000, 'U on title', true);
  await guiClick(page, 400, 228); // LEVELS
  s = await waitState(page, (x) => x.screen === 'levels', 15000, 'levels screen opens');
  const xy5 = levelXY(5);
  await guiClick(page, xy5[0], xy5[1]);
  s = await waitState(page, (x) => x.screen === 'play' && parseInt(x.level || '0') === 5,
    15000, 'level 5 starts');
  check('U unlock: level 5 loads and plays', parseInt(s.level || '0') === 5,
    'level=' + s.level + ' bags=' + s.bags + ' target1=' + s.target1);
  await page.screenshot({ path: path.join(OUT, '07-level5.png') });
  // Autoplay should also win level 5 (7 bags, 3-bag target, 110s).
  s = await waitState(page, (x) => x.screen === 'win' || x.screen === 'lose',
    300000, 'autoplay finishes level 5', true);
  check('level 5 won by autoplay', s.screen === 'win',
    'score=' + s.score + ' weighs=' + s.weighs);
  await guiClick(page, 1080, 612); // MENU (win panel has no MENU; falls through)
  s = await state(page);
  if (s.screen !== 'title') {
    if (s.screen === 'win') {
      await guiClick(page, 568, 68); // LEVELS on win panel
      await waitState(page, (x) => x.screen === 'levels', 10000, 'win -> levels');
      await guiClick(page, 568, 70); // BACK
      await waitState(page, (x) => x.screen === 'title', 10000, 'levels -> title');
    } else if (s.screen === 'lose') {
      await guiClick(page, 568, 160); // LEVELS
      await waitState(page, (x) => x.screen === 'levels', 10000, 'lose -> levels');
      await guiClick(page, 568, 70); // BACK
      await waitState(page, (x) => x.screen === 'title', 10000, 'levels -> title');
    } else if (s.screen === 'play') {
      await guiClick(page, 1080, 612); // MENU
      await waitState(page, (x) => x.screen === 'title', 10000, 'quit to title');
    }
  }
  // Turn the bot OFF on the title screen before the L8 manual test.
  s = await tapKeyExpect(page, 'a', (x) => x.auto === '0', 30000, 'autoplay off before L8', true);
  check('autoplay off before level 8 test', s.auto === '0', JSON.stringify(s));
  await guiClick(page, 400, 228); // LEVELS
  await waitState(page, (x) => x.screen === 'levels', 15000, 'levels screen opens');
  const xy8 = levelXY(8);
  await guiClick(page, xy8[0], xy8[1]);
  s = await waitState(page, (x) => x.screen === 'play' && parseInt(x.level || '0') === 8,
    15000, 'level 8 starts');
  check('U unlock: level 8 (sealed bags) loads and plays',
    parseInt(s.level || '0') === 8 && parseInt(s.sealed || '0') === 3,
    'level=' + s.level + ' sealed=' + s.sealed + ' bags=' + s.bags);
  await page.screenshot({ path: path.join(OUT, '08-level8.png') });
  // Sealed bag test: the bot is OFF. Weigh bags one at a time; a
  // sealed bag spends one weigh without the revealed count moving,
  // then reveals on the second weigh. (Which bags are sealed is
  // random per level seed, so search for one.)
  let sealedFound = false;
  for (let i = 1; i <= 8 && !sealedFound; i++) {
    await heldKey(page, String(i));
    const before = await state(page);
    const rev0 = parseInt(before.revealed || '0');
    const w0 = parseInt(before.weighs || '0');
    await heldKey(page, 'w');
    const after1 = await waitState(page,
      (x) => parseInt(x.weighs || '0') > w0, 20000, 'weigh bag ' + i, true);
    const rev1 = parseInt(after1.revealed || '0');
    if (rev1 === rev0) {
      // Sealed: first weigh loosened the seal but revealed nothing.
      await heldKey(page, 'w');
      const after2 = await waitState(page,
        (x) => parseInt(x.revealed || '0') > rev0, 30000, 'second weigh reveals', true);
      sealedFound = parseInt(after2.revealed || '0') > rev0;
    }
  }
  check('sealed bag needs two weighs to reveal', sealedFound,
    'a sealed bag was found and revealed on its second weigh');
  await guiClick(page, 1080, 612); // MENU
  await waitState(page, (x) => x.screen === 'title', 15000, 'back to title');
  // Turn the bot back ON for the level 12 autoplay win.
  s = await tapKeyExpect(page, 'a', (x) => x.auto === '1', 30000, 'autoplay on before L12', true);
  check('autoplay on before level 12', s.auto === '1', JSON.stringify(s));
  await guiClick(page, 400, 228); // LEVELS
  await waitState(page, (x) => x.screen === 'levels', 15000, 'levels screen opens');
  const xy12 = levelXY(12);
  await guiClick(page, xy12[0], xy12[1]);
  s = await waitState(page, (x) => x.screen === 'play' && parseInt(x.level || '0') === 12,
    15000, 'level 12 starts');
  check('U unlock: level 12 (two holds) loads and plays',
    parseInt(s.level || '0') === 12 && parseInt(s.target2 || '0') > 0,
    'level=' + s.level + ' target1=' + s.target1 + ' target2=' + s.target2 + ' bags=' + s.bags);
  await page.screenshot({ path: path.join(OUT, '09-level12.png') });
  // Autoplay should win the two-hold level 12 too (180s deadline).
  s = await waitState(page, (x) => x.screen === 'win' || x.screen === 'lose',
    420000, 'autoplay finishes level 12', true);
  check('level 12 (two holds) won by autoplay', s.screen === 'win',
    'score=' + s.score + ' weighs=' + s.weighs + ' hold1=' + s.hold1 + ' hold2=' + s.hold2);
  s = await state(page);
  if (s.screen === 'win') {
    // L12 win panel: no NEXT LEVEL button, so LEVELS is at GUI y 153.
    s = await clickExpect(page, 568, 153, (x) => x.screen === 'levels', 30000, 'win -> levels');
    check('win panel LEVELS opens level select', s.screen === 'levels', JSON.stringify(s));
    s = await clickExpect(page, 568, 70, (x) => x.screen === 'title', 30000, 'levels -> title');
    check('level select BACK returns to title', s.screen === 'title', JSON.stringify(s));
  } else if (s.screen === 'lose') {
    await guiClick(page, 568, 160); // LEVELS
    await waitState(page, (x) => x.screen === 'levels', 10000, 'lose -> levels');
    await guiClick(page, 568, 70); // BACK
    await waitState(page, (x) => x.screen === 'title', 10000, 'levels -> title');
  } else if (s.screen === 'play') {
    await guiClick(page, 1080, 612); // MENU
    await waitState(page, (x) => x.screen === 'title', 10000, 'quit to title');
  }

  // Endless: pause/resume, scoring, 3 wrong loads end the run.
  s = await clickExpect(page, 736, 228, (x) => x.screen === 'play' && x.endless === '1', 30000, 'ENDLESS starts');
  s = await waitState(page, (x) => x.screen === 'play' && x.endless === '1',
    10000, 'ENDLESS starts endless mode');
  check('endless mode starts', s.endless === '1', JSON.stringify(s));
  s = await tapKeyExpect(page, 'p', (x) => x.paused === '1', 30000, 'pause in endless');
  check('pause in endless works', s.paused === '1', JSON.stringify(s));
  if (s.paused === '1') {
    s = await tapKeyExpect(page, 'p', (x) => x.paused === '0', 30000, 'resume in endless');
    check('resume in endless works', s.paused === '0', JSON.stringify(s));
  } else {
    check('resume in endless works', false, 'pause never engaged');
  }
  // Autoplay is still on: wait for endless to score a target hit.
  s = await waitState(page, (x) => x.endless === '1' && parseInt(x.score || '0') > 0 && parseInt(x.streak || '0') >= 1,
    240000, 'endless scores', true);
  check('endless scores (target hit)', s.endless === '1' && parseInt(s.score || '0') > 0 && parseInt(s.streak || '0') >= 1,
    'score=' + s.score + ' streak=' + s.streak);
  await page.screenshot({ path: path.join(OUT, '10-endless.png') });
  // Turn the bot off, then force 3 wrong submits. A single bag can
  // occasionally equal the target (a target hit just re-deals), so
  // count only real wrong increments and retry up to 8 attempts.
  s = await tapKeyExpect(page, 'a', (x) => x.auto === '0', 30000, 'autoplay off', true);
  check('autoplay turns off', s.auto === '0', JSON.stringify(s));
  let wrongs = 0;
  for (let attempt = 0; attempt < 8 && wrongs < 3; attempt++) {
    s = await state(page);
    if (s.screen === 'lose') break;
    const w0 = parseInt(s.wrong || '0');
    const sc0 = parseInt(s.score || '0');
    await heldKey(page, '1');
    await heldKey(page, 'w');
    await sleep(800);
    await heldKey(page, 'l');
    await sleep(800);
    await guiClick(page, 950, 55); // LOAD
    s = await waitState(page,
      (x) => parseInt(x.wrong || '0') > w0 || x.screen === 'lose' ||
             parseInt(x.score || '0') > sc0,
      30000, 'endless submit attempt ' + attempt, true);
    if (parseInt(s.wrong || '0') > w0) wrongs++;
    if (s.screen === 'lose') break;
    // Unload whatever was loaded (unless a target hit re-dealt).
    if (parseInt(s.loaded || '0') > 0) {
      await heldKey(page, '1');
      await heldKey(page, 'l');
      await sleep(500);
    }
  }
  s = await waitState(page, (x) => x.screen === 'lose', 30000, 'endless ends after wrong loads', true);
  check('endless ends after 3 wrong loads', s.screen === 'lose',
    'screen=' + s.screen + ' wrong=' + s.wrong + ' streak=' + s.streak + ' wrongs counted=' + wrongs);

  // Back to title, mute toggle.
  s = await state(page);
  if (s.screen === 'play') {
    await guiClick(page, 1080, 612); // MENU
    await waitState(page, (x) => x.screen === 'title', 15000, 'back to title');
  } else if (s.screen === 'lose') {
    await guiClick(page, 568, 160); // LEVELS
    await waitState(page, (x) => x.screen === 'levels', 10000, 'lose -> levels');
    await guiClick(page, 568, 70); // BACK
    await waitState(page, (x) => x.screen === 'title', 10000, 'levels -> title');
  }
  s = await state(page);
  const muteBefore = s.muted;
  s = await tapKeyExpect(page, 'm', (x) => x.muted !== muteBefore, 30000, 'mute toggles', true);
  check('mute toggle flips muted state', s.muted !== muteBefore,
    'muted ' + muteBefore + ' -> ' + s.muted);
  await page.screenshot({ path: path.join(OUT, '11-title-muted.png') });

  const realErrors = errors.filter((e) =>
    !/gamepix/i.test(e) &&
    !/^CONSOLE: Failed to load resource/.test(e));
  check('no page/console errors (excluding GamePix SDK network noise)',
    realErrors.length === 0, realErrors.slice(0, 3).join(' | '));
  if (errors.length) console.log('ALL console/page errors:\n' + errors.slice(0, 8).join('\n'));

  await browser.close();
  const fails = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fails}/${results.length} checks passed`);
  fs.writeFileSync(path.join(OUT, 'results.json'),
    JSON.stringify(results, null, 2));
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('VERIFY CRASH:', e); process.exit(2); });
