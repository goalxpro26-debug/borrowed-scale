// Borrowed Scale — probe the sweep's level-tile clicks (0/12 sweep FAIL).
// Boots the GamePix build, U-unlocks, opens LEVELS, screenshots the grid,
// then clicks tile 1 with retries, logging state + screenshots at each step.
const { chromium } = require('/home/hatch/workspace/tools/pw-shot/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');

const OUT = __dirname;
const W = 1136, H = 640;
const url = 'file:///home/hatch/workspace/defold/projects/borrowed-scale/dist/html5/Borrowed%20Scale/index.html';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  await sleep(holdMs || 250);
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
  if (!quiet) console.log('TIMEOUT waiting for:', label, JSON.stringify(s));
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
  page.on('pageerror', (e) => { if (!e.message.includes('browsingTopics')) console.log('PAGEERROR:', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE-ERR:', m.text().slice(0, 200)); });

  await page.goto(url, { waitUntil: 'load' });
  await sleep(2000);
  await page.evaluate(() => {
    const w = document.getElementById('running-from-file-warning');
    if (w) w.style.display = 'none';
    EngineLoader.load('canvas', 'BorrowedScale');
  });
  await sleep(9000);
  let s = await waitState(page, (x) => x.screen === 'title', 30000, 'title', true);
  console.log('boot:', JSON.stringify(s));
  s = await tapKeyExpect(page, 'u', (x) => x.screen === 'title', 5000, 'U unlock', true);
  console.log('after U:', JSON.stringify(s));
  s = await tapKeyExpect(page, 'a', (x) => x.auto === '1', 30000, 'bot on', true);
  console.log('after A: auto=' + s.auto);
  s = await clickExpect(page, 400, 228, (x) => x.screen === 'levels', 15000, 'open levels');
  console.log('levels screen:', s.screen, 'level=' + s.level);
  await sleep(3000); // let the grid settle fully
  await page.screenshot({ path: path.join(OUT, 'probe-levels.png') });
  console.log('saved probe-levels.png');
  // Tile 1, single click first (sweep behaviour).
  await guiClick(page, 218, 460);
  s = await waitState(page, (x) => x.screen === 'play' && x.level === '1', 20000, 'tile1 single', true);
  console.log('after single tile-1 click:', JSON.stringify(s));
  await page.screenshot({ path: path.join(OUT, 'probe-after-tile1.png') });
  if (s.screen !== 'play') {
    // Retry with clickExpect (3 held clicks).
    s = await clickExpect(page, 218, 460, (x) => x.screen === 'play' && x.level === '1', 30000, 'tile1 retry');
    console.log('after tile-1 clickExpect:', JSON.stringify(s));
    await page.screenshot({ path: path.join(OUT, 'probe-after-retry.png') });
  }
  if (s.screen === 'play') {
    console.log('PROBE: tile click WORKS, level=' + s.level + ' mission=' + s.mission);
  } else {
    console.log('PROBE: tile click FAILS, screen=' + s.screen);
  }
  await browser.close();
  process.exit(0);
})().catch((e) => { console.error('PROBE CRASH:', e); process.exit(2); });
