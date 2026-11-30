// Borrowed Scale — full 12-level autoplay sweep, GamePix build
// (owner full-gameplay-test rule).
// U-unlocks all levels on the title screen, turns the autoplay bot on, then
// wins every level 1..12 in turn via the level-select grid, recording the
// result of each. Writes verify/sweep_results.json.
// Usage: node verify/sweep_gpx.js  (loads the GamePix build over file://)
const { chromium } = require('/home/hatch/workspace/tools/pw-shot/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, 'gpx');
fs.mkdirSync(OUT, { recursive: true });
const W = 1136, H = 640;
const url = 'file:///home/hatch/workspace/defold/projects/borrowed-scale/dist/html5/Borrowed%20Scale/index.html';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function log(...a) { console.log(...a); }

async function heldClick(page, x, y, holdMs) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await sleep(holdMs || 800);
  await page.mouse.up();
  await sleep(400);
}
async function guiClick(page, x, y, holdMs) { await heldClick(page, x, H - y, holdMs); }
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
async function waitState(page, pred, timeoutMs, label, quiet) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await state(page);
    if (pred(s)) return s;
    await sleep(100);
  }
  const s = await state(page);
  if (!quiet) log('TIMEOUT waiting for:', label, JSON.stringify(s));
  return s;
}
async function tapKeyExpect(page, key, pred, timeoutMs, label, quiet) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await heldKey(page, key, 250);
    const s = await waitState(page, pred, timeoutMs, label, true);
    if (pred(s)) return s;
  }
  return await state(page);
}
async function clickExpect(page, x, y, pred, timeoutMs, label) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await guiClick(page, x, y);
    const s = await waitState(page, pred, timeoutMs, label, true);
    if (pred(s)) return s;
  }
  return await state(page);
}
function levelXY(n) {
  const col = (n - 1) % 4, row = Math.floor((n - 1) / 4);
  return [218 + col * 240, 460 - row * 150];
}
// Get back to the title screen from win / lose / play / levels.
async function backToTitle(page) {
  let s = await state(page);
  for (let i = 0; i < 4 && s.screen !== 'title'; i++) {
    if (s.screen === 'win') {
      s = await clickExpect(page, 568, 68, (x) => x.screen === 'levels', 15000, 'win -> levels');
      if (s.screen !== 'levels') {
        s = await clickExpect(page, 568, 153, (x) => x.screen === 'levels', 15000, 'win12 -> levels');
      }
      if (s.screen === 'levels') {
        s = await clickExpect(page, 568, 70, (x) => x.screen === 'title', 15000, 'levels -> title');
      }
    } else if (s.screen === 'lose') {
      s = await clickExpect(page, 568, 160, (x) => x.screen === 'levels', 15000, 'lose -> levels');
      if (s.screen === 'levels') {
        s = await clickExpect(page, 568, 70, (x) => x.screen === 'title', 15000, 'levels -> title');
      }
    } else if (s.screen === 'play') {
      s = await clickExpect(page, 1080, 612, (x) => x.screen === 'title', 15000, 'play -> title');
    } else if (s.screen === 'levels') {
      s = await clickExpect(page, 568, 70, (x) => x.screen === 'title', 15000, 'levels -> title');
    } else {
      break;
    }
    s = await state(page);
  }
  return s;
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
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => { if (!e.message.includes('browsingTopics')) errors.push('PAGEERROR: ' + e.message); });
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const t = m.text();
      if (!/Failed to load resource/.test(t)) errors.push('CONSOLE: ' + t.slice(0, 200));
    }
  });
  await page.goto(url, { waitUntil: 'load' });
  await sleep(2000);
  await page.evaluate(() => {
    if (location.protocol !== 'file:') return;
    const w = document.getElementById('running-from-file-warning');
    if (w) w.style.display = 'none';
    EngineLoader.load('canvas', 'BorrowedScale');
  });
  await sleep(9000);
  let s = await state(page);
  log('boot screen=' + s.screen);
  if (s.screen !== 'title') { log('FAIL boot not title'); process.exit(2); }

  // U unlock all, A bot on.
  s = await tapKeyExpect(page, 'u', (x) => x.screen === 'title', 5000, 'U unlock', true);
  s = await tapKeyExpect(page, 'a', (x) => x.auto === '1', 30000, 'bot on', true);
  log('bot auto=' + s.auto);

  for (let n = 1; n <= 12; n++) {
    const t0 = Date.now();
    // Make sure the bot is on before each level.
    s = await state(page);
    if (s.auto !== '1') {
      s = await tapKeyExpect(page, 'a', (x) => x.auto === '1', 30000, 'bot on L' + n, true);
    }
    if (s.screen !== 'title') { s = await backToTitle(page); }
    s = await clickExpect(page, 400, 228, (x) => x.screen === 'levels', 15000, 'open levels L' + n);
    if (s.screen !== 'levels') {
      results.push({ level: n, ok: false, detail: 'levels screen did not open: ' + JSON.stringify(s) });
      log('FAIL L' + n + ' levels screen did not open');
      continue;
    }
    // Settle before the tile click: the first sweep run (no settle, single
    // click) went 0/12 with every tile click lost, while the probe with a
    // 3s settle started L1 on the first click. Headless input is polled
    // once per engine frame at a few FPS, and a click fired immediately
    // after the levels report lands in the same dead phase every time;
    // the sleep breaks the phase lock. Retries via clickExpect too.
    await sleep(3000);
    const xy = levelXY(n);
    s = await clickExpect(page, xy[0], xy[1],
      (x) => x.screen === 'play' && parseInt(x.level || '0') === n,
      30000, 'level ' + n + ' starts');
    if (s.screen !== 'play' || parseInt(s.level || '0') !== n) {
      results.push({ level: n, ok: false, detail: 'level did not start: ' + JSON.stringify(s) });
      log('FAIL L' + n + ' did not start: ' + JSON.stringify(s));
      s = await backToTitle(page);
      continue;
    }
    const bags = s.bags, t1 = s.target1, t2 = s.target2, sealed = s.sealed;
    s = await waitState(page, (x) => x.screen === 'win' || x.screen === 'lose',
      420000, 'autoplay finishes level ' + n, true);
    const secs = Math.round((Date.now() - t0) / 1000);
    const ok = s.screen === 'win';
    results.push({ level: n, ok, screen: s.screen, score: s.score, weighs: s.weighs,
      wrong: s.wrong, bags, target1: t1, target2: t2, sealed, seconds: secs });
    log((ok ? 'WIN ' : 'LOSE') + ' L' + n + ' score=' + s.score + ' weighs=' + s.weighs +
      ' wrong=' + s.wrong + ' bags=' + bags + ' t1=' + t1 + ' t2=' + t2 + ' sealed=' + sealed +
      ' ' + secs + 's');
    if (ok) await page.screenshot({ path: path.join(OUT, 'sweep-L' + n + '-win.png') });
    s = await backToTitle(page);
    if (s.screen !== 'title') {
      log('WARN backToTitle failed after L' + n + ': ' + JSON.stringify(s));
    }
  }
  const wins = results.filter((r) => r.ok).length;
  log('\nSWEEP: ' + wins + '/12 levels won by autoplay');
  if (errors.length) log('page/console errors: ' + errors.slice(0, 5).join(' | '));
  fs.writeFileSync(path.join(OUT, 'sweep_results.json'), JSON.stringify(results, null, 2));
  await browser.close();
  process.exit(wins === 12 ? 0 : 1);
})().catch((e) => { console.error('SWEEP CRASH:', e); process.exit(2); });
