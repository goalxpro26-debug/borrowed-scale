// Borrowed Scale — targeted probe for the run-1 "hold overshoots" FAIL.
// Boots the GamePix build, waits for a valid title state (also probes the
// run-1 title-read timing flake), PLAYs through the pre-roll ad, then
// replicates the overshoot setup: weigh + load bags 1..5 in order with
// 250ms key holds (tapKeyExpect-style) until the hold exceeds the target.
// Usage: node probe_overshoot.js
const { chromium } = require('/home/hatch/workspace/tools/pw-shot/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');

const OUT = __dirname;
const W = 1136, H = 640;
const url = 'file:///home/hatch/workspace/defold/projects/borrowed-scale/dist/html5/Borrowed%20Scale/index.html';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function heldKey(page, key, holdMs) {
  await page.keyboard.down(key);
  await sleep(holdMs || 250);
  await page.keyboard.up(key);
  await sleep(300);
}
async function guiClick(page, x, y, holdMs) {
  await page.mouse.move(x, H - y);
  await page.mouse.down();
  await sleep(holdMs || 800);
  await page.mouse.up();
  await sleep(400);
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
  if (!quiet) console.log('TIMEOUT waiting for:', label, JSON.stringify(s));
  return s;
}
async function gpxFlag(page, name) {
  try { return await page.evaluate((n) => (window[n] ? 1 : 0), name); }
  catch (e) { return 0; }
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
      '--proxy-bypass-list=127.0.0.1,localhost',
      '--ignore-certificate-errors'],
  });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => { if (!e.message.includes('browsingTopics')) errors.push('PAGEERROR: ' + e.message); });
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('CONSOLE: ' + m.text().slice(0, 200)); });

  await page.goto(url, { waitUntil: 'load' });
  await sleep(2000);
  await page.evaluate(() => {
    const w = document.getElementById('running-from-file-warning');
    if (w) w.style.display = 'none';
    EngineLoader.load('canvas', 'BorrowedScale');
  });
  await sleep(9000);
  // PROBE 1: does a valid title state arrive with a state-driven wait?
  let s = await waitState(page, (x) => x.screen === 'title', 30000, 'title state', true);
  console.log('PROBE title state:', s.screen === 'title' ? 'PASS' : 'FAIL', JSON.stringify(s));
  await guiClick(page, 568, 330); // PLAY
  s = await waitState(page, (x) => x.screen === 'play', 15000, 'PLAY starts L1', true);
  console.log('PLAY starts L1:', s.screen === 'play' ? 'PASS' : 'FAIL', 'target1=' + s.target1);
  // Let the pre-roll ad run its course (pause -> resume).
  const t0 = Date.now();
  let sawPause = false;
  while (Date.now() - t0 < 20000) {
    const p = await gpxFlag(page, '__gpx_paused');
    if (p === 1) sawPause = true;
    if (sawPause && p === 0) break;
    if (!sawPause && Date.now() - t0 > 4000) break;
    await sleep(250);
  }
  console.log('pre-roll observed: sawPause=' + sawPause + ' pausedNow=' + (await gpxFlag(page, '__gpx_paused')));
  // PROBE 2: overshoot setup with 250ms holds, verbose per-step logging.
  s = await state(page);
  console.log('start: hold1=' + s.hold1 + ' target1=' + s.target1 + ' loaded=' + s.loaded + ' weighs=' + s.weighs);
  for (let i = 1; i <= 5 && parseInt(s.hold1 || '0') <= parseInt(s.target1 || '0'); i++) {
    await heldKey(page, String(i), 250);
    let w0 = parseInt((await state(page)).weighs || '0');
    for (let t = 0; t < 2; t++) {
      await heldKey(page, 'w', 250);
      const s2 = await waitState(page, (x) => parseInt(x.weighs || '0') > w0, 12000, 'weigh bag ' + i, true);
      if (parseInt(s2.weighs || '0') > w0) break;
      w0 = parseInt(s2.weighs || '0');
    }
    let l0 = parseInt((await state(page)).loaded || '0');
    for (let t = 0; t < 3; t++) {
      await heldKey(page, 'l', 250);
      const s2 = await waitState(page, (x) => parseInt(x.loaded || '0') > l0, 15000, 'load bag ' + i, true);
      if (parseInt(s2.loaded || '0') > l0) break;
    }
    s = await waitState(page, (x) => parseInt(x.hold1 || '0') > parseInt(x.target1 || '0') || parseInt(x.loaded || '0') >= 5, 20000, 'hold grows', true);
    console.log('after bag ' + i + ': hold1=' + s.hold1 + ' target1=' + s.target1 + ' loaded=' + s.loaded + ' weighs=' + s.weighs + ' revealed=' + s.revealed);
  }
  s = await state(page);
  const over = parseInt(s.hold1 || '0') > parseInt(s.target1 || '0');
  console.log('PROBE overshoot:', over ? 'PASS' : 'FAIL', 'hold1=' + s.hold1 + ' target1=' + s.target1 + ' loaded=' + s.loaded);
  if (errors.length) console.log('errors: ' + errors.slice(0, 5).join(' | '));
  await browser.close();
  process.exit(over && s.screen !== undefined ? 0 : 1);
})().catch((e) => { console.error('PROBE CRASH:', e); process.exit(2); });
