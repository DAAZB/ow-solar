#!/usr/bin/env node
'use strict';

// Self-contained Playwright regression runner for the ow-solar site.
// - serves site/ from a tiny static HTTP server on an ephemeral loopback port
// - launches headless Chromium (bundled, PLAYWRIGHT_CHANNEL or msedge/chrome fallbacks)
// - runs the regression sections in order and prints a PASS/FAIL summary
// - `--smoke` runs only the CI smoke set (A, B, I, K); default is the full A–T suite
// - exits non-zero on failure and always closes the browser and server
// - never writes screenshots or report artifacts

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const SITE_ROOT = path.resolve(__dirname, '..', 'site');
const LAUNCH_ARGS = ['--enable-unsafe-swiftshader'];
const HARD_TIMEOUT_MS = Number(process.env.OW_TEST_TIMEOUT || 1800000);
const SMOKE = process.argv.includes('--smoke');
const SMOKE_STEPS = new Set(['A', 'B', 'I', 'K']);
const ONLY = (process.env.OW_ONLY || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
const enabled = letter => ONLY.length ? ONLY.includes(letter) : (!SMOKE || SMOKE_STEPS.has(letter));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

const LOCAL_ASSETS = [
  '/', '/map.css', '/js/sky.js', '/js/astronomy.js', '/js/geometry.js', '/js/proxies.js',
  '/js/mesh.js', '/js/cycle.js', '/js/supernova.js', '/js/passage.js', '/js/render3d.js',
  '/js/effects.js', '/js/map.js', '/js/score.js', '/js/music.js', '/js/finale.js',
  '/js/signalscope.js', '/js/controls.js',
];
const SCRIPT_ORDER = [
  'js/sky.js', 'js/astronomy.js', 'js/geometry.js', 'js/proxies.js', 'js/mesh.js', 'js/cycle.js',
  'js/supernova.js', 'js/passage.js', 'js/render3d.js', 'js/effects.js', 'js/map.js', 'js/score.js',
  'js/music.js', 'js/finale.js', 'js/signalscope.js', 'js/controls.js',
];

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      const method = request.method || 'GET';
      if (method !== 'GET' && method !== 'HEAD') {
        response.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
        response.end('Method Not Allowed');
        return;
      }
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
      } catch (error) {
        response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Bad Request');
        return;
      }
      // Keep the browser console clean: a missing favicon would log a 404 error.
      if (pathname === '/favicon.ico') {
        response.writeHead(204);
        response.end();
        return;
      }
      let relative = pathname;
      if (relative.endsWith('/')) relative += 'index.html';
      const file = path.resolve(SITE_ROOT, '.' + relative);
      if (file !== SITE_ROOT && !file.startsWith(SITE_ROOT + path.sep)) {
        response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Forbidden');
        return;
      }
      fs.stat(file, (error, stat) => {
        if (error || !stat.isFile()) {
          response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
          response.end('Not Found');
          return;
        }
        response.writeHead(200, {
          'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
          'Content-Length': stat.size,
          'Cache-Control': 'no-store',
        });
        if (method === 'HEAD') {
          response.end();
          return;
        }
        const stream = fs.createReadStream(file);
        stream.on('error', () => response.destroy());
        stream.pipe(response);
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, port: address.port, base: 'http://127.0.0.1:' + address.port });
    });
  });
}

function closeServer(server) {
  return new Promise(resolve => {
    server.close(() => resolve());
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
  });
}

async function launchBrowser() {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch (error) {
    throw new Error('缺少 playwright 依赖，请先在仓库根目录执行 npm install（以及 npx playwright install chromium）。');
  }
  const preferred = (process.env.PLAYWRIGHT_CHANNEL || '').trim();
  const candidates = preferred
    ? [{ channel: preferred === 'chromium' ? null : preferred }]
    : [{ channel: null }, { channel: 'msedge' }, { channel: 'chrome' }];
  const failures = [];
  for (const candidate of candidates) {
    const label = candidate.channel || 'chromium';
    const options = { headless: true, args: LAUNCH_ARGS };
    if (candidate.channel) options.channel = candidate.channel;
    try {
      const browser = await chromium.launch(options);
      return { browser, label };
    } catch (error) {
      failures.push(label + ': ' + String((error && error.message) || error).split('\n')[0]);
    }
  }
  throw new Error('无法启动浏览器（已尝试 ' + candidates.map(c => c.channel || 'chromium').join('、') + '）：' + failures.join(' | '));
}

async function openPage(browser, options = {}) {
  // Keep the desktop layout at 1440x840 but render at 0.5x DPR: software WebGL in
  // CI is otherwise slow enough for per-frame polling to exceed short timeouts.
  // The passage check opts into DPR 1 because its pixel thresholds mirror the
  // full-resolution timeline frames.
  const context = await browser.newContext({ viewport: { width: 1440, height: 840 }, deviceScaleFactor: options.deviceScaleFactor || 0.5, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  page.setDefaultNavigationTimeout(60000);
  const waitForFunction = page.waitForFunction.bind(page);
  page.waitForFunction = (fn, arg, options) => waitForFunction(fn, arg, { polling: 100, timeout: 300000, ...(options || {}) });
  const state = { pageerrors: [], consoleErrors: [], requests: [], badResponses: [], failed: [] };
  page.on('pageerror', error => state.pageerrors.push(String((error && error.message) || error)));
  page.on('console', message => {
    if (message.type() === 'error') state.consoleErrors.push(message.text());
  });
  page.on('request', request => state.requests.push(request.url()));
  page.on('response', response => {
    if (response.status() >= 400) state.badResponses.push(response.status() + ' ' + response.url());
  });
  page.on('requestfailed', request => state.failed.push(request.url() + ' ' + ((request.failure() && request.failure().errorText) || '')));
  return { context, page, state };
}

function requestedPaths(state) {
  return state.requests.map(url => {
    try { return new URL(url).pathname; } catch (error) { return url; }
  });
}

function expectRequested(state, paths) {
  const requested = requestedPaths(state);
  for (const expected of paths) {
    assert(requested.includes(expected), '缺少资源请求 ' + expected + '；实际请求：' + [...new Set(requested)].join(', '));
  }
}

function assertClean(state, origin) {
  assert.deepEqual(state.pageerrors, [], 'pageerror: ' + state.pageerrors.join(' | '));
  assert.deepEqual(state.consoleErrors, [], 'console error: ' + state.consoleErrors.join(' | '));
  assert.deepEqual(state.badResponses, [], 'HTTP 错误响应: ' + state.badResponses.join(' | '));
  assert.deepEqual(state.failed, [], '请求失败: ' + state.failed.join(' | '));
  for (const url of state.requests) {
    assert(url === origin || url.startsWith(origin + '/'), '出现非同源请求: ' + url);
  }
}

// Camera and view smoothing run per animation frame, which is slow on software
// WebGL in CI. Jump straight to the target state, then wait for the one frame
// that draws it; all assertions still check the real rendered result.
async function converge(page, focus) {
  await page.waitForFunction(() => typeof layout === 'function' && typeof positionCamera === 'function' && typeof frozenKey !== 'undefined', null, { timeout: 30000 });
  await page.evaluate(() => {
    layout();
    positionCamera();
    Object.assign(view, goal);
    blend = sim.focus ? 1 : 0;
    frozenKey = '';
  });
  await page.waitForFunction(expected => {
    if (!frozenKey) return false;
    return frozenKey.split('|')[2] === (expected || '');
  }, focus || null, { timeout: 30000 });
}

async function settle(page, focus) {
  await converge(page, focus);
}

async function ready(page) {
  await page.waitForFunction(() => {
    if (typeof scene3D === 'undefined' || typeof frozenKey === 'undefined' || typeof sim === 'undefined') return false;
    if (document.querySelectorAll('#entries button').length !== 14) return false;
    return sim.paused === true;
  }, null, { timeout: 30000 });
  await converge(page, null);
}

async function resetState(page, options = {}) {
  const t = options.t === undefined ? 0 : options.t;
  const moon = options.moon === undefined ? 3 : options.moon;
  const waitForSettle = options.settle !== false;
  const state = await page.evaluate(args => {
    sim.paused = true;
    sim.t = 0; // leaving the finale lets the toolbar ensemble switch off cleanly
    if (signalscope.active) signalscope.toggle();
    if ($('ensemble').getAttribute('aria-pressed') === 'true') signalscope.toggleEnsemble();
    if (!soundOn) setSound(true);
    holdPhoto(false);
    for (const [key, value] of Object.entries({
      language: 'zh-CN', labels: true, orbits: true, poles: false, focusFront: false, realScale: false,
      orbitFocus: true, inverted: true, autoHide: false, hideMarks: false, light: 80, level: 30, scopeLevel: 30,
    })) setOption(key, value);
    const range = $('cloudRange');
    range.value = '0';
    $('cloudValue').value = '0%';
    range.setAttribute('aria-valuetext', '0%');
    sim.transparency = 0;
    setSpeed(1);
    reset();
    sim.t = args[0];
    sim.moon = args[1];
    pauseState();
    Object.assign(view, goal);
    layout();
    positionCamera();
    blend = sim.focus ? 1 : 0;
    frozenKey = '';
    return { focus: sim.focus, detailHidden: $('detail').hidden };
  }, [t, moon]);
  assert.deepEqual(state, { focus: null, detailHidden: true }, '重置后应回到总览');
  if (!waitForSettle) return;
  await page.waitForFunction(time => {
    if (!frozenKey) return false;
    const key = frozenKey.split('|');
    return key[0] === String(time) && key[2] === '';
  }, t, { timeout: 30000 });
}

// bd6c1cd close-up pose: same ordering as the upstream camera check so the
// perspective camera, inspect offsets and orbit-relative rotation settle.
async function poseAt(page, id, time = 0, yaw = 0, pitch = 0, zoom = 1) {
  await resetState(page, { t: time, settle: false });
  await page.evaluate(args => {
    const [id, yaw, pitch, zoom] = args;
    if (id) {
      focusBody(id);
      Object.assign(inspect, { yaw, pitch, zoom });
      blend = 1;
      layout(); positionCamera();
    }
    Object.assign(view, goal);
    layout(); positionCamera();
    frozenKey = '';
  }, [id, yaw, pitch, zoom]);
  await page.waitForFunction(expected => {
    if (!frozenKey) return false;
    return frozenKey.split('|')[2] === (expected || '');
  }, id || null, { timeout: 30000 });
}

// One front and one rear chord of the same sphere: the rear one stays hidden
// at the centre and is visible outside the silhouette. Ported from camera.js.
async function orbitDepthSamples(page) {
  return page.evaluate(() => {
    const c = surface(240), view = { cx: 120, cy: 120, invF: 0, depthRate: .001 };
    scene3D.begin(c, 240, 240, 1, 0, null, view);
    scene3D.draw('sun', 120, 120, 70);
    for (const [y, z] of [[100, 100], [140, -100]]) scene3D.track({ x: 0, y, z }, { x: 240, y, z }, '#00ffff', 5, 1, 0, 0, 240);
    scene3D.flushTracks(); scene3D.end();
    return [scene3D.accelerated, ...[[120, 100], [120, 140], [10, 140]].map(([x, y]) => {
      const [r, g, b] = c.getImageData(x, y, 1, 1).data;
      return r < 10 && g > 240 && b > 240;
    })];
  });
}

// Project the deep-space satellite onto the Sun from behind and in front.
// A second draw without its navigation light isolates the beacon's pixels.
// Ported from deep.js checkBeacon; leaves the map for the next resetState.
async function beaconChanges(page) {
  return page.evaluate(() => {
    reset(); sim.paused = true; sim.t = 0;
    options.realScale = true; options.orbits = false; options.labels = true;
    Object.assign(view, goal); blend = 0; returning = tracked = null;
    const [x, h, z] = deepPosition(0), lon = Math.atan2(-z, x) + mapAngle, lat = Math.atan2(h, hypot(x, z));
    return [-1, 1].map(side => {
      view.yaw = side * Math.PI / 2 - lon;
      view.pitch = side * lat - Math.asin(base);
      layout(); positionCamera();
      const { sun, deep } = byId;
      if (hypot(sun.sx - deep.sx, sun.sy - deep.sy) > .01 || side * deep.depth <= 0) throw Error('Bad occultation geometry');
      const pixels = () => ctx.getImageData(sun.sx * dpr - 12, sun.sy * dpr - 12, 24, 24).data;
      draw(0);
      if (names.get('deep').hidden !== (side < 0)) throw Error('Satellite label depth mismatch');
      const lit = pixels(), saved = navigationLight;
      try { navigationLight = () => {}; draw(0); } finally { navigationLight = saved; }
      const dark = pixels();
      return lit.reduce((sum, v, i) => sum + Math.abs(v - dark[i]), 0);
    });
  });
}

function assertBeacon(changes) {
  assert.equal(changes[0], 0, '卫星在太阳后方时信标不应透出: ' + JSON.stringify(changes));
  assert(changes[1] > 100, '卫星在太阳前方时信标应可见: ' + JSON.stringify(changes));
}

async function focusFromAtlas(page, text) {
  const alreadyOpen = await page.evaluate(() => document.getElementById('catalog').hidden === false);
  if (!alreadyOpen) await page.click('#atlas');
  await page.locator('#entries button').filter({ hasText: text }).click();
}

async function assertTracked(page, id) {
  const offset = await page.evaluate(bodyId => {
    const b = byId[bodyId];
    return b ? [b.sx - innerWidth * .385, b.sy - innerHeight * .5] : null;
  }, id);
  assert(offset, '找不到天体 ' + id);
  assert(Math.abs(offset[0]) < .1 && Math.abs(offset[1]) < .1, id + ' 未居中: ' + offset.join(', '));
}

async function safeSpacePoint(page) {
  const point = await page.evaluate(() => {
    for (let y = 140; y < innerHeight - 140; y += 16) {
      for (let x = 150; x < innerWidth * .58; x += 16) {
        const node = document.elementFromPoint(x, y);
        if (node && node.id === 'space') return { x, y };
      }
    }
    return null;
  });
  assert(point, '找不到可拖动星图的空白区域');
  return point;
}

// A blank overview spot with enough room above/right to drag beyond the pole
// without starting on a name label or HUD button.
async function overviewBlankPoint(page) {
  const point = await page.evaluate(() => {
    for (let y = Math.round(H * .85); y >= Math.round(H * .72); y -= 8) {
      for (let x = Math.round(W * .12); x <= Math.round(W * .45); x += 16) {
        const node = document.elementFromPoint(x, y);
        if (node && node.id === 'space') return { x, y };
      }
    }
    return null;
  });
  assert(point, '找不到可拖动越极的星图空白区域');
  return point;
}

async function setMoon(page, moon) {
  await page.evaluate(value => { sim.moon = value; }, moon);
  await page.waitForFunction(value => {
    if (!frozenKey) return false;
    const key = frozenKey.split('|');
    return key[2] === '' && key[9] === String(value);
  }, moon, { timeout: 30000 });
}

// Probe close-up glow: 12 orientations on a 360x280 canvas, counting scattered
// violet pixels. Mirrors the upstream glow check without writing screenshots.
async function scoutGlowCounts(page) {
  return page.evaluate(() => {
    sim.paused = true;
    pauseState();
    const c = surface(360, 280);
    const counts = [];
    for (let i = 0; i < 12; i++) {
      c.clearRect(0, 0, 360, 280);
      scene3D.begin(c, 360, 280, 1, 0);
      scene3D.draw('scout', 180, 140, 134, Math.PI - [.35, .52, .68, .84][i % 4], [-.47, .04, .46][Math.floor(i / 4)], .05, [.47, .62, .63]);
      scene3D.end();
      const pixels = c.getImageData(0, 0, 360, 280).data;
      let n = 0;
      for (let j = 0; j < pixels.length; j += 4) {
        if (pixels[j + 3] > 5 && pixels[j + 3] < 250 && pixels[j + 2] > pixels[j + 1] + 50 && pixels[j] > pixels[j + 1] + 8) n++;
      }
      counts.push(n);
    }
    return counts;
  });
}

// Sand stream depth: compare the same twin surface with and without the
// stream. At these two inclinations sand must cover pixels on the far twin
// only. Ported from the upstream sand check; runs for WebGL and fallback.
async function sandDepthSamples(page) {
  return page.evaluate(() => {
    setOption('realScale', true);
    sim.paused = true; sim.t = 330; sim.focus = 'twins'; blend = 1;
    inspect.yaw = 0;
    const c = surface(720, 480);
    const samples = [];
    for (const angle of [-.88, .88]) {
      view.yaw = angle - orbitalAngle(satellites.twins);
      inspect.pitch = -Math.asin(base);
      layout();
      const b = byId.twins;
      scale = metresPerUnit * .8; originX = 360 - b.x * scale; originY = 240 - b.y * scale;
      b.sx = 360; b.sy = 240;
      for (const a of [b.ash, b.ember]) {
        a.sx = originX + a.x * scale; a.sy = originY + a.y * scale; a.sr = a.r * scale;
      }
      const render = () => {
        c.clearRect(0, 0, 720, 480);
        scene3D.begin(c, 720, 480, 1, sim.t, focusRotation);
        drawModel(b, 1); scene3D.end();
        return c.getImageData(0, 0, 720, 480).data;
      };
      const sand = render(), start = schedule.sandStart;
      schedule.sandStart = 400;
      const bare = render();
      schedule.sandStart = start;
      samples.push(twinOrder(b).map(a => {
        let changed = 0;
        for (let y = 210; y < 270; y++) for (let x = 0; x < 720; x++) {
          const i = (y * 720 + x) * 4;
          if (hypot(x - a.sx, y - a.sy) < a.sr * .75 && bare[i + 3] === 255 && abs(bare[i + 1] - sand[i + 1]) > 3) changed++;
        }
        return changed;
      }));
    }
    return { samples, accelerated: scene3D.accelerated };
  });
}

function assertSandDepth(result) {
  for (const [near, far] of result.samples) {
    assert(far > 100 && near < far * .05, '沙柱应遮住远星而非近星: ' + JSON.stringify(result.samples));
  }
}

async function main() {
  const results = [];
  let serverInfo = null;
  let browser = null;
  let hardTimer = null;
  let launchError = null;

  const step = async (name, fn) => {
    const started = Date.now();
    try {
      await fn();
      const ms = Date.now() - started;
      results.push({ name, ok: true, ms });
      console.log('PASS  ' + name + '  (' + ms + ' ms)');
    } catch (error) {
      const ms = Date.now() - started;
      const message = String((error && error.message) || error);
      results.push({ name, ok: false, ms, error: message });
      console.log('FAIL  ' + name + '  (' + ms + ' ms)');
      console.log('      ' + message.split('\n')[0]);
      if (process.env.DEBUG) console.error(error && error.stack ? error.stack : error);
    }
  };

  try {
    serverInfo = await startServer();
    console.log('静态服务: ' + serverInfo.base + '  (root: site/)');
    try {
      const launched = await launchBrowser();
      browser = launched.browser;
      console.log('浏览器: ' + launched.label + ' (headless)');
    } catch (error) {
      launchError = error;
      const message = String((error && error.message) || error);
      results.push({ name: '启动 Chromium', ok: false, ms: 0, error: message });
      console.log('FAIL  启动 Chromium');
      console.log('      ' + message.split('\n')[0]);
    }

    if (browser) {
      hardTimer = setTimeout(() => {
        console.error('FAIL: 测试运行超过 ' + HARD_TIMEOUT_MS + ' ms，强制终止（可用 OW_TEST_TIMEOUT 调整）。');
        process.exit(1);
      }, HARD_TIMEOUT_MS);
      if (typeof hardTimer.unref === 'function') hardTimer.unref();
      const base = serverInfo.base;
      console.log('测试范围: ' + (ONLY.length ? '仅 ' + ONLY.join('、') + '（OW_ONLY）' : SMOKE ? '精简 smoke（A、B、I、K）' : '完整（A–T）'));

      const local = await openPage(browser);
      try {
        const page = local.page;
        const state = local.state;

        // OW_ONLY subsets such as F,H,J still need the shared local page loaded.
        if (!enabled('A')) {
          await page.goto(base + '/', { waitUntil: 'load' });
          await ready(page);
        }

        if (enabled('A')) await step('A. 站点入口：同源、无错误、proxyData 15 项、WebGL、16 脚本顺序、无桌面宿主残留与 c12dfca/f4758e9 默认值、14 项目录与发现标记 DOM', async () => {
          await page.goto(base + '/', { waitUntil: 'load' });
          await ready(page);
          assert.equal(await page.evaluate(() => typeof proxyData), 'object');
          assert.equal(await page.evaluate(() => Object.keys(proxyData).length), 15);
          assert.equal(await page.evaluate(() => Object.keys(proxyData).includes('scout')), true);
          assert.equal(await page.evaluate(() => models.deep.length > 0), true);
          assert.equal(await page.evaluate(() => scene3D.accelerated), true);
          assert.equal(await page.evaluate(() => document.getElementById('entries').children.length), 14, '陌生者号未发现前目录只有 14 项');
          assert.equal(await page.evaluate(() => document.querySelectorAll('#entries button').length), 14);
          assert.equal(await page.locator('#entries [data-id="stranger"]').count(), 0, '未发现时目录不含陌生者号');
          assert.equal(await page.evaluate(() => typeof desktop === 'undefined' && !('sleeping' in sim)), true);
          assert.equal(await page.evaluate(() => sim.paused), true);
          assert.equal(await page.evaluate(() => options.realScale && $('realScale').checked), true);
          assert.equal(await page.evaluate(() => $('scaleNote').textContent), '按米制比例显示 · 投影中可能互相遮挡');
          assert.equal(await page.evaluate(() => byId.timber.track === orbits.timber.r / metresPerUnit), true);
          assert.deepEqual(await page.evaluate(() => ({
            language: options.language, htmlLang: document.documentElement.lang,
            picker: $('language').value, poles: options.poles, polesChecked: $('poles').checked,
            focusFront: options.focusFront, focusFrontChecked: $('focusFront').checked,
            autoHide: options.autoHide, autoHideChecked: $('autoHide').checked,
            level: options.level, scopeLevel: options.scopeLevel, scopeLevelValue: $('scopeLevel').value,
            soundOn, soundPressed: $('sound').getAttribute('aria-pressed'), soundLabel: $('sound').getAttribute('aria-label'),
            scopePressed: $('scope').getAttribute('aria-pressed'), ensemblePressed: $('ensemble').getAttribute('aria-pressed'),
            receiverHidden: $('receiver').hidden, identified: $('identified').textContent,
            waveform: $('waveform').tagName + ':' + $('waveform').width + 'x' + $('waveform').height,
            ensembleText: $('ensemble').querySelector('span').textContent,
            hideMarks: options.hideMarks, hideMarksChecked: $('hideMarks').checked,
            hideMarksOption: 'hideMarks' in options, ensembleHidden: $('ensemble').hidden,
            signalCount: document.querySelectorAll('#signal').length,
            signalHintHidden: $('signalHint').hidden,
            signalHintText: $('signalHint').textContent,
            signalHintTag: $('signalHint').tagName,
            signalHintRole: $('signalHint').getAttribute('role'),
            signalHintOnclick: $('signalHint').onclick === null,
            signalHintControls: $('signalHint').querySelectorAll('button,kbd,svg').length,
            signalHintPointer: getComputedStyle($('signalHint')).pointerEvents,
            echoHidden: $('echo').hidden,
            discoveries: $('discoveries').children.length,
            signalList: $('signalList').children.length,
            secretMarks: $('discoveries').querySelectorAll('.voice.secret').length,
            secretHidden: [...$('discoveries').querySelectorAll('.voice.secret')].filter(node => node.hidden).length,
            secretText: [...$('discoveries').querySelectorAll('.voice.secret')].map(node => node.textContent).join('|'),
            visibleVoices: [...$('discoveries').querySelectorAll('.voice')].filter(node => !node.hidden).length,
            foundMarks: $('signalList').querySelectorAll('.voice.found').length,
            reticleCircle: !!$('reticle').querySelector('circle'),
            reticleColor: getComputedStyle($('reticle')).color,
            resetDiscoveries: !!$('resetDiscoveries'),
            notice: !!$('notice'),
            overviewMode: typeof homeView === 'object' && typeof overview === 'object',
            towerJumpCount: document.querySelectorAll('#towerJump').length,
            eventJumpPresent: !!$('eventJump'),
            eventInfoHasTower: $('eventInfo').innerHTML.includes('towerJump'),
            followTower: 'followTower' in sim,
            markTower: typeof markTower === 'undefined',
            atlasHasDeepSignal: $('atlas').textContent.includes('深空信号'),
            anomalyLabel: names.get('stranger').textContent,
            hasLocationApi: typeof signalscope.hasLocation === 'function' && typeof signalscope.hasDiscovered === 'function',
          })), {
            language: 'zh-CN', htmlLang: 'zh-CN', picker: 'zh-CN', poles: false, polesChecked: false,
            focusFront: false, focusFrontChecked: false, autoHide: true, autoHideChecked: true,
            level: 30, scopeLevel: 30, scopeLevelValue: '30', soundOn: true, soundPressed: 'true',
            soundLabel: '关闭所有声音', scopePressed: 'false', ensemblePressed: 'false', receiverHidden: true,
            identified: '', waveform: 'CANVAS:512x96', ensembleText: 'Travelers',
            hideMarks: false, hideMarksChecked: false, hideMarksOption: true, ensembleHidden: true,
            signalCount: 0, signalHintHidden: true, signalHintText: '未识别的信号', signalHintTag: 'DIV',
            signalHintRole: 'status', signalHintOnclick: true, signalHintControls: 0, signalHintPointer: 'none',
            echoHidden: true, discoveries: 7, signalList: 7, secretMarks: 2, secretHidden: 2, secretText: '|',
            visibleVoices: 5, foundMarks: 0, reticleCircle: true, reticleColor: 'rgb(255, 255, 255)',
            resetDiscoveries: true, notice: true, overviewMode: true,
            towerJumpCount: 0, eventJumpPresent: true, eventInfoHasTower: false, followTower: false,
            markTower: true, atlasHasDeepSignal: false, anomalyLabel: '遮日异常', hasLocationApi: true,
          });
          assert.equal(await page.evaluate(() => $('scope').closest('nav') !== null && $('ensemble').closest('nav') !== null &&
            $('scopeHelp').hidden && $('scope').getAttribute('aria-keyshortcuts') === 'S' &&
            $('discoveries').children[0].dataset.id === 'ember' && $('discoveries').children[6].dataset.id === 'stranger' &&
            $('discoveries').children[6].classList.contains('secret') && $('discoveries').children[0].textContent === '切特' &&
            $('discoveries').children[5].hidden && $('discoveries').children[6].hidden &&
            $('discoveries').children[5].textContent === '' && $('discoveries').children[6].textContent === '' &&
            $('signalList').children[0].textContent === '切特' && !$('signalList').innerText.includes('???')), true);
          assert.deepEqual(await page.evaluate(() => [...document.scripts].map(script => script.getAttribute('src'))), SCRIPT_ORDER);
          assert.equal(await page.evaluate(() => Object.keys(bodiesInfo).every(id => bodiesInfo[id].length === 4 && bodiesInfo[id][1] && bodiesInfo[id][3])), true);
          assert.equal(await page.evaluate(() => twinInfo.ash.length === 4 && twinInfo.ember.length === 4 && anomaly.length === 4 && scoutInfo.length === 4), true);
          assert.equal(await page.evaluate(() => $('language').querySelectorAll('option').length), 2);
          assertClean(state, base);
          expectRequested(state, LOCAL_ASSETS);
        });

        if (enabled('B')) await step('B. 深空卫星：40.0°、真实比例读数、信标遮挡与移除异常影像快捷跳转', async () => {
          await resetState(page, { t: 0, moon: 3 });
          await focusFromAtlas(page, '深空卫星');
          await settle(page, 'deep');
          await assertTracked(page, 'deep');
          assert.equal(await page.evaluate(() => sim.focus), 'deep');
          assert.equal(await page.evaluate(() => sim.paused), true);
          assert.equal(await page.evaluate(() => focusAxes.length), 0);
          assert.equal(await page.evaluate(() => byId.deep.sr > 180), true);
          await page.evaluate(() => { sim.t = 201.279; });
          await page.waitForFunction(() => sim.focus === 'deep' && /40\.0°/.test($('eventText').textContent), null, { timeout: 30000 });
          assert.match(await page.textContent('#eventText'), /40\.0°/);
          await page.evaluate(() => setOption('realScale', true));
          await page.waitForFunction(() => sim.focus === 'deep' && $('readings').hidden === false &&
            /26,000 m/.test($('readings').textContent) && /1317\.08/.test($('readings').textContent), null, { timeout: 30000 });
          assert.match(await page.textContent('#readings'), /26,000 m/);
          assert.match(await page.textContent('#readings'), /1317\.08/);
          assert.equal(await page.evaluate(() => options.realScale), true);
          // f4758e9: the deep-space anomaly shortcut is gone; the eclipse is
          // reached directly, keeping the current time and paused state.
          assert.equal(await page.locator('#eventJump').isHidden(), true, '深空卫星不应再显示查看异常影像按钮');
          assert.equal((await page.locator('#eventInfo').innerText()).includes('查看异常影像'), false);
          assert.match(await page.textContent('#eventText'), /轨道角度/);
          await page.evaluate(() => focusBody('stranger'));
          await page.waitForFunction(() => sim.focus === 'stranger' && sim.paused === true && sim.t === 201.279 &&
            !!frozenKey && frozenKey.split('|')[2] === 'stranger', null, { timeout: 30000 });
          const jumped = await page.evaluate(() => ({ focus: sim.focus, paused: sim.paused, t: sim.t }));
          assert.equal(jumped.focus, 'stranger');
          assert.equal(jumped.paused, true);
          assert.equal(jumped.t, 201.279);
          await page.click('#reset');
          await page.waitForFunction(() => sim.focus === null && $('detail').hidden === true, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.focus), null);
          // bd6c1cd: the satellite beacon is occluded by the Sun from behind
          // and visible when it passes in front (ported from deep.js).
          await resetState(page, { t: 0 });
          assertBeacon(await beaconChanges(page));
          await resetState(page, { t: 0 });
        });

        if (enabled('C')) await step('C. 沙漏双星：目标切换、真实比例读数、环绕拖动保持相对朝向', async () => {
          await resetState(page, { t: 330, settle: false });
          await focusFromAtlas(page, '沙漏双星');
          await settle(page, 'twins');
          await assertTracked(page, 'twins');
          assert.equal(await page.evaluate(() => $('twinTarget').hidden), false);
          assert.equal(await page.evaluate(() => $('twinTarget').querySelector('input:checked').value), 'twins');
          assert.equal(await page.textContent('#detail h2'), '沙漏双星');
          assert.equal(await page.isChecked('#orbitFocus'), true);
          await page.evaluate(() => setOption('realScale', true));
          await converge(page, 'twins');
          await page.waitForFunction(() => sim.focus === 'twins' && frozenKey.split('|')[8] === 'true' &&
            /5,000 m/.test($('readings').textContent), null, { timeout: 30000 });
          assert.match(await page.textContent('#readings'), /5,000 m/);
          assert.equal(await page.evaluate(() => $('readings').hidden), false);
          await assertTracked(page, 'twins');
          const relation = () => page.evaluate(() => {
            const a = byId.ash, e = byId.ember;
            const d = [e.x - a.x, a.y - e.y, e.depth - a.depth];
            const axes = scene3D.cameraBasis(...surfaceAngles('ash'));
            const local = [0, 3, 6].map(j => d.reduce((v, k, i) => v + k * axes[j + i], 0));
            return { d, local, eye: [a.sx, a.sy], camera: !!focusRotation };
          });
          const near = (a, b) => assert(a.every((v, i) => Math.abs(v - b[i]) < .001), JSON.stringify([a, b]));
          const start = await relation();
          assert.equal(start.camera, false);
          const point = await safeSpacePoint(page);
          await page.mouse.move(point.x, point.y);
          await page.mouse.down();
          await page.mouse.move(point.x + 125, point.y + 91, { steps: 6 });
          await page.mouse.up();
          await converge(page, 'twins');
          assert.equal(await page.evaluate(() => !!focusRotation && frozenKey.endsWith('|' + inspect.yaw + '|' + inspect.pitch)), true);
          const turned = await relation();
          assert.equal(turned.camera, true);
          assert.notDeepEqual(turned.eye, start.eye);
          near(turned.local, start.local);
          const spacing = Math.hypot(...turned.d) * 38;
          assert(Math.abs(spacing - 500) < .001, '双星间距应为 500 m，实际 ' + spacing);
          await page.locator('#twinTarget input[value="ash"]').click();
          await page.waitForFunction(() => sim.focus === 'ash' &&
            $('twinTarget').querySelector('input:checked').value === 'ash' && /250 m/.test($('readings').textContent), null, { timeout: 30000 });
          assert.equal(await page.textContent('#detail h2'), '灰烬双星');
          assert.match(await page.textContent('#readings'), /250 m/);
          assert.equal(await page.evaluate(() => sim.t), 330);
          assert.equal(await page.evaluate(() => sim.paused), true);
          await page.locator('#twinTarget input[value="ember"]').click();
          await page.waitForFunction(() => sim.focus === 'ember' &&
            $('twinTarget').querySelector('input:checked').value === 'ember' && /250 m/.test($('readings').textContent), null, { timeout: 30000 });
          assert.equal(await page.textContent('#detail h2'), '余烬双星');
          assert.match(await page.textContent('#readings'), /250 m/);
          assert.equal(await page.evaluate(() => sim.t), 330);
          await page.locator('#twinTarget label').filter({ hasText: '整体' }).click();
          await page.waitForFunction(() => sim.focus === 'twins' &&
            $('twinTarget').querySelector('input:checked').value === 'twins' && /5,000 m/.test($('readings').textContent), null, { timeout: 30000 });
          assert.equal(await page.textContent('#detail h2'), '沙漏双星');
          assert.match(await page.textContent('#readings'), /5,000 m/);
          assert.equal(await page.isChecked('#orbitFocus'), true);
          // Sand stream depth: WebGL path.
          await resetState(page, { t: 330 });
          const sand = await sandDepthSamples(page);
          assert.equal(sand.accelerated, true);
          assertSandDepth(sand);
        });

        if (enabled('D')) await step('D. 深巨星云层：滑块 50/100、关闭隐藏、重开保留', async () => {
          await resetState(page, { t: 0, settle: false });
          await page.evaluate(() => focusBody('giant'));
          await page.waitForFunction(() => sim.focus === 'giant' && !$('detail').hidden && !$('atmosphere').hidden, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => scene3D.accelerated), true);
          assert.equal(await page.inputValue('#cloudRange'), '0');
          assert.equal(await page.isVisible('#cloudRange'), true);
          await page.locator('#cloudRange').fill('50');
          await page.waitForFunction(() => sim.transparency === .5 && $('cloudValue').value === '50%' &&
            $('cloudRange').getAttribute('aria-valuetext') === '50%', null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.transparency), .5);
          await page.locator('#cloudRange').fill('100');
          await page.waitForFunction(() => sim.transparency === 1 && $('cloudValue').value === '100%' &&
            $('cloudRange').getAttribute('aria-valuetext') === '100%', null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.transparency), 1);
          assert.equal(await page.evaluate(() => $('cloudRange').getAttribute('aria-valuetext')), '100%');
          await page.click('#detail .close');
          await page.waitForFunction(() => sim.focus === null && $('detail').hidden === true, null, { timeout: 30000 });
          assert.equal(await page.isVisible('#cloudRange'), false);
          await page.evaluate(() => focusBody('giant'));
          await page.waitForFunction(() => sim.focus === 'giant' && !$('detail').hidden && !$('atmosphere').hidden, null, { timeout: 30000 });
          assert.equal(await page.inputValue('#cloudRange'), '100');
          assert.equal(await page.evaluate(() => $('cloudValue').value), '100%');
          assert.equal(await page.evaluate(() => $('cloudRange').getAttribute('aria-valuetext')), '100%');
          assert.equal(await page.evaluate(() => sim.transparency), 1);
        });

        if (enabled('E')) await step('E. 轨道探测炮：探测器切换与重置', async () => {
          await resetState(page, { t: 0, settle: false });
          await page.evaluate(() => focusBody('probe'));
          await page.waitForFunction(() => sim.focus === 'probe' && !$('inspectScout').hidden && !$('detail').hidden, null, { timeout: 30000 });
          assert.equal(await page.textContent('#inspectScout'), '查看探测器');
          assert.equal(await page.evaluate(() => sim.inspectScout), false);
          assert.equal(await page.evaluate(() => sim.t), 0);
          assert.equal(await page.evaluate(() => meshLibrary.scout.vertices !== models.scout && meshLibrary.scout.indices.length === 6060 * 3), true);
          await page.click('#inspectScout');
          await page.waitForFunction(() => sim.inspectScout === true && sim.focus === 'probe' &&
            $('inspectScout').textContent === '返回轨道探测炮', null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.t), 0);
          await page.click('#inspectScout');
          await page.waitForFunction(() => sim.inspectScout === false && sim.focus === 'probe' &&
            $('inspectScout').textContent === '查看探测器', null, { timeout: 30000 });
          await page.click('#inspectScout');
          await page.waitForFunction(() => sim.inspectScout === true && sim.focus === 'probe', null, { timeout: 30000 });
          await page.click('#reset');
          await page.waitForFunction(() => sim.focus === null && sim.inspectScout === false && $('detail').hidden === true, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.inspectScout), false);
          const glow = await scoutGlowCounts(page);
          assert(glow.every(n => n > 25), 'WebGL 探测器缺少紫色光晕: ' + JSON.stringify(glow));
        });

        if (enabled('F')) await step('F. 陌生者号：阴影点击进入、遮日异常→陌生者号、靠近后进入目录、环内切换与重置（#signal 已删除）', async () => {
          await resetState(page, { t: 0, settle: false });
          assert.equal(await page.locator('#signal').count(), 0, '#signal 按钮应已删除');
          assert.equal(await page.locator('#entries button').count(), 14, '初始目录只有 14 项');
          assert.equal(await page.locator('#entries [data-id="stranger"]').count(), 0, '未发现时目录不含陌生者号');
          assert.equal(await page.evaluate(() => names.get('stranger').textContent), '遮日异常');
          // Before discovery the eclipse is entered by clicking the shadow on the Sun.
          await page.evaluate(() => {
            setOption('labels', false);
            goal.yaw = strangerYaw; goal.pitch = Math.asin(strangerTilt) - Math.asin(base);
            Object.assign(view, goal); frozenKey = '';
          });
          await page.waitForFunction(() => !sim.focus && !!frozenKey && frozenKey.split('|')[2] === '', null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => hit(byId.sun.sx, byId.sun.sy, true)), 'stranger', '日面中心应优先命中遮日阴影');
          await page.mouse.click(...await page.evaluate(() => [byId.sun.sx, byId.sun.sy]));
          await page.waitForFunction(() => sim.focus === 'stranger' && !!frozenKey && frozenKey.split('|')[2] === 'stranger', null, { timeout: 30000 });
          await page.waitForFunction(() => !$('detail').hidden && $('detail').querySelector('h2').textContent === '遮日异常' && !$('approach').hidden, null, { timeout: 30000 });
          // The eclipse sits on the Sun's map position (the old direct-button check).
          assert.equal(await page.evaluate(() => Math.hypot(byId.stranger.x, byId.stranger.y) < 1), true, '遮挡异常应落在太阳位置');
          assert.equal(await page.evaluate(() => sim.inside), false);
          assert.equal(await page.evaluate(() => sim.interior), false);
          assert.equal(await page.evaluate(() => $('interior').hidden), true);
          assert.equal(await page.evaluate(() => !signalscope.hasLocation('stranger') && !signalscope.hasDiscovered('stranger')), true);
          await page.click('#approach');
          await page.waitForFunction(() => sim.inside === true && sim.focus === 'stranger' &&
            $('approach').hidden === true && $('interior').hidden === false &&
            $('interior').textContent === '查看环内' && $('detail').querySelector('h2').textContent === '陌生者号' && !!frozenKey, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.interior), false);
          // Approaching records only the Stranger's location, never the Prisoner's music.
          assert.equal(await page.evaluate(() => localStorage.getItem('outerwilds.discoveries.locations')), 'stranger');
          assert.equal(await page.evaluate(() => localStorage.getItem('outerwilds.signalscope.discoveries')), null);
          assert.equal(await page.evaluate(() => signalscope.hasLocation('stranger') && !signalscope.hasDiscovered('stranger')), true);
          assert.equal(await page.evaluate(() => names.get('stranger').textContent), '陌生者号');
          assert.equal(await page.isVisible('#signalList [data-id="stranger"]'), false, '位置发现不应解锁幽禁者音乐标记');
          await page.click('#interior');
          await page.waitForFunction(() => sim.interior === true && sim.focus === 'stranger' && sim.inside === true &&
            $('interior').textContent === '查看外壳', null, { timeout: 30000 });
          await page.click('#interior');
          await page.waitForFunction(() => sim.interior === false && sim.focus === 'stranger' && sim.inside === true &&
            $('interior').textContent === '查看环内', null, { timeout: 30000 });
          await page.click('#reset');
          await page.waitForFunction(() => sim.focus === null && sim.inside === false && sim.interior === false &&
            $('detail').hidden === true, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.inside), false);
          // After the visit the Stranger is listed in the catalog under its real name.
          await page.click('#atlas');
          await page.waitForFunction(() => !$('catalog').hidden, null, { timeout: 30000 });
          assert.equal(await page.locator('#entries [data-id="stranger"]').count(), 1, '靠近后陌生者号应进入目录');
          assert.equal(await page.locator('#entries button').count(), 15);
          assert.equal((await page.locator('#entries [data-id="stranger"]').innerText()).trim(), '陌生者号');
          await page.click('#atlas');
          await page.waitForFunction(() => $('catalog').hidden, null, { timeout: 30000 });
        });

        if (enabled('G')) await step('G. 量子卫星：拍照/眨眼保持，收起后离开并换位', async () => {
          await resetState(page, { t: 0, moon: 3 });
          await setMoon(page, 3);
          assert.equal(await page.evaluate(() => sim.moon), 3);
          await focusFromAtlas(page, '量子卫星');
          await page.waitForFunction(() => sim.focus === 'quantum' && !$('detail').hidden && !$('quantum').hidden, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.moon), 3);
          assert.equal(await page.evaluate(() => sim.photo), false);
          assert.equal(await page.isVisible('#photo'), true);
          assert.equal(await page.isVisible('#print'), false);
          await page.click('#photo');
          await page.waitForFunction(() => sim.photo === true && $('print').hidden === false, null, { timeout: 30000 });
          await page.click('#blink');
          await page.waitForFunction(() => !$('shutter').classList.contains('shut'), null, { timeout: 30000 });
          const kept = await page.evaluate(() => ({ moon: sim.moon, photo: sim.photo, focus: sim.focus }));
          assert.equal(kept.moon, 3);
          assert.equal(kept.photo, true);
          assert.equal(kept.focus, 'quantum');
          assert.equal(await page.isVisible('#print'), true);
          await page.click('#print');
          await page.waitForFunction(() => sim.photo === false && $('print').hidden === true, null, { timeout: 30000 });
          await page.click('#blink');
          await page.waitForFunction(() => sim.focus === null && sim.moon !== 3, null, { timeout: 30000 });
          await page.waitForFunction(() => !$('shutter').classList.contains('shut'), null, { timeout: 30000 });
          const moved = await page.evaluate(() => ({ moon: sim.moon, focus: sim.focus, photo: sim.photo }));
          assert.notEqual(moved.moon, 3);
          assert.equal(moved.focus, null);
          assert.equal(moved.photo, false);
        });

        if (enabled('H')) await step('H. 控件与设置：名称/轨道/自转轴、倍率、进度、暂停、声音静音与恢复、拖动、越极旋转、缩放下限、自动隐藏、H 键与自动新循环', async () => {
          await resetState(page, { t: 0, moon: 3 });
          await page.mouse.move(2, 2);
          await page.waitForFunction(() => document.querySelectorAll('.name:not([hidden])').length > 0, null, { timeout: 30000 });
          assert((await page.locator('.name:visible').count()) > 0, '总览应显示天体名称');
          // Orbit tracks are canvas-only: compare the frozen overview frame with orbits off and on again.
          const canvasHash = () => page.evaluate(() => {
            const canvas = document.getElementById('scene');
            const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
            let hash = 2166136261;
            for (let i = 0; i < data.length; i += 4) {
              hash ^= data[i] | (data[i + 1] << 8) | (data[i + 2] << 16);
              hash = Math.imul(hash, 16777619);
            }
            return (hash >>> 0).toString(16) + ':' + data.length;
          });
          await page.waitForFunction(() => !!frozenKey && frozenKey.split('|')[0] === '0' && frozenKey.split('|')[1] === '' &&
            frozenKey.split('|')[2] === '' && frozenKey.split('|')[14] === 'true', null, { timeout: 30000 });
          const orbitsOn = await canvasHash();
          await page.click('#settings');
          await page.waitForFunction(() => !$('options').hidden, null, { timeout: 30000 });
          await page.click('#orbits');
          await page.click('#settings');
          await page.waitForFunction(() => options.orbits === false && $('options').hidden === true &&
            !!frozenKey && frozenKey.split('|')[0] === '0' && frozenKey.split('|')[1] === '' &&
            frozenKey.split('|')[2] === '' && frozenKey.split('|')[14] === 'false', null, { timeout: 30000 });
          const orbitsOff = await canvasHash();
          assert.notEqual(orbitsOff, orbitsOn, '关闭运行轨道后画面应发生变化');
          await page.click('#settings');
          await page.click('#orbits');
          await page.click('#settings');
          await page.waitForFunction(() => options.orbits === true && $('options').hidden === true &&
            !!frozenKey && frozenKey.split('|')[0] === '0' && frozenKey.split('|')[1] === '' &&
            frozenKey.split('|')[2] === '' && frozenKey.split('|')[14] === 'true', null, { timeout: 30000 });
          const orbitsOnAgain = await canvasHash();
          assert.notEqual(orbitsOnAgain, orbitsOff, '重新开启运行轨道后画面应与关闭时不同');
          await page.click('#settings');
          await page.waitForFunction(() => !$('options').hidden, null, { timeout: 30000 });
          await page.click('#labels');
          await page.click('#orbits');
          await page.click('#poles');
          await page.click('#settings');
          await page.waitForFunction(() => options.labels === false && options.orbits === false &&
            options.poles === true && $('options').hidden === true, null, { timeout: 30000 });
          const switches = await page.evaluate(() => ({ labels: $('labels').checked, orbits: $('orbits').checked, poles: $('poles').checked }));
          assert.deepEqual(switches, { labels: false, orbits: false, poles: true });
          await page.waitForFunction(() => document.querySelectorAll('.name:not([hidden])').length === 0, null, { timeout: 30000 });
          assert.equal(await page.locator('.name:visible').count(), 0);
          await focusFromAtlas(page, '深巨星');
          await page.waitForFunction(() => sim.focus === 'giant' && !$('detail').hidden && !$('atmosphere').hidden, null, { timeout: 30000 });
          await page.waitForFunction(() => focusAxes.length === 1 && focusAxes[0].id === 'giant', null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => $('poles').checked), true);
          await page.click('#settings');
          await page.click('#poles');
          await page.click('#settings');
          await page.waitForFunction(() => options.poles === false && focusAxes.length === 0, null, { timeout: 30000 });
          await page.click('#settings');
          await page.click('#poles');
          await page.click('#settings');
          await page.waitForFunction(() => options.poles === true && focusAxes.length === 1 && focusAxes[0].id === 'giant', null, { timeout: 30000 });
          await page.click('#settings');
          await page.click('#labels');
          await page.click('#orbits');
          await page.click('#settings');
          await page.waitForFunction(() => options.labels === true && options.orbits === true && $('options').hidden === true, null, { timeout: 30000 });
          await page.click('#reset');
          await page.waitForFunction(() => sim.focus === null && $('detail').hidden === true, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.focus), null);
          await page.waitForFunction(() => document.querySelectorAll('.name:not([hidden])').length > 0, null, { timeout: 30000 });
          await page.click('#speed');
          await page.locator('#speeds button').filter({ hasText: /^5×$/ }).click();
          await page.waitForFunction(() => sim.speed === 5 && $('speed').querySelector('span').textContent === '5×', null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.speed), 5);
          await page.click('#time');
          await page.waitForFunction(() => !$('timeline').hidden, null, { timeout: 30000 });
          await page.fill('#seek', '500');
          await page.waitForFunction(() => sim.t === 500 && $('seek').value === '500' &&
            $('elapsed').textContent === '08:20' && $('count').textContent === '13:40', null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.t), 500);
          await page.click('#time');
          await page.waitForFunction(() => $('timeline').hidden === true, null, { timeout: 30000 });
          await resetState(page, { t: 0, moon: 3 });
          assert.equal(await page.evaluate(() => sim.paused), true);
          await page.click('#run');
          await page.waitForFunction(() => sim.paused === false && $('run').getAttribute('aria-label') === '暂停循环', null, { timeout: 30000 });
          await page.click('#run');
          await page.waitForFunction(() => sim.paused === true && $('run').getAttribute('aria-label') === '继续循环', null, { timeout: 30000 });
          await resetState(page, { t: 0, moon: 3 });
          // 74b2290: sound is on by default. The speaker mutes and restores the
          // master bus; the context is suspended only while muted.
          assert.equal(await page.evaluate(() => soundOn), true);
          assert.equal(await page.getAttribute('#sound', 'aria-pressed'), 'true');
          assert.equal(await page.getAttribute('#sound', 'aria-label'), '关闭所有声音');
          await page.mouse.click(6, 6);
          await page.waitForFunction(() => soundOn && typeof audio !== 'undefined' && audio && audio.state === 'running', null, { timeout: 30000 });
          await page.waitForFunction(() => master.gain.value > .99 && ambience.gain.value > .018, null, { timeout: 30000 });
          await page.click('#sound');
          await page.waitForFunction(() => !soundOn && $('sound').getAttribute('aria-pressed') === 'false' &&
            $('sound').getAttribute('aria-label') === '开启所有声音' && master.gain.value === 0 &&
            typeof audio !== 'undefined' && audio && audio.state === 'suspended', null, { timeout: 30000 });
          await page.click('#sound');
          await page.waitForFunction(() => soundOn && $('sound').getAttribute('aria-pressed') === 'true' &&
            audio.state === 'running' && master.gain.value > .99, null, { timeout: 30000 });
          const point = await safeSpacePoint(page);
          await page.mouse.move(point.x, point.y);
          await page.mouse.down();
          await page.mouse.move(point.x + 116, point.y - 74, { steps: 6 });
          await page.mouse.up();
          await page.waitForFunction(() => goal.yaw < -.1 && goal.pitch < -.05, null, { timeout: 30000 });
          const dragged = await page.evaluate(() => ({ yaw: goal.yaw, pitch: goal.pitch, focus: sim.focus }));
          assert(dragged.yaw < -.1 && dragged.pitch < -.05, '拖动未旋转总览视角: ' + JSON.stringify(dragged));
          assert.equal(dragged.focus, null);

          // bd6c1cd: the overview can zoom out to 6% and keep dragging past
          // both poles; reset wraps the completed revolutions back to zero.
          await resetState(page, { t: 0, moon: 3 });
          await page.evaluate(() => zoomTo(.001));
          await page.waitForFunction(() => !!frozenKey && view.z === .06 && goal.z === .06, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => goal.z), .06, '总览缩放下限应为 6%');
          await resetState(page, { t: 0, moon: 3 });
          const poleStart = await overviewBlankPoint(page);
          await page.mouse.move(poleStart.x, poleStart.y);
          await page.mouse.down();
          await page.mouse.move(poleStart.x + 120, poleStart.y - 560, { steps: 8 });
          await page.mouse.up();
          await page.waitForFunction(() => !!frozenKey && Math.abs(view.pitch) > Math.PI && Math.abs(view.yaw) > .6 && depthCos < 0, null, { timeout: 30000 });
          const polar = await page.evaluate(() => ({ yaw: view.yaw, pitch: view.pitch, depthCos, focus: sim.focus }));
          assert(polar.depthCos < 0 && Math.abs(polar.pitch) > Math.PI && Math.abs(polar.yaw) > .6, '连续拖动应越过极点: ' + JSON.stringify(polar));
          assert.equal(polar.focus, null);
          const wrapped = await page.evaluate(() => {
            const before = { yaw: view.yaw, pitch: view.pitch };
            reset();
            return { before, after: { yaw: view.yaw, pitch: view.pitch }, goal: { yaw: goal.yaw, pitch: goal.pitch } };
          });
          assert(Math.abs(wrapped.before.pitch) > Math.PI, '拖动后的 pitch 应超过 ±π');
          assert(Math.abs(wrapped.after.yaw) <= Math.PI && Math.abs(wrapped.after.pitch) <= Math.PI, 'reset 应把视角归一化到 ±π: ' + JSON.stringify(wrapped));
          assert.equal(wrapped.goal.yaw, 0);
          assert.equal(wrapped.goal.pitch, 0);
          await page.waitForFunction(() => !!frozenKey && view.yaw === 0 && view.pitch === 0 && depthCos > .5, null, { timeout: 30000 });

          await resetState(page, { t: 0, moon: 3 });
          const before = await page.evaluate(() => cycle.seed);
          await page.evaluate(() => { reset(); sim.t = LOOP - .01; sim.paused = false; });
          await page.waitForFunction(seed => sim.t < 3 && cycle.seed !== seed, before, { timeout: 30000 });
          await page.evaluate(() => { sim.paused = true; });
          const loop = await page.evaluate(() => ({
            t: sim.t, seed: cycle.seed, paused: sim.paused,
            transfers: cycle.events.length, tower: cycle.events.find(g => g.tower).hit,
          }));
          assert.notEqual(loop.seed, before);
          assert.equal(loop.paused, true);
          assert(loop.t >= 0 && loop.t < 3, '新循环时间异常: ' + loop.t);
          assert(loop.transfers > 0);
          assert(loop.tower >= 900 && loop.tower <= 1080, '新循环高塔时间异常: ' + loop.tower);

          // bd6c1cd: idle auto-hide (default on) hides the HUD after five
          // seconds; any pointer movement wakes it again.
          await resetState(page, { t: 0, moon: 3 });
          await page.evaluate(() => setOption('autoHide', true));
          await page.waitForFunction(() => sim.quiet === true && $('hud').inert === true && $('names').inert === true, null, { timeout: 15000 });
          assert.equal(await page.evaluate(() => $('hud').classList.contains('asleep') && $('detail').inert === true), true);
          await page.mouse.move(90, 120);
          await page.waitForFunction(() => sim.quiet === false && $('hud').inert === false, null, { timeout: 30000 });
          await page.evaluate(() => setOption('autoHide', false));

          // H hides the interface manually and re-centres the focused body;
          // pressing H again restores both the HUD and the detail offset.
          await resetState(page, { t: 0, moon: 3 });
          await page.evaluate(() => focusBody('timber'));
          await page.waitForFunction(() => sim.focus === 'timber' && !!frozenKey && frozenKey.split('|')[2] === 'timber', null, { timeout: 30000 });
          await page.waitForFunction(() => Math.abs(byId.timber.sx - W * .385) < .05, null, { timeout: 30000 });
          await page.evaluate(() => document.activeElement && document.activeElement.blur());
          await page.keyboard.press('h');
          await page.waitForFunction(() => sim.quiet && $('hud').inert && $('detail').inert &&
            Math.abs(byId.timber.sx - W * .5) < .05, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.focus === 'timber'), true);
          await page.keyboard.press('h');
          await page.waitForFunction(() => !sim.quiet && !$('hud').inert && !$('detail').inert &&
            Math.abs(byId.timber.sx - W * .385) < .05, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.focus), 'timber');
        });

        if (enabled('I')) await step('I. 时间循环逻辑：发射方向、高塔、传送配对、寻址一致性、大坝时序', async () => {
          await resetState(page, { t: 0, moon: 3 });
          const story = await page.evaluate(() => {
            sim.paused = true;
            sim.focus = null;
            sim.t = 0;
            options.realScale = true;
            const ok = (test, message) => { if (!test) throw new Error(message); };
            // The station's sunward axis and the elongated projected orbit.
            for (const a of [0, .4, 1.4, 2.7, 3.3, 5.1]) {
              const b = { x: 80 * cos(a), y: 72 * sin(a), depth: 80 * sqrt(1 - .9**2) * sin(a) };
              const m = scene3D.basis(...stationAngles(b));
              ok(abs(m[6] * b.y + m[7] * b.x) < 1e-5 && m[6] * b.x - m[7] * b.y < 0, 'Sun pointing');
            }
            const shots = new Set();
            for (let i = 1; i <= 12; i++) {
              cycle.begin(i * 7297);
              shots.add(cycle.vector.join());
              const m = scene3D.basis(...launchAngles()), q = project(...cycle.vector);
              ok(abs(m[0] + q.x) < .00001 && abs(m[1] - q.y) < .00001, 'Shot orientation');
              ok(cycle.events.find(g => g.tower).hit >= 900 && cycle.events.find(g => g.tower).hit <= 1080, 'tower timing');
            }
            ok(shots.size === 12, 'identical directions');
            const live = id => cycle.poses[16 * id + 15];
            for (const g of cycle.events) {
              cycle.update(g.hit - .1); ok(live(g.id) && !live(g.id + 120), 'premature transfer');
              cycle.update(g.arrival + .1); ok(!live(g.id) && live(g.id + 120), 'transfer missing');
              cycle.update(g.arrival + 7);
              const pos = cycle.poses.slice(16 * (g.id + 120), 16 * (g.id + 121));
              cycle.update(0); cycle.update(g.arrival + 7);
              ok(pos.every((x, i) => x === cycle.poses[16 * (g.id + 120) + i]), 'seek inconsistent');
            }
            cycle.update(0);
            ok(cycle.sections.length === 3 && cycle.sections.every(g => cycle.poses[g.id * 16] === 1), 'sections not aligned');
            cycle.update(7);
            ok(cycle.sections.every(g => cycle.poses[g.id * 16] !== 1), 'no separation');
            cycle.update(789); ok(live(248) && live(249) && live(250), 'DLC pre-flood');
            cycle.update(791); ok(!live(249) && live(248), 'lowlands timing');
            cycle.update(821); ok(!live(248), 'bridge timing');
            cycle.update(828); ok(!live(248) && !live(249) && live(250), 'DLC flood');
            cycle.update(1232); ok(!live(250), 'second fire');
            sim.t = 0;
            return {
              shots: shots.size, transfers: cycle.events.length, seed: cycle.seed,
              tower: cycle.events.find(g => g.tower).hit,
              sections: cycle.sections.map(g => g.id),
            };
          });
          assert.equal(story.shots, 12);
          assert(story.transfers > 0, '没有传送事件');
          assert(story.tower >= 900 && story.tower <= 1080, '高塔命中时间: ' + story.tower);
          assert.equal(story.sections.length, 3);
          assertClean(state, base);
          expectRequested(state, LOCAL_ASSETS);
        });

        if (enabled('J')) await step('J. 设置与语言：默认值、中英切换、英文与竖屏布局、星空随视角旋转、聚焦置前、聚焦切换、透镜与轨道深度、手机竖屏旋转', async () => {
          await resetState(page, { t: 330 });
          assert.deepEqual(await page.evaluate(() => ({
            language: options.language, htmlLang: document.documentElement.lang, picker: $('language').value,
            poles: options.poles, focusFront: options.focusFront,
          })), { language: 'zh-CN', htmlLang: 'zh-CN', picker: 'zh-CN', poles: false, focusFront: false });
          assert(!await page.isChecked('#poles') && !await page.isChecked('#focusFront'));

          // The star field is tied to the camera: rotating the view changes it,
          // returning to the same view restores exactly the same stars.
          const stars = () => page.evaluate(() => {
            const data = $('stars').getContext('2d').getImageData(0, 0, 300, 300).data;
            return data.reduce((n, x) => Math.imul(n, 31) + x | 0, 0);
          });
          const start = await stars();
          await page.evaluate(() => document.activeElement && document.activeElement.blur());
          await page.keyboard.press('ArrowRight');
          await page.waitForFunction(() => view.yaw === .15 && !!frozenKey, null, { timeout: 30000 });
          assert.notEqual(await stars(), start, '总览旋转视角后星空应随之转动');
          await page.click('#reset');
          await page.waitForFunction(() => sim.focus === null && view.yaw === 0 && view.pitch === 0 && !!frozenKey, null, { timeout: 30000 });
          assert.equal(await stars(), start, '回到原视角后星空应恢复');

          // Switch to English through the settings select; verify translated UI.
          await page.click('#settings');
          await page.waitForFunction(() => !$('options').hidden, null, { timeout: 30000 });
          assert(!await page.isChecked('#focusFront') && !await page.isChecked('#poles'));
          const language = page.locator('#language');
          const visibleLanguages = () => language.evaluate(el => Array.from(el.options)
            .filter(option => getComputedStyle(option).display !== 'none').map(option => option.value));
          await page.selectOption('#language', 'en');
          await page.waitForFunction(() => options.language === 'en' && document.documentElement.lang === 'en' && !$('options').hidden, null, { timeout: 30000 });
          assert.equal(await page.textContent('#options h2'), 'Map settings');
          assert.equal(await page.getAttribute('html', 'lang'), 'en');
          assert.deepEqual(await visibleLanguages(), ['zh-CN', 'en'], '英文模式下仍应能看见简体中文选项');
          // Keyboard round-trip back to Chinese and again to English.
          await language.press('ArrowUp');
          await page.waitForFunction(() => options.language === 'zh-CN' && document.documentElement.lang === 'zh-CN', null, { timeout: 30000 });
          assert.equal(await page.textContent('#options h2'), '星图设置');
          assert.deepEqual(await visibleLanguages(), ['zh-CN', 'en']);
          await language.press('ArrowDown');
          await page.waitForFunction(() => options.language === 'en' && document.documentElement.lang === 'en', null, { timeout: 30000 });
          assert.equal(await page.inputValue('#language'), 'en');
          assert(!/[\u4e00-\u9fff]/.test(await page.innerText('#notice')), '英文声明的本地化文案不应残留中文');
          await page.click('#settings');
          await page.waitForFunction(() => $('options').hidden, null, { timeout: 30000 });
          await page.click('#atlas');
          await page.waitForFunction(() => !$('catalog').hidden, null, { timeout: 30000 });
          assert.equal(await page.textContent('#catalog h2'), 'Object catalog');
          await page.locator('#entries button').filter({ hasText: 'Hourglass Twins' }).click();
          await page.waitForFunction(() => sim.focus === 'twins' && !!frozenKey && frozenKey.split('|')[2] === 'twins', null, { timeout: 30000 });
          assert.equal(await page.textContent('#detail h2'), 'Hourglass Twins');
          assert.match(await page.textContent('#eventText'), /Ember Twin/);
          // bd6c1cd: focusing changes the lens and star spread; the overview
          // hash is not reused for the focused sky.
          const focusedSky = await stars();
          assert.notEqual(focusedSky, start, '聚焦后星空应随镜头改变');
          // With orbitFocus on, orbit-dragging rotates the surroundings and stars.
          await page.evaluate(() => document.activeElement && document.activeElement.blur());
          await page.keyboard.press('ArrowLeft');
          await page.waitForFunction(() => inspect.yaw === -.15 && !!focusRotation && !!frozenKey && frozenKey.endsWith('|-0.15|0'), null, { timeout: 30000 });
          assert.notEqual(await stars(), focusedSky, '开启相对朝向时近景旋转应带动星空');
          // With orbitFocus off, rotating only the model leaves the stars fixed.
          await page.evaluate(() => setOption('orbitFocus', false));
          await page.waitForFunction(() => !focusRotation && !!frozenKey && frozenKey.split('|')[2] === 'twins' && frozenKey.endsWith('|-0.15|0'), null, { timeout: 30000 });
          assert.equal(await stars(), focusedSky, '只旋转模型时星空应保持不动');
          // Switching language back preserves time, view and focus in this session.
          await page.click('#settings');
          await page.waitForFunction(() => !$('options').hidden, null, { timeout: 30000 });
          await page.selectOption('#language', 'zh-CN');
          await page.waitForFunction(() => options.language === 'zh-CN' && $('detail').hidden === false, null, { timeout: 30000 });
          await page.click('#settings');
          await page.waitForFunction(() => $('options').hidden, null, { timeout: 30000 });
          assert.equal(await page.textContent('#detail h2'), '沙漏双星');
          assert.deepEqual(await page.evaluate(() => ({ yaw: inspect.yaw, t: sim.t, focus: sim.focus, paused: sim.paused, orbitFocus: options.orbitFocus })),
            { yaw: -.15, t: 330, focus: 'twins', paused: true, orbitFocus: false });

          // All English detail panels fit the viewport without Chinese leftovers.
          await page.evaluate(() => setOption('language', 'en'));
          const problems = [];
          for (const [width, height] of [[1440, 840], [1024, 600], [800, 600], [600, 600], [568, 320], [390, 844], [375, 667], [320, 568]]) {
            await page.setViewportSize({ width, height });
            await page.waitForFunction(([w, h]) => {
              const expectTurned = w < h && (w <= 600 || matchMedia('(pointer:coarse)').matches);
              return turned === expectTurned && W === (expectTurned ? h : w) && H === (expectTurned ? w : h);
            }, [width, height], { timeout: 30000 });
            const errors = await page.evaluate(() => {
              const errors = [];
              for (const id of Object.keys({ ...bodiesInfo, ...twinInfo })) {
                sim.focus = id; sim.inside = id === 'stranger'; showDetail();
                const box = $('detail'), rect = box.getBoundingClientRect();
                if (/[\u4e00-\u9fff]/.test(box.innerText)) errors.push([id, 'translation']);
                // bd6c1cd: in the turned phone layout the detail panel sits on
                // the right of the rotated camera bar, so overflow is horizontal.
                const camera = $('camera').getBoundingClientRect();
                const over = turned ? camera.right - rect.left : rect.bottom - camera.top;
                if (over > 1 || rect.top < 0) errors.push([id, 'height', Math.ceil(over)]);
                if ([...box.querySelectorAll('*')].some(n => turned ? n.getBoundingClientRect().bottom > rect.bottom + 2 : n.getBoundingClientRect().right > rect.right + 2)) errors.push([id, 'width']);
              }
              sim.inside = false; focusBody('twins');
              return errors;
            });
            if (errors.length) problems.push({ width, height, errors });
          }
          await page.setViewportSize({ width: 1440, height: 840 });
          await page.waitForFunction(() => !turned && W === 1440 && H === 840, null, { timeout: 30000 });
          assert.deepEqual(problems, [], '英文详情布局溢出或残留中文: ' + JSON.stringify(problems));

          // focusFront is the explicit override: by default the Sun hides the
          // twins at this side view; enabling it brings the focused pair forward.
          const side = async time => {
            await page.evaluate(t => {
              sim.t = t;
              goal.yaw = view.yaw = -orbitalAngle(satellites.twins);
              inspect.pitch = -Math.asin(tilt) + .09;
              inspect.yaw = 0; inspect.zoom = t === 962 ? .53 : 1.53;
              frozenKey = '';
            }, time);
            await page.waitForFunction(() => !!frozenKey && blend > .999, null, { timeout: 30000 });
          };
          await resetState(page, { t: 962, settle: false });
          await page.evaluate(() => { setOption('realScale', true); focusBody('twins'); });
          await converge(page, 'twins');
          await side(0);
          await side(962);
          assert.equal(await page.evaluate(() => {
            const b = byId.twins;
            return !options.focusFront && b.depth < byId.sun.depth && hit(b.sx, b.sy, true) === 'sun';
          }), true, '默认情况下太阳应遮住后方的沙漏双星');
          await page.click('#settings');
          await page.check('#focusFront');
          await page.click('#settings');
          await page.waitForFunction(() => options.focusFront && !!frozenKey, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => {
            const b = byId.twins;
            const [r, g] = ctx.getImageData(b.sx * dpr, b.sy * dpr, 1, 1).data;
            return r > 85 && g > 55 && hit(b.sx, b.sy, true) === 'twins';
          }), true, '开启聚焦置前后沙漏双星应显示在太阳前方');
          assert.equal(await page.evaluate(() => $('focusFront').checked), true);
          // At 955 s the pair sits beside the Sun at the normal close-up zoom.
          await side(955);
          assert.equal(await page.evaluate(() => sim.t === 955 && sim.focus === 'twins' && !!byId.ember.sr), true);

          // bd6c1cd: perspective close-up keeps the fixed focal length, and a
          // focused map still accepts a click on another visible body (rock).
          await poseAt(page, 'brittle', 1200, 2.094, -.8, 1.6);
          assert.equal(await page.evaluate(() => scene3D.accelerated && sim.focus === 'brittle' && focusRotation !== null), true);
          await poseAt(page, 'timber', 0);
          const closeUp = await page.evaluate(() => ({
            lensW: lens.invF * W,
            rock: byId.rock ? { visible: byId.rock.visible, w: byId.rock.w, sx: byId.rock.sx, sy: byId.rock.sy } : null,
          }));
          assert(Math.abs(closeUp.lensW - 2) < 1e-6, '近景透视焦距应保持固定（invF*W=2），实际 ' + closeUp.lensW);
          assert(closeUp.rock && closeUp.rock.visible && closeUp.rock.w !== 1, '聚焦木炉星时废岩星应可见: ' + JSON.stringify(closeUp.rock));
          await page.mouse.click(closeUp.rock.sx, closeUp.rock.sy);
          await page.waitForFunction(() => sim.focus === 'rock' && !!frozenKey && frozenKey.split('|')[2] === 'rock', null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.focus), 'rock', '聚焦时应能点选其他天体');

          // Orbit ribbons share the depth buffer: the rear chord of a sphere is
          // clipped at the centre but both chords show outside the silhouette.
          await resetState(page, { t: 0 });
          assert.deepEqual(await orbitDepthSamples(page), [true, true, false, true], 'WebGL 轨道的背面弦应被球体前景遮挡');

          // bd6c1cd phone portrait: the whole page turns 90°, W/H swap, dragging
          // maps through the rotation and the interface returns to landscape.
          await page.setViewportSize({ width: 390, height: 844 });
          await page.waitForFunction(() => turned === true && W === 844 && H === 390, null, { timeout: 30000 });
          await poseAt(page, null, 0);
          await page.click('#atlas');
          await page.waitForFunction(() => !$('catalog').hidden, null, { timeout: 30000 });
          await page.locator('#entries [data-id="brittle"]').click();
          await page.waitForFunction(() => sim.focus === 'brittle' && !!frozenKey && frozenKey.split('|')[2] === 'brittle', null, { timeout: 30000 });
          await page.mouse.move(200, 260);
          await page.mouse.down();
          await page.mouse.move(200, 355, { steps: 5 });
          await page.mouse.up();
          await page.waitForFunction(() => turned && W === 844 && H === 390 && inspect.yaw > .7 && Math.abs(inspect.pitch) < .01 &&
            !!frozenKey && frozenKey.endsWith('|' + inspect.yaw + '|' + inspect.pitch), null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.focus === 'brittle' && sim.paused), true, '竖屏拖动应只改变近景相对朝向');
          await page.click('#reset');
          await poseAt(page, null, 0);
          const giantClient = await page.evaluate(() => [H - byId.giant.sy, byId.giant.sx]);
          await page.mouse.click(giantClient[0], giantClient[1]);
          await page.waitForFunction(() => sim.focus === 'giant' && !!frozenKey && frozenKey.split('|')[2] === 'giant', null, { timeout: 30000 });
          await page.setViewportSize({ width: 844, height: 390 });
          await page.waitForFunction(() => !turned && W === 844 && H === 390, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => $('blink').closest('nav') !== null && $('blink').getAttribute('aria-label').includes('眨眼')), true);
          await page.setViewportSize({ width: 1440, height: 840 });
          await page.waitForFunction(() => !turned && W === 1440 && H === 840, null, { timeout: 30000 });
          await resetState(page, { t: 0, moon: 3 });
        });

      } finally {
        await local.context.close().catch(() => {});
      }

      if (enabled('K')) await step('K. 软件渲染回退：禁用 webgl2 后正常绘制、聚焦深巨星并使用云层滑块、信标遮挡与轨道深度', async () => {
        const soft = await openPage(browser);
        try {
          const page = soft.page;
          const state = soft.state;
          await page.addInitScript(() => {
            const proto = HTMLCanvasElement.prototype;
            const original = proto.getContext;
            proto.getContext = function (type, ...args) {
              return type === 'webgl2' ? null : original.call(this, type, ...args);
            };
          });
          await page.goto(base + '/', { waitUntil: 'load' });
          await page.waitForFunction(() => {
            if (typeof scene3D === 'undefined' || typeof frozenKey === 'undefined' || typeof sim === 'undefined') return false;
            if (document.querySelectorAll('#entries button').length !== 14) return false;
            return frozenKey !== '' && sim.paused === true && scene3D.accelerated === false;
          }, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => scene3D.accelerated), false);
          assert.equal(await page.evaluate(() => document.getElementById('entries').children.length), 14);
          assert.equal(await page.evaluate(() => Object.keys(proxyData).length), 15);
          assert.equal(await page.evaluate(() => sim.paused), true);
          assert.equal(await page.evaluate(() => options.language === 'zh-CN' && options.poles === false && options.focusFront === false), true);
          assert.equal(await page.evaluate(() => options.realScale && $('realScale').checked && byId.timber.track === orbits.timber.r / metresPerUnit), true);
          await page.evaluate(() => focusBody('giant'));
          await page.waitForFunction(() => sim.focus === 'giant' && !$('detail').hidden && !$('atmosphere').hidden &&
            focusAxes.length === 0, null, { timeout: 30000 });
          await page.evaluate(() => setOption('poles', true));
          await page.waitForFunction(() => options.poles === true && focusAxes.length === 1 && focusAxes[0].id === 'giant', null, { timeout: 30000 });
          assert.equal(await page.inputValue('#cloudRange'), '0');
          await page.locator('#cloudRange').fill('50');
          await page.waitForFunction(() => sim.transparency === .5 && $('cloudValue').value === '50%' &&
            $('cloudRange').getAttribute('aria-valuetext') === '50%', null, { timeout: 30000 });
          await page.locator('#cloudRange').fill('100');
          await page.waitForFunction(() => sim.transparency === 1 && $('cloudValue').value === '100%' &&
            $('cloudRange').getAttribute('aria-valuetext') === '100%', null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.transparency), 1);
          assert.equal(await page.evaluate(() => scene3D.accelerated), false);
          const glow = await scoutGlowCounts(page);
          assert(glow.every(n => n > 25), '软件回退探测器缺少紫色光晕: ' + JSON.stringify(glow));
          // Sand stream depth: software-rendered path.
          await resetState(page, { t: 330 });
          const sand = await sandDepthSamples(page);
          assert.equal(sand.accelerated, false);
          assertSandDepth(sand);
          // bd6c1cd: the same beacon occlusion and orbit depth rules on the
          // software renderer (ported from deep.js and camera.js).
          await resetState(page, { t: 0 });
          assertBeacon(await beaconChanges(page));
          await resetState(page, { t: 0 });
          assert.deepEqual(await orbitDepthSamples(page), [false, true, false, true], '软件渲染下轨道的背面弦应被球体前景遮挡');
          assertClean(state, base);
          expectRequested(state, LOCAL_ASSETS);
        } finally {
          await soft.context.close().catch(() => {});
        }
      });

      if (enabled('L') || enabled('M') || enabled('N')) {
        const audioRun = await openPage(browser);
        try {
          const page = audioRun.page;
          const state = audioRun.state;
          await page.goto(base + '/', { waitUntil: 'load' });
          await ready(page);

          if (enabled('L')) await step('L. 信号镜与 Travelers：圆环三色准星、按距离独立发声与五位发现门槛、识别与隐藏声部、环境音 0.02 ducking、缩放后左键旋转与 Shift 平移、键盘 S/聚焦/语言/隐藏界面', async () => {
            await resetState(page, { t: 0, moon: 3 });
            await page.evaluate(() => setOption('realScale', true));
            await page.evaluate(() => {
              window.monitor = audio.createAnalyser();
              master.connect(monitor);
              const connect = AudioNode.prototype.connect;
              const start = AudioBufferSourceNode.prototype.start;
              window.starts = [];
              AudioBufferSourceNode.prototype.start = function (when, ...args) {
                starts.push(when);
                return start.call(this, when, ...args);
              };
              window.stems = [];
              AudioNode.prototype.connect = function (node, ...args) {
                if (this instanceof AudioBufferSourceNode) stems.push({ source: this, level: node.gain });
                return connect.call(this, node, ...args);
              };
              window.peak = () => {
                const data = new Float32Array(monitor.fftSize);
                monitor.getFloatTimeDomainData(data);
                return data.reduce((n, x) => Math.max(n, Math.abs(x)), 0);
              };
            });
            await page.waitForFunction(() => !!frozenKey, null, { timeout: 30000 });
            const point = id => page.evaluate(id => { const { sx, sy } = byId[id]; return turned ? [H - sy, sx] : [sx, sy]; }, id);
            // Any source inside the reticle sounds; the leading body wins recognition.
            const solo = i => page.waitForFunction(i => {
              const level = stems.slice(-7).map(s => s.level.value);
              if (i < 0) return level.every(v => v < .001);
              return level[i] > .45 && level[i] >= Math.max(...level) - .002;
            }, i, { timeout: 30000 });
            const five = () => page.waitForFunction(() => stems.slice(-7).every(({ level }, i) => i < 5 ? level.value > .07 : level.value < .001), null, { timeout: 30000 });
            const dragAcrossPole = async () => {
              const start = await overviewBlankPoint(page);
              await page.mouse.move(start.x, start.y);
              await page.mouse.down();
              await page.mouse.move(start.x + 120, start.y - 560, { steps: 8 });
              await page.mouse.up();
              await page.waitForFunction(() => !!frozenKey && Math.abs(view.pitch) > Math.PI && Math.abs(view.yaw) > .6, null, { timeout: 30000 });
              assert(await page.evaluate(() => depthCos < 0 && !sim.focus));
            };
            await dragAcrossPole();
            await page.click('#reset');
            await page.waitForFunction(() => !!frozenKey && !view.pitch, null, { timeout: 30000 });
            assert(await page.evaluate(() => soundOn && !signalscope.active && master.gain.value === 1 && peak() > .001));
            await page.evaluate(() => setOption('level', 0));
            assert.equal(await page.isHidden('nav #ensemble'), true, '未发现五位探险家前 #ensemble 应隐藏');
            assert(await page.evaluate(() => !signalscope.active && $('receiver').hidden && soundOn && !sim.focus &&
              !localStorage.getItem('outerwilds.signalscope.discoveries')));
            await page.click('#scope');
            await page.waitForFunction(() => stems.length === 7 && audio.state === 'running', null, { timeout: 300000 });
            assert(await page.evaluate(() => starts.length === 7 && new Set(starts).size === 1 &&
              new Set(stems.map(s => s.source.buffer)).size === 7 &&
              stems.every(s => s.source.loop && s.source.buffer.duration === stems[0].source.buffer.duration &&
                Math.abs(s.source.buffer.duration - 64 * 60 / 92) < .00005)));
            assert.equal(await page.isHidden('#ensemble'), true);
            assert.equal(await page.textContent('#ensemble span'), 'Travelers');
            assert(await page.evaluate(() => $('waveform').nextElementSibling === $('identified') &&
              $('discoveries').children.length === 7));
            assert.equal(await page.getAttribute('#sound', 'aria-pressed'), 'true');
            for (const [i, id] of ['ember', 'rock', 'brittle', 'giant', 'dark'].entries()) {
              const pos = await point(id);
              await page.mouse.move(...pos);
              await solo(i);
              assert.equal(await page.isVisible('#ensemble'), i === 4, '第五位探险家发现后才显示 Travelers 按钮');
              assert.equal(await page.textContent('#identified'), '已识别的信号：' + ['切特', '埃斯科', '瑞拜克', '加布罗', '费尔德斯巴'][i]);
              assert(await page.evaluate(() => {
                const r = $('reticle').getBoundingClientRect();
                return !sim.focus && !!$('reticle').querySelector('circle') &&
                  hypot(r.left + r.width / 2 - pointer.x, r.top + r.height / 2 - pointer.y) < 1;
              }));
              await page.waitForTimeout(440);
              await page.waitForFunction(() => peak() > .002, null, { timeout: 30000 });
              assert.equal(await page.evaluate(() => getComputedStyle($('reticle')).color), 'rgb(128, 254, 166)');
              if (id === 'rock') assert(await page.evaluate(() => stems.slice(-7)[4].level.value > .2), '月球与相邻天体应可同时发声');
            }
            // Overlapping reception areas: full close, but a 55px offset from
            // Feldspar's centre is mid-strength and the ring shows a mid colour.
            const [x, y] = await point('dark');
            await page.mouse.move(x - 55, y);
            await page.waitForFunction(() => stems[4].level.value > .15 && stems[4].level.value < .85, null, { timeout: 30000 });
            assert.equal(await page.textContent('#identified'), '');
            const midway = await page.evaluate(() => getComputedStyle($('reticle')).color);
            assert(midway !== 'rgb(255, 255, 255)' && midway !== 'rgb(128, 254, 166)', '半强度准星应为中间色: ' + midway);
            // Timber Hearth's bramble seed shares Feldspar's harmonica (source timber → dark).
            await page.mouse.move(...await point('timber'));
            await page.waitForFunction(() => $('identified').textContent.endsWith('费尔德斯巴'), null, { timeout: 30000 });
            await solo(4);
            assert.equal(await page.textContent('#identified'), '已识别的信号：费尔德斯巴');
            for (const id of ['sun', 'ash', 'lantern', 'probe']) {
              await page.mouse.move(...await point(id));
              await solo(-1);
              assert(await page.evaluate(() => !sim.focus));
            }
            await page.mouse.click(6, 6);
            await page.waitForFunction(() => peak() < .0001, null, { timeout: 30000 });
            assert.equal(await page.evaluate(() => getComputedStyle($('reticle')).color), 'rgb(255, 255, 255)');
            await page.evaluate(() => setOption('level', 30));
            const normal = .02;
            await page.waitForFunction(n => ambience.gain.value > n * .95 && backgroundBus.gain.value > .29 && peak() > .001, normal, { timeout: 30000 });
            await page.mouse.move(x, y);
            await page.waitForFunction(n => ambience.gain.value < n * .28, normal, { timeout: 30000 });
            await page.mouse.move(x - 55, y);
            await page.waitForFunction(n => ambience.gain.value > n * .45 && ambience.gain.value < n * .9, normal, { timeout: 30000 });
            await page.mouse.move(6, 6);
            await page.waitForFunction(n => ambience.gain.value > n * .95, normal, { timeout: 30000 });
            // Five discoveries unlock the ensemble; the bank only contains discovered voices.
            await page.click('#ensemble');
            await page.waitForFunction(() => stems.length === 12 && stems[9].level.value > .27, null, { timeout: 30000 });
            await page.waitForFunction(n => ambience.gain.value < n * .28, normal, { timeout: 30000 });
            await page.evaluate(() => setOption('scopeLevel', 0));
            await page.waitForFunction(n => ambience.gain.value > n * .95 && musicBus.gain.value === 0 && peak() > .001, normal, { timeout: 30000 });
            await page.evaluate(() => setOption('scopeLevel', 30));
            await page.click('#sound');
            await page.waitForFunction(() => !soundOn && audio.state === 'suspended' && master.gain.value === 0 && peak() === 0, null, { timeout: 30000 });
            await page.click('#scope');
            await page.click('#scope');
            assert(await page.evaluate(() => !soundOn && audio.state === 'suspended' && peak() === 0));
            await page.click('#sound');
            await page.waitForFunction(() => soundOn && audio.state === 'running' && peak() > .001, null, { timeout: 30000 });
            assert.equal(await page.getAttribute('#ensemble', 'aria-pressed'), 'true');
            await page.click('#ensemble');
            await page.waitForFunction(() => stems.length === 19, null, { timeout: 30000 });
            await page.mouse.move(720, 420);
            for (let i = 0; i < 14; i++) await page.mouse.wheel(0, 120);
            await page.waitForFunction(() => view.z < .07 && !sim.focus, null, { timeout: 30000 });
            await five();
            assert.equal(await page.getAttribute('#ensemble', 'aria-pressed'), 'false');
            assert.equal(await page.textContent('#identified'), '');
            assert.equal(await page.textContent('#ensemble span'), 'Travelers');
            await page.mouse.move(150, 410);
            await solo(-1);
            await page.click('#out');
            await five();
            await page.click('#zoom');
            await page.waitForFunction(() => !!frozenKey && view.z === 1, null, { timeout: 30000 });
            await dragAcrossPole();
            await page.click('#reset');
            await page.waitForFunction(() => !!frozenKey && !view.pitch, null, { timeout: 30000 });
            await page.click('#in');
            await page.waitForFunction(() => !!frozenKey && view.z > 1.08, null, { timeout: 30000 });
            // Zoomed in, an unmodified left drag still rotates (no implicit pan).
            const rotateStart = await overviewBlankPoint(page);
            await page.mouse.move(rotateStart.x, rotateStart.y);
            await page.mouse.down();
            await page.mouse.move(rotateStart.x + 60, rotateStart.y + 20);
            await page.mouse.up();
            await page.waitForFunction(() => !!frozenKey && Math.abs(view.yaw) > .05 && view.dx === 0 && view.dy === 0, null, { timeout: 30000 });
            assert(await page.evaluate(() => !sim.focus && Math.abs(goal.yaw + .36) < .001 && Math.abs(goal.pitch - .12) < .001), '放大后左键拖动应旋转视角');
            await page.evaluate(() => { goal.yaw = goal.pitch = view.yaw = view.pitch = 0; frozenKey = ''; });
            await page.waitForFunction(() => !!frozenKey && view.yaw === 0 && view.pitch === 0, null, { timeout: 30000 });
            // Shift-drag is the explicit pan gesture at any zoom level.
            await page.keyboard.down('Shift');
            await page.mouse.move(rotateStart.x, rotateStart.y);
            await page.mouse.down();
            await page.mouse.move(rotateStart.x + 60, rotateStart.y + 20);
            await page.mouse.up();
            await page.keyboard.up('Shift');
            await page.waitForFunction(() => !!frozenKey && view.dx === 60 && view.dy === 20, null, { timeout: 30000 });
            assert(await page.evaluate(() => !view.pitch && !view.yaw && !sim.focus));
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => !!frozenKey && view.z === 1, null, { timeout: 30000 });
            assert(await page.evaluate(() => signalscope.active));
            // These two discs lie close enough for their reception areas to overlap.
            await page.evaluate(() => { sim.t = 795; setOption('labels', false); });
            await page.waitForFunction(() => frozenKey.startsWith('795|'), null, { timeout: 30000 });
            const a = await point('brittle'), b = await point('giant');
            await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
            await page.waitForFunction(() => stems.slice(-7).filter(s => s.level.value > .1).length === 2, null, { timeout: 30000 });
            await page.evaluate(() => { sim.t = 0; setOption('labels', true); });
            await page.waitForFunction(() => frozenKey.startsWith('0|'), null, { timeout: 30000 });
            await page.mouse.click(...await point('dark'));
            await page.mouse.move(4, 4);
            await page.waitForFunction(() => sim.focus === 'dark' && !!frozenKey, null, { timeout: 30000 });
            assert(await page.isVisible('#detail'));
            await page.mouse.move(405, 410);
            await page.mouse.down();
            await page.mouse.move(605, 470);
            await page.mouse.up();
            assert(await page.evaluate(() => Math.abs(inspect.yaw) > 1 && Math.abs(inspect.pitch) > .5));
            await solo(4);
            const yaw = await page.evaluate(() => inspect.yaw);
            await page.keyboard.press('ArrowRight');
            assert.equal(await page.evaluate(() => inspect.yaw), yaw + .15);
            await page.keyboard.press('ArrowLeft');
            await solo(4);
            await page.keyboard.press('h');
            await page.waitForFunction(() => sim.quiet && !!frozenKey, null, { timeout: 30000 });
            assert(await page.evaluate(() => sim.focus === 'dark' && peak() > .002));
            await page.keyboard.press('h');
            await page.evaluate(() => { sim.t = 770; setOption('language', 'en'); setOption('realScale', false); });
            await page.waitForFunction(() => !!frozenKey && sim.t === 770 && view.z === goal.z, null, { timeout: 30000 });
            await page.mouse.move(...await point('dark'));
            await page.waitForFunction(() => $('identified').textContent.endsWith('Feldspar'), null, { timeout: 30000 });
            await solo(4);
            assert.equal(await page.textContent('#identified'), 'Identified signal: Feldspar');
            assert(await page.evaluate(() => stems.length === 19 && sim.paused && sim.t === 770));
            await page.mouse.click(6, 6);
            await page.waitForFunction(() => !sim.focus && !!frozenKey, null, { timeout: 30000 });
            await solo(-1);
            await page.locator('#names [data-id="dark"]').click();
            await page.waitForFunction(() => sim.focus === 'dark' && !!frozenKey, null, { timeout: 30000 });
            await page.mouse.move(...await point('dark'));
            await solo(4);
            await page.setViewportSize({ width: 390, height: 844 });
            await page.waitForFunction(() => turned === true && W === 844 && H === 390, null, { timeout: 30000 });
            await page.setViewportSize({ width: 568, height: 320 });
            await page.waitForFunction(() => turned === false && W === 568 && H === 320, null, { timeout: 30000 });
            await page.setViewportSize({ width: 1440, height: 840 });
            await page.waitForFunction(() => turned === false && W === 1440 && H === 840, null, { timeout: 30000 });
            await page.waitForFunction(n => soundOn && ambience.gain.value > n * .2 && ambience.gain.value < n * .28, normal, { timeout: 30000 });
            await page.click('#sound');
            await page.waitForFunction(() => audio.state === 'suspended' && !soundOn && peak() === 0, null, { timeout: 30000 });
            await page.click('#settings');
            await page.waitForFunction(() => !$('options').hidden, null, { timeout: 30000 });
            await page.fill('#level', '0');
            await page.fill('#scopeLevel', '0');
            await page.click('#settings');
            await page.waitForFunction(() => $('options').hidden === true, null, { timeout: 30000 });
            await page.click('#sound');
            await page.waitForFunction(() => audio.state === 'running' && peak() === 0, null, { timeout: 30000 });
            await page.evaluate(() => setOption('scopeLevel', 45));
            await page.waitForFunction(() => peak() > .002 && musicBus.gain.value > .44 && backgroundBus.gain.value === 0, null, { timeout: 30000 });
            await page.evaluate(() => { sim.t = 1357; });
            await page.waitForFunction(() => $('ensemble').disabled, null, { timeout: 30000 });
            await page.waitForFunction(() => peak() < .0001, null, { timeout: 30000 });
            await page.evaluate(() => { sim.t = 900; });
            await solo(4);
            await page.waitForFunction(() => peak() > .002, null, { timeout: 30000 });
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => !sim.focus && signalscope.active, null, { timeout: 30000 });
            await page.keyboard.press('s');
            await page.waitForFunction(() => !signalscope.active && audio.state === 'running' && peak() < .0001, null, { timeout: 30000 });
            assert.equal(await page.getAttribute('#scope', 'aria-pressed'), 'false');
            await page.click('#atlas');
            await page.waitForFunction(() => !$('catalog').hidden, null, { timeout: 30000 });
            await page.click('#entries [data-id="brittle"]');
            await page.waitForFunction(() => sim.focus === 'brittle' && !!frozenKey, null, { timeout: 30000 });
            await page.keyboard.press('s');
            await solo(2);
            assert(await page.evaluate(() => sim.focus === 'brittle' && signalscope.active));
            await page.keyboard.press('s');
            assert(await page.evaluate(() => !signalscope.active && sim.focus === 'brittle'));
            // With the background at zero, stopping the player while the context
            // is suspended must leave a silent device after unmuting.
            await page.click('#ensemble');
            await page.waitForFunction(() => peak() > .002, null, { timeout: 30000 });
            await page.click('#sound');
            await page.waitForFunction(() => audio.state === 'suspended' && !soundOn, null, { timeout: 30000 });
            await page.click('#ensemble');
            await page.evaluate(() => {
              window.resumeMonitor = audio.createAnalyser();
              resumeMonitor.fftSize = 16384; master.connect(resumeMonitor);
              window.restartTime = audio.currentTime;
            });
            await page.click('#sound');
            await page.waitForFunction(() => audio.currentTime > restartTime + .12, null, { timeout: 30000 });
            assert.deepEqual(await page.evaluate(() => {
              const samples = new Float32Array(resumeMonitor.fftSize);
              resumeMonitor.getFloatTimeDomainData(samples);
              return [signalscope.enabled, backgroundBus.gain.value, samples.reduce((v, x) => Math.max(v, Math.abs(x)), 0)];
            }), [false, 0, 0], '静音时停止播放后，取消静音不应残留音乐');
            assertClean(state, base);
            expectRequested(state, LOCAL_ASSETS);
          });

          if (enabled('M')) await step('M. 隐藏信号、发现持久化与七人 encore：量子卫星照片/眨眼、#echo 六秒光晕与纯文字 #signalHint、陌生者号、两种发现顺序、合奏编排 cues、发现门槛、localStorage、七声部与手机布局', async () => {
            await page.addInitScript(() => {
              window.stems = [];
              const connect = AudioNode.prototype.connect;
              AudioNode.prototype.connect = function (node, ...rest) {
                if (this instanceof AudioBufferSourceNode) stems.push({ source: this, gain: node.gain });
                return connect.call(this, node, ...rest);
              };
              const start = AudioBufferSourceNode.prototype.start;
              AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
                const stem = stems.find(s => s.source === this);
                if (stem) Object.assign(stem, { when, offset, duration });
                start.apply(this, arguments);
              };
            });
            await page.evaluate(() => localStorage.removeItem('outerwilds.signalscope.discoveries'));
            const found = id => page.waitForFunction(id =>
              localStorage.getItem('outerwilds.signalscope.discoveries')?.split(',').includes(id), id, { timeout: 30000 });
            const title = () => page.textContent('#ensemble span');
            const point = id => page.evaluate(id => [byId[id].sx, byId[id].sy], id);
            const openScope = async () => {
              await page.reload();
              await page.waitForFunction(() => sim.paused && !!frozenKey, null, { timeout: 30000 });
              await page.evaluate(() => setOption('autoHide', false));
              await page.click('#scope');
              await page.waitForFunction(() => stems.length === 7 && audio.state === 'running', null, { timeout: 300000 });
            };
            const findTravelers = async () => {
              for (const id of ['ember', 'rock', 'brittle', 'giant', 'dark']) {
                await page.mouse.move(...await point(id));
                await found(id);
              }
            };
            const choose = async id => {
              await page.click('#atlas');
              await page.waitForFunction(() => !$('catalog').hidden, null, { timeout: 30000 });
              await page.click('#entries [data-id="' + id + '"]');
            };
            const blinkTo = async sixth => {
              await page.evaluate(sixth => {
                const old = Math.random;
                Math.random = () => sixth ? .9999 : 0;
                blink();
                setTimeout(() => { Math.random = old; }, 300);
              }, sixth);
              await page.waitForFunction(sixth => (sim.moon === 5) === sixth && !$('shutter').classList.contains('shut') && !!frozenKey, sixth, { timeout: 30000 });
            };
            await openScope();
            assert.equal(await title(), 'Travelers');
            assert(await page.isHidden('#ensemble'));
            await page.click('#scope');
            const q = await point('quantum');
            await page.evaluate(() => { holdPhoto(true); blink(); });
            await page.waitForTimeout(500);
            assert(await page.evaluate(() => sim.moon === 3 && !signalscope.available('sixth')));
            await page.click('#print');
            await blinkTo(true);
            assert(await page.evaluate(() => !byId.quantum && signalscope.available('sixth')));
            await page.waitForSelector('#signalHint');
            assert.equal(await page.evaluate(() => $('signalHint').tagName), 'DIV');
            assert.equal(await page.textContent('#signalHint'), '未识别的信号');
            assert.equal(await page.evaluate(() => $('signalHint').onclick), null);
            assert.equal(await page.evaluate(() => $('signalHint').querySelectorAll('button,kbd,svg').length), 0);
            assert.equal(await page.evaluate(() => getComputedStyle($('signalHint')).pointerEvents), 'none');
            const glow = await page.locator('#echo').boundingBox();
            assert(Math.hypot(glow.x + glow.width / 2 - q[0], glow.y + glow.height / 2 - q[1]) < 1, '#echo 应位于第六位置');
            // The hint is plain text; the toolbar button still opens the receiver.
            await page.click('#scope');
            await page.waitForFunction(() => stems.length === 14 && $('signalHint').hidden, null, { timeout: 300000 });
            await page.mouse.move(...q);
            await found('sixth');
            await page.waitForFunction(() => !sim.focus && stems[12].gain.value > .4, null, { timeout: 30000 });
            assert.equal(await page.isVisible('#echo'), true, '已发现后光晕在 6 秒内仍应可见（只是不再显示文字提示）');
            assert.equal(await page.textContent('#identified'), '已识别的信号：所莱内姆');
            assert.equal(await title(), 'Travelers');
            await blinkTo(false);
            await page.waitForFunction(() => stems[12].gain.value < .001 && $('echo').hidden, null, { timeout: 30000 });
            // The Stranger is not in the catalog before discovery; focus it directly.
            await page.evaluate(() => focusBody('stranger'));
            await page.waitForFunction(() => sim.focus === 'stranger' && !!frozenKey, null, { timeout: 30000 });
            await page.mouse.move(...await page.evaluate(() => [byId.stranger.sx, byId.stranger.sy]));
            await page.waitForFunction(() => stems[13].gain.value > .16, null, { timeout: 30000 });
            assert(await page.evaluate(() => stems[13].gain.value < .19 && localStorage.getItem('outerwilds.signalscope.discoveries') === 'sixth'));
            assert.equal(await page.textContent('#identified'), '');
            await page.click('#approach');
            await page.waitForFunction(() => sim.inside && !!frozenKey, null, { timeout: 30000 });
            await page.mouse.move(...await page.evaluate(() => [byId.stranger.sx, byId.stranger.sy]));
            await found('stranger');
            await page.waitForFunction(() => stems[13].gain.value > .98 && !!frozenKey, null, { timeout: 30000 });
            assert.equal(await page.textContent('#identified'), '已识别的信号：幽禁者');
            assert.equal(await title(), 'Travelers');
            assert(await page.isHidden('#ensemble'));
            assert.equal(await page.locator('#signalList .found').count(), 2);
            await page.click('#reset');
            await page.waitForFunction(() => !sim.focus && !!frozenKey, null, { timeout: 30000 });
            await findTravelers();
            assert.equal(await title(), 'Travelers’ encore');
            await page.click('#ensemble');
            await page.waitForFunction(() => stems.length === 21 && stems[16].gain.value > .27, null, { timeout: 30000 });
            assert(await page.evaluate(() => sim.t === 0 && sim.paused && stems.slice(-7).every((s, i) => i === 2 || !s.gain.value)));
            const cues = await page.evaluate(() => {
              const bank = stems.slice(-7), beat = bank[0].source.buffer.duration / 64;
              return bank.map(({ when, offset, duration }) => [when - bank[2].when, offset, when + duration - bank[2].when].map(t => Math.round(t / beat)));
            });
            assert.deepEqual(cues, [[96, 32, 300], [128, 0, 320], [0, 0, 352], [64, 0, 288], [32, 32, 308], [160, 32, 280], [192, 0, 296]], '七人合奏编排应各按乐句进入/淡出: ' + JSON.stringify(cues));
            await page.evaluate(() => { sim.t = 1245; });
            await page.waitForFunction(() => $('ensemble').disabled, null, { timeout: 30000 });
            await page.waitForFunction(() => musicBus.gain.value === 0, null, { timeout: 30000 });
            await page.evaluate(() => { sim.t = 0; });
            await page.waitForFunction(() => !$('ensemble').disabled, null, { timeout: 30000 });
            await page.waitForFunction(() => musicBus.gain.value > .29 && stems[16].gain.value > .27, null, { timeout: 30000 });
            await page.click('#reset');
            await page.waitForFunction(() => !sim.focus && !!frozenKey, null, { timeout: 30000 });
            // Advance the last source to its ended event without a four-minute wait.
            await page.evaluate(() => stems[16].source.stop());
            await page.waitForFunction(() => $('ensemble').getAttribute('aria-pressed') === 'false' && signalscope.active, null, { timeout: 30000 });
            await page.reload();
            await page.waitForFunction(() => sim.paused && !!frozenKey, null, { timeout: 30000 });
            await page.evaluate(() => setOption('autoHide', false));
            assert.equal(await title(), 'Travelers’ encore');
            assert(await page.evaluate(() => !signalscope.active && soundOn));
            await page.click('#ensemble');
            await page.waitForFunction(() => stems.length === 7 && stems[2].gain.value > .27, null, { timeout: 300000 });
            assert(await page.evaluate(() => !signalscope.active && $('receiver').hidden));
            await page.evaluate(() => setOption('language', 'en'));
            assert.equal(await title(), 'Travelers’ encore');
            await page.setViewportSize({ width: 720, height: 960 });
            await page.waitForFunction(() => W === 720 && H === 960 && !turned, null, { timeout: 30000 });
            assert(await page.evaluate(() => {
              const button = $('ensemble').getBoundingClientRect(), brand = document.querySelector('header').getBoundingClientRect();
              return button.top < innerHeight * .2 && button.left > brand.right && $('ensemble').closest('nav') !== null;
            }), '720px 竖屏时合奏按钮应位于导航栏内且不遮挡标志');
            await page.setViewportSize({ width: 320, height: 568 });
            await page.waitForFunction(() => turned && W === 568 && H === 320, null, { timeout: 30000 });
            assert(await page.evaluate(() => {
              const button = $('ensemble').getBoundingClientRect(), brand = document.querySelector('header').getBoundingClientRect();
              const overlaps = button.left < brand.right && button.right > brand.left && button.top < brand.bottom && button.bottom > brand.top;
              return button.width > 0 && button.height > 0 && button.left >= 0 && button.right <= innerWidth &&
                button.top >= 0 && button.bottom <= innerHeight && $('ensemble').closest('nav') !== null && !overlaps;
            }), '320px 手机竖屏时合奏按钮应完整位于视口内、在导航栏中且不遮挡标志');
            await page.click('#ensemble');
            assert.equal(await page.getAttribute('#ensemble', 'aria-pressed'), 'false');
            await page.waitForFunction(() => !signalscope.enabled && audio.state === 'running' && ambience.gain.value > .018, null, { timeout: 30000 });
            // Second discovery order: the five explorers, the Prisoner, then the sixth location.
            await page.setViewportSize({ width: 1280, height: 720 });
            await page.waitForFunction(() => W === 1280 && H === 720 && !turned, null, { timeout: 30000 });
            await page.evaluate(() => {
              localStorage.removeItem('outerwilds.signalscope.discoveries');
              localStorage.removeItem('outerwilds.discoveries.locations');
            });
            assert.equal(await title(), 'Travelers’ encore'); // in-memory discoveries survive until the reload
            await openScope();
            assert.equal(await title(), 'Travelers');
            await findTravelers();
            await page.evaluate(() => focusBody('stranger'));
            await page.waitForFunction(() => sim.focus === 'stranger' && !!frozenKey, null, { timeout: 30000 });
            await page.click('#approach');
            await page.waitForFunction(() => sim.inside && !!frozenKey, null, { timeout: 30000 });
            await page.mouse.move(...await page.evaluate(() => [byId.stranger.sx, byId.stranger.sy]));
            await found('stranger');
            assert.equal(await title(), 'Travelers');
            await page.click('#ensemble');
            await page.waitForFunction(() => stems.length === 13, null, { timeout: 30000 });
            assert(await page.evaluate(() => stems[12].source.buffer === stems[6].source.buffer &&
              stems.slice(-6).every(s => s.source.buffer !== stems[5].source.buffer)), '合奏只创建已发现声部（6 声部，隐藏钢琴不参与）');
            await page.click('#ensemble');
            await page.click('#reset');
            await page.waitForFunction(() => !sim.focus && !!frozenKey, null, { timeout: 30000 });
            if (await page.evaluate(() => sim.moon === 5)) await blinkTo(false);
            await blinkTo(true);
            await choose('quantum');
            assert.match(await page.textContent('#toast'), /暂时找不到量子卫星/);
            assert.equal(await title(), 'Travelers');
            const signal = await page.locator('#echo').boundingBox();
            await page.mouse.move(signal.x + signal.width / 2, signal.y + signal.height / 2);
            await found('sixth');
            assert.equal(await title(), 'Travelers’ encore');
            // Even with the piano available and Encore unlocked, the distant
            // reception area contains only the five explorers.
            await page.mouse.move(640, 360);
            await page.evaluate(() => zoomTo(.06));
            await page.waitForFunction(() => signalscope.available('sixth') && !sim.focus && view.z === .06 &&
              stems.slice(-7).every((s, i) => i < 5 ? s.gain.value > .07 : s.gain.value < .001), null, { timeout: 30000 });
            assert(state.requests.every(url => url.startsWith(base) && !url.includes('.mp3') && !url.includes('/ref/')), '不应请求外部音频或参考素材');
            assertClean(state, base);
          });

          if (enabled('N')) await step('N. 循环尾声与声音控制：默认开启、总静音、End Times 87.5s cue/offset、背景/音乐双音量、环境音 0.02 与 3 秒淡出、暂停/倍速/跳回、超新星 cue 重叠、需五位发现才启用合奏、面具后直接下一轮与恢复', async () => {
            await page.evaluate(() => {
              localStorage.removeItem('outerwilds.signalscope.discoveries');
              localStorage.removeItem('outerwilds.discoveries.locations');
            });
            await page.reload();
            await page.waitForFunction(() => sim.paused && !!frozenKey, null, { timeout: 30000 });
            await page.evaluate(() => setOption('autoHide', false));
            assert.equal(await page.getAttribute('#sound', 'aria-pressed'), 'true');
            await page.mouse.click(5, 110);
            await page.waitForFunction(() => soundOn && audio.state === 'running', null, { timeout: 30000 });
            await page.click('#sound');
            await page.waitForFunction(() => !soundOn && audio.state === 'suspended', null, { timeout: 30000 });
            await page.evaluate(() => {
              sim.t = 1241; sim.paused = false; setSpeed(1);
              const start = AudioBufferSourceNode.prototype.start;
              window.starts = [];
              AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
                starts.push({ when, offset, duration, loop: this.loop, t: sim.t, buffer: this.buffer });
                return start.apply(this, arguments);
              };
              window.lastCue = () => starts.filter(s => !s.loop).at(-1);
              window.ordinary = audio.createAnalyser();
              ambience.connect(ordinary); musicBus.connect(ordinary);
              window.monitor = audio.createAnalyser();
              master.connect(monitor);
              window.peak = node => {
                const samples = new Float32Array(node.fftSize);
                node.getFloatTimeDomainData(samples);
                return samples.reduce((n, x) => Math.max(n, Math.abs(x)), 0);
              };
              // Remember the rendered collapse/supernova buffer so the test can
              // resume exactly when it is complete instead of sleeping blindly.
              const createBuffer = audio.createBuffer.bind(audio);
              audio.createBuffer = function (channels, length, rate) {
                const buffer = createBuffer(channels, length, rate);
                if (length === Math.round((LOOP - schedule.collapse) * rate)) window.novaDraft = buffer;
                return buffer;
              };
              window.novaReady = () => {
                const b = window.novaDraft;
                if (!b) return false;
                const data = b.getChannelData(0), rate = b.sampleRate;
                let peak = 0;
                for (let i = Math.floor(42 * rate); i < data.length; i += 97) peak = Math.max(peak, Math.abs(data[i]));
                return peak > .001;
              };
            });
            await page.waitForTimeout(250);
            assert(await page.evaluate(() => !soundOn && finale.active && starts.length === 0));
            assert(Math.abs(await page.evaluate(() => finale.start) - 1235.1) < .002);
            await page.click('#sound');
            await page.waitForFunction(() => lastCue()?.buffer.duration === 87.5 && peak(monitor) > .002, null, { timeout: 300000 });
            const cue = await page.evaluate(() => {
              const s = lastCue();
              return [s.buffer.duration, s.offset, s.t - finale.start, peak(ordinary), musicBus.gain.value];
            });
            assert(Math.abs(cue[0] - 87.5) < .002 && Math.abs(cue[1] - cue[2]) < .15, 'End Times cue 时长/偏移异常: ' + JSON.stringify(cue));
            assert.deepEqual(cue.slice(3), [0, 0], '尾声期间环境音与音乐总线应静音: ' + JSON.stringify(cue));
            // Hold the loop clock while the seven signal stems render, so a slow
            // first synthesis cannot let the finale run past its cue window.
            await page.evaluate(() => { sim.paused = true; pauseState(); });
            await page.click('#scope');
            await page.waitForFunction(() => starts.filter(s => s.loop).length === 7, null, { timeout: 300000 });
            await page.evaluate(() => { sim.paused = false; pauseState(); });
            await page.mouse.move(...await page.evaluate(() => [byId.giant.sx, byId.giant.sy]));
            await page.waitForFunction(() => $('ensemble').disabled && peak(ordinary) === 0, null, { timeout: 30000 });
            await page.click('#sound');
            await page.waitForFunction(() => !soundOn && audio.state === 'suspended' && peak(monitor) === 0, null, { timeout: 30000 });
            await page.evaluate(() => setOption('scopeLevel', 0));
            await page.click('#sound');
            await page.waitForFunction(() => soundOn && peak(monitor) > .005 && peak(ordinary) === 0, null, { timeout: 30000 });
            await page.evaluate(() => setOption('level', 0));
            await page.evaluate(() => setOption('scopeLevel', 45));
            await page.waitForFunction(() => peak(monitor) === 0 && backgroundBus.gain.value === 0 && musicBus.gain.value === 0, null, { timeout: 30000 });
            await page.evaluate(() => setOption('level', 40));
            await page.waitForFunction(() => peak(monitor) > .005 && peak(ordinary) === 0 && backgroundBus.gain.value > .39, null, { timeout: 30000 });
            await page.click('#run');
            await page.waitForFunction(() => sim.paused && peak(monitor) === 0, null, { timeout: 30000 });
            await page.evaluate(() => { sim.t = 1319; setSpeed(1); });
            await page.waitForFunction(() => novaReady(), null, { timeout: 300000 });
            await page.waitForTimeout(200);
            await page.click('#run');
            await page.waitForFunction(() => Math.abs(lastCue()?.buffer.duration - (LOOP - schedule.collapse)) < .001, null, { timeout: 300000 });
            const overlap = await page.evaluate(() => {
              const [song, blast] = starts.filter(s => !s.loop).slice(-2);
              const data = blast.buffer.getChannelData(0), rate = blast.buffer.sampleRate;
              const peakAt = (start, end) => data.subarray(start * rate, end * rate).reduce((n, x) => Math.max(n, Math.abs(x)), 0);
              return [song.when + song.duration - blast.when, song.offset, blast.offset,
                peakAt(4, 8), peakAt(9.55, 9.97), peakAt(10, 11), peakAt(41, 43)];
            });
            assert(Math.abs(overlap[0] - 2.6) < .06 && overlap[1] > 83 && overlap[2] < .06, 'End Times 与坍缩 cue 重叠异常: ' + JSON.stringify(overlap));
            assert(overlap[3] > .04 && overlap[4] === 0 && overlap[5] > .2 && overlap[6] > .01, '超新星音效包络异常: ' + JSON.stringify(overlap));
            await page.evaluate(() => { sim.t = 1329.42; });
            await page.waitForFunction(() => sim.t < schedule.nova && peak(monitor) < .0001, null, { timeout: 30000 });
            await page.waitForFunction(() => sim.t >= schedule.nova && peak(monitor) > .01 && peak(ordinary) === 0, null, { timeout: 30000 });
            await page.evaluate(() => setOption('level', 0));
            await page.waitForFunction(() => peak(monitor) === 0, null, { timeout: 30000 });
            await page.evaluate(() => { setOption('scopeLevel', 0); setOption('level', 30); });
            await page.waitForFunction(() => peak(monitor) > .001 && peak(ordinary) === 0, null, { timeout: 30000 });
            await page.click('#sound');
            await page.waitForFunction(() => !soundOn && audio.state === 'suspended' && peak(monitor) === 0, null, { timeout: 30000 });
            await page.click('#sound');
            await page.waitForFunction(() => soundOn && peak(monitor) > .001, null, { timeout: 30000 });
            await page.evaluate(() => setOption('scopeLevel', 30));
            await page.evaluate(() => { sim.t = 1346; setSpeed(2); });
            await page.waitForFunction(() => lastCue().offset >= 16 && lastCue().duration < .2 && peak(monitor) > .0005, null, { timeout: 30000 });
            await page.evaluate(() => { sim.t = 1361; setSpeed(1); });
            await page.waitForFunction(() => document.body.classList.contains('transit') && peak(monitor) > .001 && peak(ordinary) === 0, null, { timeout: 30000 });
            await page.waitForFunction(() => sim.t < 5 && musicBus.gain.value > .25 && peak(ordinary) > .001, null, { timeout: 30000 });
            assert(await page.evaluate(() => !document.body.classList.contains('transit') && !sim.focus));
            await page.evaluate(() => { sim.t = 1245; });
            await page.waitForFunction(() => musicBus.gain.value === 0 && peak(ordinary) === 0 && peak(monitor) > .001, null, { timeout: 30000 });
            await page.click('#sound');
            await page.click('#scope');
            await page.waitForFunction(() => peak(monitor) === 0 && !soundOn && !signalscope.active, null, { timeout: 30000 });
            await page.waitForFunction(() => audio.state === 'suspended', null, { timeout: 30000 });
            await page.click('#scope');
            assert(await page.evaluate(() => !soundOn && signalscope.active && audio.state === 'suspended'));
            await page.click('#sound');
            await page.waitForFunction(() => audio.state === 'running' && peak(monitor) > .005 && peak(ordinary) === 0, null, { timeout: 30000 });
            await page.evaluate(() => { sim.t = 200; focusBody('brittle'); });
            await page.waitForFunction(() => musicBus.gain.value > .29 && peak(ordinary) > .001 && sim.focus === 'brittle', null, { timeout: 30000 });
            assert(await page.evaluate(() => soundOn && signalscope.active));
            await page.click('#time');
            await page.waitForFunction(() => !$('timeline').hidden, null, { timeout: 30000 });
            await page.fill('#seek', '1234');
            await page.waitForFunction(() => !finale.active && peak(ordinary) > .001, null, { timeout: 30000 });
            // 75726c3: entering the finale ramps the ambience out over ~3 seconds.
            await page.waitForFunction(() => finale.active && lastCue().offset < .3 && ambience.gain.value > 0, null, { timeout: 30000 });
            const startFade = await page.evaluate(() => ambience.gain.value);
            await page.waitForTimeout(650);
            assert(await page.evaluate(start => ambience.gain.value > 0 && ambience.gain.value < start, startFade), '进入尾声时环境音应约 3 秒淡出');
            await page.waitForFunction(() => ambience.gain.value === 0 && peak(ordinary) === 0, null, { timeout: 30000 });
            await page.fill('#seek', '1300');
            await page.waitForFunction(() => lastCue().offset > 64 && lastCue().offset < 66 && peak(monitor) > .001, null, { timeout: 30000 });
            await page.fill('#seek', '300');
            await page.waitForFunction(() => !finale.active && peak(ordinary) > .001, null, { timeout: 30000 });
            await page.click('#time');
            await page.waitForFunction(() => $('timeline').hidden, null, { timeout: 30000 });
            // #ensemble only appears once all five explorers have been discovered.
            await page.evaluate(() => { sim.paused = true; sim.t = 0; reset(); pauseState(); });
            await page.waitForFunction(() => !!frozenKey && sim.t === 0, null, { timeout: 30000 });
            for (const id of ['ember', 'rock', 'brittle', 'giant', 'dark']) {
              await page.mouse.move(...await page.evaluate(id => [byId[id].sx, byId[id].sy], id));
              await page.waitForFunction(id => localStorage.getItem('outerwilds.signalscope.discoveries')?.split(',').includes(id), id, { timeout: 30000 });
            }
            assert(await page.isVisible('#ensemble'), '发现五位探险家后 #ensemble 才出现');
            await page.evaluate(() => { sim.paused = false; pauseState(); });
            await page.click('#ensemble');
            await page.click('#scope');
            await page.waitForFunction(() => !signalscope.active && soundOn && peak(ordinary) > .001, null, { timeout: 30000 });
            await page.evaluate(() => { sim.t = 1241; });
            await page.waitForFunction(() => musicBus.gain.value === 0 && peak(ordinary) === 0 && peak(monitor) > .001, null, { timeout: 30000 });
            await page.evaluate(() => { sim.t = 300; });
            await page.waitForFunction(() => musicBus.gain.value > .29 && peak(ordinary) > .001, null, { timeout: 30000 });
            await page.click('#ensemble');
            await page.waitForFunction(() => !signalscope.enabled && audio.state === 'running' && peak(monitor) > .001, null, { timeout: 30000 });
            assertClean(state, base);
          });

        } finally {
          await audioRun.context.close().catch(() => {});
        }
      }

      if (enabled('O')) await step('O. 过场画面：固定太阳焦距、坍缩/新星/白屏/面具/眼孔、openingFrame 预览一致性、倒回、竖屏与下一轮回总览', async () => {
        const pass = await openPage(browser, { deviceScaleFactor: 1 });
        try {
          const page = pass.page;
          const state = pass.state;
          await page.goto(base + '/', { waitUntil: 'load' });
          await ready(page);
          await page.evaluate(() => { setOption('autoHide', false); setOption('level', 0); });
          await page.evaluate(() => {
            sim.paused = true; sim.t = schedule.collapse;
            focusBody('sun'); pauseState(); hideInterface(true);
          });
          await page.waitForFunction(() => !!frozenKey, null, { timeout: 30000 });
          const at = async t => {
            await page.evaluate(t => { sim.t = t; }, t);
            await page.waitForFunction(t => frozenKey.startsWith(t + '|'), t, { timeout: 30000 });
            return page.evaluate(() => {
              const w = screenMap.width, h = screenMap.height;
              const pixels = ctx.getImageData(0, 0, w, h).data;
              const center = 4 * (Math.floor(h / 2) * w + Math.floor(w / 2));
              const rgb = Array.from(pixels.subarray(center, center + 3));
              let white = 0, ink = 0;
              for (let i = 0; i < pixels.length; i += 76) {
                if (pixels[i] > 230 && pixels[i + 1] > 230 && pixels[i + 2] > 230) white++;
                if (pixels[i] > 24 && pixels[i + 3] > 160) ink++;
              }
              return { rgb, r: byId.sun.sr, white: white * 19 / (w * h), ink: ink * 19 / (w * h),
                passage: document.body.classList.contains('transit') };
            });
          };
          const giant = await at(1320), core = await at(1329.95);
          assert(core.r < .08 * giant.r && giant.rgb[0] > giant.rgb[2] * 2, '坍缩时太阳应固定取景并变红: ' + JSON.stringify([giant, core]));
          const burst = await at(1332), front = await at(1346);
          assert(burst.white > 0 && front.white > burst.white * 30, '新星白屏应扩散: ' + JSON.stringify([burst, front]));
          const wash = await at(1354), dark = await at(1357.65);
          assert(wash.passage && wash.white > .99 && dark.ink === 0, '白屏后应进入面具暗场: ' + JSON.stringify([wash, dark]));
          const mask = await at(1361.45), eye = await at(1362.65);
          assert(mask.ink > .04 && mask.rgb[0] < 20 && eye.rgb[0] > eye.rgb[2] * 2, '面具与眼孔画面异常: ' + JSON.stringify([mask, eye]));
          await at(1363.26);
          // bc7e3cd: the opening shows the real next-loop frame (openingFrame),
          // with no flash, glow or filaments composited over its central half.
          assert(await page.evaluate(() => {
            const opening = openingFrame.canvas.getContext('2d');
            const w = screenMap.width, h = screenMap.height;
            const pixels = c => c.getImageData(w / 4, h / 4, w / 2, h / 2).data;
            const preview = pixels(opening);
            return pixels(ctx).every((value, i) => Math.abs(value - preview[i]) < 2);
          }), '眼孔中央应露出与 openingFrame 完全一致的新循环画面');
          const rewind = await at(1320);
          assert(!rewind.passage && Math.abs(rewind.r - giant.r) < .1 && await page.evaluate(() => sim.focus === 'sun' && !openingFrame), '倒回坍缩时刻应恢复同一太阳焦距并清除 openingFrame: ' + JSON.stringify([giant, rewind]));
          assertClean(state, base);
          await page.setViewportSize({ width: 390, height: 844 });
          await page.waitForFunction(() => turned === true && W === 844 && H === 390, null, { timeout: 30000 });
          const portrait = await at(1361.45);
          assert(portrait.passage && portrait.ink > .03, '竖屏面具应保持遮幅: ' + JSON.stringify(portrait));
          await page.evaluate(() => { sim.t = LOOP - .08; sim.paused = false; pauseState(); });
          await page.waitForFunction(() => sim.t < 4 && !sim.focus && !document.body.classList.contains('transit'), null, { timeout: 30000 });
          assert(await page.evaluate(() => view.z === 1 && !blend && sim.moon === 3), '面具后应直接回到下一轮总览');
          await page.setViewportSize({ width: 1440, height: 840 });
          await page.waitForFunction(() => !turned && W === 1440 && H === 840, null, { timeout: 30000 });
          assertClean(state, base);
          expectRequested(state, LOCAL_ASSETS);
        } finally {
          await pass.context.close().catch(() => {});
        }
      });

      if (enabled('P') || enabled('Q')) {
        const render = await openPage(browser);
        try {
          const page = render.page;
          const state = render.state;
          await page.goto(base + '/', { waitUntil: 'load' });
          await ready(page);

          if (enabled('P')) await step('P. 末段遮挡与探测器深度：超新星波前/粒子被天体深度遮挡、聚焦近景与倒回；探测器发射光晕被深巨星遮挡', async () => {
            await resetState(page, { t: 0, moon: 3 });
            // Upstream nova.js inherits the default real-distance view; the
            // shared local resetState switches to the diagram for other groups.
            await page.evaluate(() => setOption('realScale', true));
            await page.evaluate(() => {
              sim.paused = true; sim.t = 1342.7; reset(); pauseState(); setOption('autoHide', false); hideInterface(true);
            });
            await page.waitForFunction(() => !!frozenKey, null, { timeout: 30000 });
            const frame = async t => {
              await page.evaluate(t => { sim.t = t; frozenKey = ''; }, t);
              await page.waitForFunction(t => frozenKey.startsWith(t + '|'), t, { timeout: 30000 });
              return page.evaluate(() => {
                const e = byId.ember, p = ctx.getImageData(e.sx * dpr, e.sy * dpr, 1, 1).data;
                const R = display(waveRadius(sim.t), waveRadius(sim.t) * .03) * scale / max(.08, byId.sun.w);
                return { rgb: Array.from(p).slice(0, 3), over: R - hypot(e.sx - byId.sun.sx, e.sy - byId.sun.sy), depth: e.depth };
              });
            };
            // The screen-space disc already covers Ember Twin, but its near
            // shell is still behind the planet: the body must remain visible.
            const inside = await frame(1342.78);
            assert(inside.over > 0, '波前屏幕圆盘此时应已覆盖余烬双星: ' + JSON.stringify(inside));
            assert(inside.rgb[0] > inside.rgb[2] && inside.rgb[0] > 45, '波前尚未吞没时余烬双星应仍可见: ' + JSON.stringify(inside));
            const swallowed = await frame(1342.86);
            assert(swallowed.rgb[2] > 200 && swallowed.rgb[1] > 150, '波前越过后应吞没余烬双星: ' + JSON.stringify(swallowed));
            // Focused close-up: the same depth rule applies.
            await page.evaluate(() => { focusBody('ember'); sim.t = 1342.5; frozenKey = ''; });
            await page.waitForFunction(() => sim.focus === 'ember' && blend > .999 && !!frozenKey, null, { timeout: 30000 });
            let focusPixel = await page.evaluate(() => { const e = byId.ember, p = ctx.getImageData(e.sx * dpr, e.sy * dpr, 1, 1).data; return Array.from(p).slice(0, 3); });
            assert(focusPixel[0] > focusPixel[2], '聚焦近景中波前到达前余烬双星仍在前景: ' + JSON.stringify(focusPixel));
            await page.evaluate(() => { sim.t = 1344; frozenKey = ''; });
            await page.waitForFunction(() => frozenKey.startsWith('1344|'), null, { timeout: 30000 });
            focusPixel = await page.evaluate(() => { const e = byId.ember, p = ctx.getImageData(e.sx * dpr, e.sy * dpr, 1, 1).data; return Array.from(p).slice(0, 3); });
            assert(focusPixel[2] > 200 && focusPixel[1] > 150, '波前表面越过后应吞没聚焦的余烬双星: ' + JSON.stringify(focusPixel));
            // Particle/veil layer: switching the 2D burst off must not change a
            // pixel of the still-visible part of Ember Twin, while it does change sky pixels.
            await page.evaluate(() => { sim.t = 1343; reset(); hideInterface(true); frozenKey = ''; });
            await page.waitForFunction(() => !sim.focus && frozenKey.startsWith('1343|'), null, { timeout: 30000 });
            await page.evaluate(() => { window.__novaFrame = ctx.getImageData(0, 0, screenMap.width, screenMap.height).data; });
            await page.evaluate(() => { window.__novaBurst = supernova.burst; supernova.burst = () => {}; frozenKey = ''; });
            await page.waitForFunction(() => frozenKey.startsWith('1343|'), null, { timeout: 30000 });
            const particles = await page.evaluate(() => {
              const a = window.__novaFrame, d = ctx.getImageData(0, 0, screenMap.width, screenMap.height).data;
              const e = byId.ember, sx = e.sx * dpr, sy = e.sy * dpr, r = e.sr * dpr;
              let diff = 0, inBody = 0;
              for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - a[i]) + Math.abs(d[i + 1] - a[i + 1]) + Math.abs(d[i + 2] - a[i + 2]) > 8) {
                diff++; const p = i >> 2, x = p % screenMap.width, y = (p / screenMap.width) | 0;
                if ((x - sx) ** 2 + (y - sy) ** 2 < r * r) inBody++;
              }
              return { diff, inBody };
            });
            await page.evaluate(() => { supernova.burst = window.__novaBurst; delete window.__novaBurst; delete window.__novaFrame; frozenKey = ''; });
            await page.waitForFunction(() => frozenKey.startsWith('1343|'), null, { timeout: 30000 });
            assert(particles.diff > 0, '爆发粒子层应仍在天空可见: ' + JSON.stringify(particles));
            assert.equal(particles.inBody, 0, '尘埃与光晕不应画在仍可见的余烬双星身上: ' + JSON.stringify(particles));
            // bc7e3cd probe-depth: with seed 485 the launched probe passes behind Giant's Deep.
            await page.evaluate(() => {
              sim.paused = true; sim.t = .6; reset(); pauseState();
              setOption('autoHide', false); hideInterface(true); cycle.begin(485); frozenKey = '';
            });
            await page.waitForFunction(() => !!frozenKey, null, { timeout: 30000 });
            const hidden = await page.evaluate(() => {
              const st = launchState(byId.probe), sp = screenPoint(st.scout), e = byId.giant;
              const px = ctx.getImageData(sp.sx * dpr, sp.sy * dpr, 1, 1).data;
              return { rgb: Array.from(px).slice(0, 3), d: hypot(sp.sx - e.sx, sp.sy - e.sy), sr: e.sr,
                front: originDepth + e.depth * scale > originDepth + st.scout.depth * scale };
            });
            assert(hidden.d < hidden.sr && hidden.front, '探测器应位于深巨星圆盘内且在其后方: ' + JSON.stringify(hidden));
            assert(hidden.rgb[0] < 120 && hidden.rgb[1] < 160, '前景行星应遮挡探测器的紫色光晕: ' + JSON.stringify(hidden.rgb));
            await page.evaluate(() => { sim.t = 2; frozenKey = ''; });
            await page.waitForFunction(() => frozenKey.startsWith('2|'), null, { timeout: 30000 });
            const visible = await page.evaluate(() => {
              const st = launchState(byId.probe), sp = screenPoint(st.scout);
              // At 0.5x DPR the white core is sub-pixel; sample a tiny box around
              // the scout and take its brightest pixel (the glow is lighter-blended).
              const x = Math.round(sp.sx * dpr) - 4, y = Math.round(sp.sy * dpr) - 4;
              const data = ctx.getImageData(x, y, 9, 9).data;
              let best = [0, 0, 0], bestSum = 0;
              for (let i = 0; i < data.length; i += 4) {
                const sum = data[i] + data[i + 1] + data[i + 2];
                if (sum > bestSum) { bestSum = sum; best = Array.from(data.subarray(i, i + 3)); }
              }
              return best;
            });
            assert(visible[0] > 150 && visible[1] > 100 && visible[2] > 170, '飞出遮挡后探测器发射光晕应正常可见: ' + JSON.stringify(visible));
            assertClean(state, base);
          });

          if (enabled('Q')) await step('Q. 交互相机与 hover 深度：leaveFocus 恢复聚焦前视角、目标切换、eclipse 返回、reset、阴影部分命中、共享声部与选中框深度（WebGL+软件）', async () => {
            await resetState(page, { t: 0, moon: 3 });
            const settleOn = id => page.waitForFunction(id => sim.focus === (id || null) && !!frozenKey && frozenKey.split('|')[2] === (id || ''), id || null, { timeout: 30000 });
            const point = id => page.evaluate(id => [byId[id].sx, byId[id].sy], id);
            await page.evaluate(() => {
              sim.paused = true; sim.t = 0; pauseState(); setOption('autoHide', false);
              Object.assign(goal, { yaw: TAU + .45, pitch: -.33, z: 1.52, dx: 90, dy: -40 });
              Object.assign(view, goal); frozenKey = '';
            });
            await settleOn(null);
            const start = await page.evaluate(() => ({ ...view }));
            await page.mouse.click(...await point('giant'));
            await settleOn('giant');
            await page.evaluate(() => {
              inspect.yaw = .44; inspect.pitch = -.25; inspect.zoom = 1.3;
              focusBody('rock', true);
            });
            await settleOn('rock');
            await page.keyboard.press('Escape');
            await settleOn(null);
            assert.deepEqual(await page.evaluate(() => ({ ...view })), start, 'Escape 应恢复首次聚焦前的视角');
            await page.evaluate(() => focusBody('stranger'));
            await settleOn('stranger');
            await page.click('#approach');
            await page.click('#detail .close');
            await settleOn(null);
            assert.deepEqual(await page.evaluate(() => ({ ...view })), start, '关闭详情应恢复首次聚焦前的视角');
            await page.click('#reset');
            await page.waitForFunction(() => view.z === 1 && !!frozenKey, null, { timeout: 30000 });
            assert(await page.evaluate(() => view.dx === 0 && view.dy === 0 && view.pitch === 0 && view.yaw === 0), 'reset 应回到 homeView');
            assert(await page.isHidden('#detail'));
            // Shadow priority + partial-hit tolerance: the eclipse owns a slightly
            // larger hit disc than its silhouette while the Sun's rim stays the Sun.
            await page.evaluate(() => {
              setOption('labels', false);
              goal.yaw = strangerYaw; goal.pitch = Math.asin(strangerTilt) - Math.asin(base);
              Object.assign(view, goal); frozenKey = '';
            });
            await settleOn(null);
            const [x, y] = await point('stranger');
            const radius = await page.evaluate(() => byId.stranger.sr);
            assert(await page.evaluate(() => hit(byId.sun.sx, byId.sun.sy, true) === 'stranger' &&
              hit(byId.sun.sx + byId.sun.sr - 2, byId.sun.sy, true) === 'sun'), '阴影中心应优先命中，太阳边缘应回退到太阳');
            await page.mouse.move(x + radius + 4, y);
            await page.waitForFunction(() => sim.hover === 'stranger', null, { timeout: 30000 });
            await page.mouse.click(x + radius + 4, y);
            await settleOn('stranger');
            await page.mouse.click(5, 5);
            await settleOn(null);
            assert(await page.evaluate(() => byId.stranger.visible && hypot(byId.stranger.sx - byId.sun.sx, byId.stranger.sy - byId.sun.sy) < .01), '离开聚焦应回到遮挡视角');
            // Timber Hearth's bramble seed shares Feldspar's harmonica; directing
            // the receiver to a neighbour must not switch focus.
            await page.evaluate(() => { reset(); Object.assign(view, goal); frozenKey = ''; });
            await settleOn(null);
            await page.click('#scope');
            await page.mouse.click(...await point('timber'));
            await settleOn('timber');
            for (const [id, name] of [['timber', '费尔德斯巴'], ['rock', '埃斯科'], ['timber', '费尔德斯巴']]) {
              await page.mouse.move(...await point(id));
              await page.waitForFunction(name => sim.focus === 'timber' && $('identified').textContent.endsWith(name), name, { timeout: 30000 });
            }
            assert.equal(await page.locator('#discoveries .found[data-id=dark]').count(), 1, '木炉星声部应记为发现费尔德斯巴');
            await page.click('#scope');
            await page.waitForFunction(() => !signalscope.active, null, { timeout: 30000 });
            // Hover brackets are tracks, so they respect the mesh depth on both renderers.
            const hoverBrackets = () => page.evaluate(() => {
              reset(); sim.paused = true; sim.t = 0; setOption('autoHide', false); setOption('orbits', false);
              Object.assign(view, goal); blend = 0; layout(); positionCamera();
              const c = surface(200);
              const sample = depth => {
                c.clearRect(0, 0, 200, 200);
                scene3D.begin(c, 200, 200, 1, 0, null, { cx: 100, cy: 100, invF: 0, depthRate: .001 });
                scene3D.draw('sun', 100, 100, 60);
                if (depth) {
                  sim.hover = 'timber';
                  Object.assign(byId.timber, { sx: 100, sy: 100, depth });
                  drawHover();
                }
                scene3D.end();
                return c.getImageData(0, 0, 200, 200).data;
              };
              const ref = sample(0);
              const delta = depth => sample(depth).reduce((n, x, i) => n + Number(Math.abs(x - ref[i]) > 10), 0);
              return [scene3D.accelerated, delta(160), delta(-160)];
            });
            const hw = await hoverBrackets();
            assert(hw[0] === true && hw[1] > 25 && hw[2] === 0, 'WebGL hover 选中框应按深度遮挡: ' + JSON.stringify(hw));
            await page.addInitScript(() => {
              const get = HTMLCanvasElement.prototype.getContext;
              HTMLCanvasElement.prototype.getContext = function (id, ...args) { return id === 'webgl2' ? null : get.call(this, id, ...args); };
            });
            await page.reload();
            await page.waitForFunction(() => typeof scene3D !== 'undefined' && typeof frozenKey !== 'undefined' && sim.paused === true, null, { timeout: 30000 });
            const sw = await hoverBrackets();
            assert(sw[0] === false && sw[1] > 25 && sw[2] === 0, '软件渲染 hover 选中框应按深度遮挡: ' + JSON.stringify(sw));
            assertClean(state, base);
            expectRequested(state, LOCAL_ASSETS);
          });
        } finally {
          await render.context.close().catch(() => {});
        }
      }

      if (enabled('R')) await step('R. 信号发现设置：hideMarks 联动、发现标记计数、重置发现进度、localStorage 重载与 #ensemble 门槛', async () => {
        const config = await openPage(browser);
        try {
          const page = config.page;
          const state = config.state;
          await page.goto(base + '/', { waitUntil: 'load' });
          await ready(page);
          await page.evaluate(() => { sim.paused = true; sim.t = 0; reset(); pauseState(); setOption('autoHide', false); });
          await page.waitForFunction(() => !!frozenKey, null, { timeout: 30000 });
          assert(await page.evaluate(() => 'hideMarks' in options && !options.hideMarks && !$('hideMarks').checked && !!$('resetDiscoveries')));
          const displays = () => page.evaluate(() => ['discoveries', 'signalList', 'signalHeading'].map(id => getComputedStyle($(id)).display));
          assert((await displays()).every(x => x !== 'none'), '默认发现标记应可见');
          await page.click('#settings');
          await page.waitForFunction(() => !$('options').hidden, null, { timeout: 30000 });
          await page.check('#hideMarks');
          assert(await page.evaluate(() => options.hideMarks && $('hideMarks').checked && document.body.classList.contains('hideMarks')));
          assert((await displays()).every(x => x === 'none'), '隐藏发现标记后三处标记均应 display:none');
          await page.click('#settings');
          await page.waitForFunction(() => $('options').hidden, null, { timeout: 30000 });
          await page.click('#settings');
          await page.waitForFunction(() => !$('options').hidden, null, { timeout: 30000 });
          await page.uncheck('#hideMarks');
          await page.click('#settings');
          await page.waitForFunction(() => $('options').hidden, null, { timeout: 30000 });
          assert((await displays()).every(x => x !== 'none'), '取消隐藏后标记应重新显示');
          // Seed a partially completed discovery state and reload it from storage.
          await page.evaluate(() => localStorage.setItem('outerwilds.signalscope.discoveries', 'ember,rock,brittle,giant,dark'));
          await page.reload();
          await page.waitForFunction(() => sim.paused && !!frozenKey, null, { timeout: 30000 });
          await page.evaluate(() => { sim.paused = true; sim.t = 0; pauseState(); setOption('autoHide', false); reset(); });
          await page.waitForFunction(() => !!frozenKey, null, { timeout: 30000 });
          assert.equal(await page.locator('#signalList .found').count(), 5);
          assert(await page.isVisible('#ensemble'));
          assert.equal(await page.textContent('#ensemble span'), 'Travelers');
          await page.click('#settings');
          await page.waitForFunction(() => !$('options').hidden, null, { timeout: 30000 });
          await page.click('#resetDiscoveries');
          assert.equal(await page.evaluate(() => localStorage.getItem('outerwilds.signalscope.discoveries')), null);
          assert.equal(await page.locator('#signalList .found').count(), 0);
          assert(await page.isHidden('#ensemble'));
          assert.equal(await page.textContent('#ensemble span'), 'Travelers');
          await page.click('#settings');
          await page.waitForFunction(() => $('options').hidden, null, { timeout: 30000 });
          // Reset survives a reload.
          await page.reload();
          await page.waitForFunction(() => sim.paused && !!frozenKey, null, { timeout: 30000 });
          await page.evaluate(() => { sim.paused = true; sim.t = 0; pauseState(); setOption('autoHide', false); });
          await page.waitForFunction(() => !!frozenKey, null, { timeout: 30000 });
          assert.equal(await page.locator('#signalList .found').count(), 0);
          assert(await page.isHidden('#ensemble'));
          assertClean(state, base);
          expectRequested(state, LOCAL_ASSETS);
        } finally {
          await config.context.close().catch(() => {});
        }
      });

      if (enabled('S')) await step('S. 剧透与发现状态：陌生者号位置/幽禁者音乐两把 key、14→15 项目录、隐藏 secret 标记、signalHint 纯文字、每次到达 6 秒光晕、消失后仍可收听、重置与移除追踪', async () => {
        const audit = await openPage(browser);
        try {
          const page = audit.page;
          const state = audit.state;
          await page.addInitScript(() => {
            window.stems = [];
            const connect = AudioNode.prototype.connect;
            AudioNode.prototype.connect = function (node, ...rest) {
              if (this instanceof AudioBufferSourceNode) stems.push({ source: this, gain: node.gain });
              return connect.call(this, node, ...rest);
            };
          });
          await page.goto(base + '/', { waitUntil: 'load' });
          await ready(page);
          const point = id => page.evaluate(id => [byId[id].sx, byId[id].sy], id);
          const label = id => page.locator('#entries [data-id="' + id + '"]');
          const musicKey = 'outerwilds.signalscope.discoveries', locationKey = 'outerwilds.discoveries.locations';
          await page.evaluate(() => {
            sim.paused = true; sim.t = 0; reset(); pauseState();
            setOption('autoHide', false); setOption('labels', true); setOption('realScale', true);
          });
          await page.waitForFunction(() => !!frozenKey, null, { timeout: 30000 });
          await page.evaluate(([music, locations]) => {
            try { localStorage.removeItem(music); localStorage.removeItem(locations); } catch {}
          }, [musicKey, locationKey]);
          await page.reload();
          await page.waitForFunction(() => sim.paused && !!frozenKey, null, { timeout: 30000 });
          await page.evaluate(() => { sim.paused = true; sim.t = 0; pauseState(); setOption('autoHide', false); });
          await page.waitForFunction(() => !!frozenKey, null, { timeout: 30000 });

          // 1. Stranger starts hidden from the catalog and has a persistent discovery state.
          assert.equal(await label('stranger').count(), 0);
          assert.equal(await page.locator('#entries button').count(), 14);
          assert(!(await page.locator('#atlas').innerText()).includes('深空信号'));
          assert.equal(await page.locator('#signalList [data-id=stranger].found').count(), 0);
          // Undiscovered secret players show neither a question mark nor a placeholder marker.
          for (const list of ['#discoveries', '#signalList']) for (const id of ['sixth', 'stranger']) {
            const marker = page.locator(list + ' [data-id="' + id + '"]');
            assert.equal(await marker.evaluate(el => el.hidden), true);
            assert.equal(await marker.textContent(), '');
          }
          for (const list of ['#discoveries', '#signalList']) {
            assert.equal(await page.locator(list + ' .voice').evaluateAll(nodes => nodes.filter(node => !node.hidden).length), 5);
            assert(!(await page.locator(list).innerText()).includes('???'));
          }
          await page.click('#atlas');
          await page.waitForFunction(() => !$('catalog').hidden, null, { timeout: 30000 });
          await page.click('#atlas');
          await page.waitForFunction(() => $('catalog').hidden, null, { timeout: 30000 });
          // Deep Space Satellite no longer offers the anomaly shortcut.
          await page.evaluate(() => focusBody('deep'));
          await page.waitForFunction(() => sim.focus === 'deep' && !!frozenKey, null, { timeout: 30000 });
          assert.equal(await page.locator('#eventJump').isVisible(), false);
          assert.equal((await page.locator('#eventInfo').innerText()).includes('查看异常影像'), false);
          assert.match(await page.textContent('#eventText'), /轨道角度/);
          // White Hole Station no longer offers tower tracking.
          await page.evaluate(() => focusBody('white'));
          await page.waitForFunction(() => sim.focus === 'white' && !!frozenKey, null, { timeout: 30000 });
          assert.equal(await page.locator('#towerJump').count(), 0);
          // Brittle Hollow has no tower shortcut or marker either, and never auto-follows.
          await page.evaluate(() => focusBody('brittle'));
          await page.waitForFunction(() => sim.focus === 'brittle' && !!frozenKey, null, { timeout: 30000 });
          assert.equal(await page.locator('#towerJump').count(), 0);
          assert.equal(await page.evaluate(() => !('followTower' in sim) && typeof markTower === 'undefined'), true);
          await page.evaluate(() => { sim.t = cycle.events.find(g => g.tower).arrival + 1; frozenKey = ''; });
          await page.waitForFunction(() => !!frozenKey && sim.t > 900, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.focus), 'brittle');
          // Approach discovers the Stranger's location only, never the Prisoner's music.
          await page.evaluate(() => { reset(); setOption('realScale', false); });
          await page.waitForFunction(() => !sim.focus && !!frozenKey, null, { timeout: 30000 });
          await page.evaluate(() => focusBody('stranger'));
          await page.waitForFunction(() => sim.focus === 'stranger' && !!frozenKey, null, { timeout: 30000 });
          assert.equal(await page.textContent('#detail h2'), '遮日异常');
          assert.equal(await page.locator('#approach').isVisible(), true);
          assert.equal(await page.locator('#signalList [data-id=stranger].found').count(), 0);
          await page.click('#approach');
          await page.waitForFunction(() => sim.inside && !!frozenKey && frozenKey.split('|')[5] === 'true', null, { timeout: 30000 });
          assert.equal(await page.textContent('#detail h2'), '陌生者号');
          assert.equal(await page.evaluate(key => localStorage.getItem(key), locationKey), 'stranger');
          assert.equal(await page.evaluate(key => localStorage.getItem(key), musicKey), null);
          assert.equal(await page.evaluate(() => signalscope.hasLocation('stranger') && !signalscope.hasDiscovered('stranger')), true);
          assert.equal(await page.locator('#signalList [data-id=stranger]').evaluate(el => el.hidden), true);
          assert.equal(await page.locator('#discoveries [data-id=stranger]').evaluate(el => el.hidden), true);
          assert.equal(await page.locator('#discoveries [data-id=stranger].found').count(), 0);
          assert.equal(await page.evaluate(() => names.get('stranger').textContent), '陌生者号');
          await page.evaluate(() => reset());
          await page.waitForFunction(() => !sim.focus && !!frozenKey, null, { timeout: 30000 });
          await page.click('#atlas');
          await page.waitForFunction(() => !$('catalog').hidden, null, { timeout: 30000 });
          assert.equal(await label('stranger').count(), 1);
          assert.equal((await label('stranger').innerText()).trim(), '陌生者号');
          await page.click('#atlas');
          await page.waitForFunction(() => $('catalog').hidden, null, { timeout: 30000 });
          // Restarting the loop keeps it discovered.
          await page.evaluate(() => { restartLoop(); sim.t = 0; sim.paused = true; pauseState(); });
          await page.waitForFunction(() => !!frozenKey && sim.t === 0, null, { timeout: 30000 });
          await page.click('#atlas');
          await page.waitForFunction(() => !$('catalog').hidden, null, { timeout: 30000 });
          assert.equal(await label('stranger').count(), 1);
          assert.equal(await page.locator('#signalList [data-id=stranger]').evaluate(el => el.hidden), true);
          await page.click('#atlas');
          await page.waitForFunction(() => $('catalog').hidden, null, { timeout: 30000 });
          // Language switch updates the known name and survives reload.
          await page.evaluate(() => setOption('language', 'en'));
          assert.equal((await label('stranger').innerText()).trim(), 'The Stranger');
          await page.evaluate(() => setOption('language', 'zh-CN'));
          await page.reload();
          await page.waitForFunction(() => sim.paused && !!frozenKey, null, { timeout: 30000 });
          await page.evaluate(() => { sim.paused = true; sim.t = 0; pauseState(); setOption('autoHide', false); });
          await page.waitForFunction(() => !!frozenKey, null, { timeout: 30000 });
          await page.click('#atlas');
          await page.waitForFunction(() => !$('catalog').hidden, null, { timeout: 30000 });
          assert.equal(await label('stranger').count(), 1);
          assert.equal(await page.locator('#signalList [data-id=stranger]').evaluate(el => el.hidden), true);
          await page.click('#atlas');
          await page.click('#settings');
          await page.waitForFunction(() => !$('options').hidden, null, { timeout: 30000 });
          await page.click('#resetDiscoveries');
          assert.equal(await page.evaluate(keys => keys.map(k => localStorage.getItem(k)).join('|'), [musicKey, locationKey]), '|');
          assert.equal(await page.locator('#signalList [data-id=stranger]').evaluate(el => el.hidden), true);
          assert.equal(await page.evaluate(() => document.querySelectorAll('#entries [data-id=stranger]').length), 0);
          assert.equal(await page.evaluate(() => names.get('stranger').textContent), '遮日异常');
          await page.click('#settings');
          await page.waitForFunction(() => $('options').hidden, null, { timeout: 30000 });
          // The Prisoner is recorded only while the signalscope is active inside the Stranger.
          await page.evaluate(() => focusBody('stranger'));
          await page.waitForFunction(() => sim.focus === 'stranger' && !!frozenKey, null, { timeout: 30000 });
          await page.click('#approach');
          await page.waitForFunction(() => sim.inside && !!frozenKey && frozenKey.split('|')[5] === 'true', null, { timeout: 30000 });
          assert.equal(await page.evaluate(key => localStorage.getItem(key), locationKey), 'stranger');
          assert.equal(await page.evaluate(key => localStorage.getItem(key), musicKey), null);
          assert.equal(await page.locator('#discoveries [data-id=stranger]').evaluate(el => el.hidden), true);
          await page.click('#scope');
          await page.waitForFunction(() => stems.length === 7 && audio.state === 'running', null, { timeout: 300000 });
          await page.mouse.move(...await page.evaluate(() => [byId.stranger.sx, byId.stranger.sy]));
          await page.waitForFunction(([key]) => localStorage.getItem(key)?.split(',').includes('stranger'), [musicKey], { timeout: 30000 });
          await page.waitForFunction(() => $('identified').textContent === '已识别的信号：幽禁者', null, { timeout: 30000 });
          assert.equal(await page.locator('#signalList [data-id=stranger]').evaluate(el => el.hidden), false);
          assert.equal(await page.locator('#signalList [data-id=stranger]').textContent(), '幽禁者');
          assert.equal(await page.locator('#discoveries [data-id=stranger]').evaluate(el => el.hidden), false);
          assert.equal(await page.locator('#discoveries [data-id=stranger]').textContent(), '幽禁者');
          assert.equal(await page.evaluate(() => signalscope.hasLocation('stranger') && signalscope.hasDiscovered('stranger')), true);
          await page.click('#scope');
          await page.click('#settings');
          await page.waitForFunction(() => !$('options').hidden, null, { timeout: 30000 });
          await page.click('#resetDiscoveries');
          await page.click('#settings');
          await page.waitForFunction(() => $('options').hidden, null, { timeout: 30000 });
          assert.equal(await page.evaluate(keys => keys.map(k => localStorage.getItem(k)).join('|'), [musicKey, locationKey]), '|');
          assert.equal(await page.locator('#signalList [data-id=stranger]').evaluate(el => el.hidden), true);
          assert.equal(await page.locator('#discoveries [data-id=stranger]').evaluate(el => el.hidden), true);

          // 2. Solanum echo: plain text, six seconds, always returns, permanent reception.
          await page.reload();
          await page.evaluate(() => { sim.paused = true; sim.t = 0; sim.moon = 3; reset(); pauseState(); setOption('autoHide', false); });
          await page.waitForFunction(() => !!frozenKey && !!byId.quantum, null, { timeout: 30000 });
          const blinkTo = async sixth => {
            await page.evaluate(sixth => {
              const old = Math.random;
              Math.random = () => sixth ? .9999 : 0;
              blink();
              setTimeout(() => { Math.random = old; }, 320);
            }, sixth);
            await page.waitForFunction(sixth => (sim.moon === 5) === sixth && !$('shutter').classList.contains('shut') && !!frozenKey, sixth, { timeout: 30000 });
          };
          const first = await point('quantum');
          await blinkTo(true);
          await page.waitForFunction(() => !$('echo').hidden, null, { timeout: 30000 });
          const glow = await page.locator('#echo').boundingBox();
          assert(Math.hypot(glow.x + glow.width / 2 - first[0], glow.y + glow.height / 2 - first[1]) < 1);
          assert.equal(await page.evaluate(() => $('signalHint').tagName), 'DIV');
          assert.equal(await page.evaluate(() => $('signalHint').onclick), null);
          assert.equal(await page.evaluate(() => $('signalHint').querySelectorAll('button,kbd,svg').length), 0);
          assert.equal(await page.textContent('#signalHint'), '未识别的信号');
          assert.equal(await page.locator('#signalHint').isVisible(), true);
          assert.equal(await page.evaluate(() => getComputedStyle($('signalHint')).pointerEvents), 'none');
          await page.mouse.click(glow.x + glow.width / 2, glow.y + glow.height / 2);
          assert.equal(await page.evaluate(() => !signalscope.active), true);
          const shownAt = Date.now();
          await page.waitForTimeout(5400);
          assert.equal(await page.locator('#echo').isVisible(), true);
          assert.equal(await page.locator('#signalHint').isVisible(), true);
          await page.waitForFunction(() => $('echo').hidden && $('signalHint').hidden, null, { timeout: 1800 });
          assert(Date.now() - shownAt >= 5300 && Date.now() - shownAt < 7500, 'echo duration ' + (Date.now() - shownAt));
          assert.equal(await page.evaluate(() => signalscope.available('sixth')), true);
          // Reception continues at the old glow position after the visual disappears.
          await page.click('#scope');
          await page.waitForFunction(() => stems.length === 7 && audio.state === 'running', null, { timeout: 300000 });
          await page.mouse.move(first[0], first[1]);
          await page.waitForFunction(() => stems[5].gain.value > .4 && $('identified').textContent === '已识别的信号：所莱内姆', null, { timeout: 30000 });
          assert.equal(await page.locator('#echo').isVisible(), false);
          assert.equal(await page.locator('#signalHint').isVisible(), false);
          await page.waitForFunction(() => localStorage.getItem('outerwilds.signalscope.discoveries')?.split(',').includes('sixth'), null, { timeout: 30000 });
          await page.waitForTimeout(6300);
          assert(await page.evaluate(() => sim.moon === 5 && stems[5].gain.value > .4 && $('echo').hidden));
          // Discovered Solanum still gets a fresh glow each later arrival at the sixth location.
          await blinkTo(false);
          await page.waitForFunction(() => sim.moon !== 5 && !!byId.quantum && !!frozenKey, null, { timeout: 30000 });
          const second = await point('quantum');
          assert(Math.hypot(second[0] - first[0], second[1] - first[1]) > 20, 'moon should have moved');
          await blinkTo(true);
          await page.waitForFunction(() => !$('echo').hidden, null, { timeout: 30000 });
          const later = await page.locator('#echo').boundingBox();
          assert(Math.hypot(later.x + later.width / 2 - second[0], later.y + later.height / 2 - second[1]) < 1);
          assert.equal(await page.locator('#signalHint').isVisible(), false, '已发现后再次到达只显示光晕、不显示文字');
          const shownAgain = Date.now();
          await page.waitForTimeout(5300);
          assert.equal(await page.locator('#echo').isVisible(), true);
          await page.waitForFunction(() => $('echo').hidden, null, { timeout: 1800 });
          assert(Date.now() - shownAgain >= 5300 && Date.now() - shownAgain < 7500, 'second echo duration ' + (Date.now() - shownAgain));
          // The invisible signal remains audible at the new echo location too.
          await page.mouse.move(second[0], second[1]);
          await page.waitForFunction(() => stems[5].gain.value > .4 && signalscope.available('sixth'), null, { timeout: 30000 });
          await page.mouse.move(8, 8);
          await page.waitForFunction(() => stems[5].gain.value < .001, null, { timeout: 30000 });
          await page.click('#scope');
          // Reset clears Solanum too; the next arrival shows the text hint again.
          await page.click('#settings');
          await page.waitForFunction(() => !$('options').hidden, null, { timeout: 30000 });
          await page.click('#resetDiscoveries');
          await page.click('#settings');
          await page.waitForFunction(() => $('options').hidden, null, { timeout: 30000 });
          assert.equal(await page.locator('#signalList .found').count(), 0);
          assert.equal(await page.evaluate(() => localStorage.getItem('outerwilds.signalscope.discoveries')), null);
          await blinkTo(false);
          await page.waitForFunction(() => sim.moon !== 5 && !!byId.quantum && !!frozenKey, null, { timeout: 30000 });
          await blinkTo(true);
          await page.waitForSelector('#signalHint:not([hidden])');
          assert.equal(await page.textContent('#signalHint'), '未识别的信号');
          assertClean(state, base);
          expectRequested(state, LOCAL_ASSETS);
        } finally {
          await audit.context.close().catch(() => {});
        }
      });

      if (enabled('T')) await step('T. 太阳热浪与去聚焦暗化：早期太阳对流/边缘热浪（WebGL+软件）、聚焦 timber 时 brightness 全 1 且 #detail::before 仍有渐变', async () => {
        const solar = await openPage(browser, { deviceScaleFactor: 1 });
        try {
          const page = solar.page;
          const state = solar.state;
          await page.goto(base + '/', { waitUntil: 'load' });
          await ready(page);
          const settleFocus = async id => {
            await page.waitForFunction(id => sim.focus === id && blend > .999 && !!frozenKey, id, { timeout: 30000 });
          };
          const frame = async t => {
            await page.evaluate(t => { sim.t = t; frozenKey = ''; }, t);
            await page.waitForFunction(t => frozenKey.startsWith(t + '|'), t, { timeout: 30000 });
          };
          const diff = async other => page.evaluate(other => {
            const { sx, sy, sr } = byId.sun, scale = dpr, now = ctx.getImageData(0, 0, screenMap.width, screenMap.height).data;
            const old = window[other];
            let surface = 0, rim = 0;
            for (let i = 0; i < now.length; i += 4) {
              const delta = Math.abs(now[i] - old[i]) + Math.abs(now[i + 1] - old[i + 1]) + Math.abs(now[i + 2] - old[i + 2]);
              if (delta < 24) continue;
              const px = i >> 2, x = px % screenMap.width, y = (px / screenMap.width) | 0;
              const d = Math.hypot(x / scale - sx, y / scale - sy) / sr;
              if (d < .72) surface++;
              else if (d > 1.03 && d < 1.46) rim++;
            }
            return { surface, rim };
          }, other);
          await page.evaluate(() => {
            sim.paused = true; sim.t = 300; reset(); pauseState(); setOption('autoHide', false); focusBody('sun');
          });
          await settleFocus('sun');
          assert.equal(await page.evaluate(() => scene3D.accelerated), true, 'the hardware renderer should be active for the main sun study');
          await page.evaluate(() => { window.__sunEarly = ctx.getImageData(0, 0, screenMap.width, screenMap.height).data; });
          await frame(303.4);
          const moving = await diff('__sunEarly');
          assert(moving.surface > 1800, 'early convection should move visibly across the solar disc: ' + JSON.stringify(moving));
          assert(moving.rim > 450, 'heat waves should keep rolling beyond the quiet limb: ' + JSON.stringify(moving));
          await page.evaluate(() => { delete window.__sunEarly; });
          // Staying close to one object must not turn the other bodies into scenery.
          await page.evaluate(() => { focusBody('timber'); sim.t = 300; layout(); positionCamera(); draw(sim.t); });
          const lighting = await page.evaluate(() => {
            const brightness = bodies.filter(b => typeof b.brightness === 'number').map(b => [b.id, b.brightness]);
            const veil = getComputedStyle(document.querySelector('#detail'), '::before').backgroundImage;
            return { brightness, veil };
          });
          assert(lighting.brightness.length > 2, JSON.stringify(lighting));
          assert(lighting.brightness.every(([, value]) => value === 1), 'non-focused bodies should stay undimmed: ' + JSON.stringify(lighting.brightness));
          assert.match(lighting.veil, /gradient/, 'the dark backing behind the caption should remain');
          // The fallback renderer shares the Canvas heat layer; confirm it too.
          await page.addInitScript(() => {
            const proto = HTMLCanvasElement.prototype, get = proto.getContext;
            proto.getContext = function (id, ...args) { return id === 'webgl2' ? null : get.call(this, id, ...args); };
          });
          await page.reload();
          await page.evaluate(() => {
            sim.paused = true; sim.t = 300; reset(); pauseState(); setOption('autoHide', false); focusBody('sun');
          });
          await settleFocus('sun');
          assert(await page.evaluate(() => !scene3D.accelerated), 'the software renderer should be active');
          await page.evaluate(() => { window.__sunSoft = ctx.getImageData(0, 0, screenMap.width, screenMap.height).data; });
          await frame(303.4);
          const software = await diff('__sunSoft');
          assert(software.surface > 1800, 'software sun should remain animated: ' + JSON.stringify(software));
          assert(software.rim > 450, 'software hosts should receive the rolling heat layer: ' + JSON.stringify(software));
          await page.evaluate(() => { delete window.__sunSoft; });
          assertClean(state, base);
          expectRequested(state, LOCAL_ASSETS);
        } finally {
          await solar.context.close().catch(() => {});
        }
      });
    }
  } catch (error) {
    const message = String((error && error.message) || error);
    results.push({ name: '运行器异常', ok: false, ms: 0, error: message });
    console.error('FAIL  运行器异常: ' + message);
    if (process.env.DEBUG) console.error(error && error.stack ? error.stack : error);
  } finally {
    if (hardTimer) clearTimeout(hardTimer);
    if (browser) await browser.close().catch(() => {});
    if (serverInfo) await closeServer(serverInfo.server);
  }

  const failed = results.filter(result => !result.ok);
  console.log('\n================ 测试汇总 ================');
  for (const result of results) {
    console.log((result.ok ? 'PASS' : 'FAIL') + '  ' + result.name + (result.ok ? '' : '  → ' + result.error));
  }
  console.log('通过 ' + (results.length - failed.length) + ' / ' + results.length + '，失败 ' + failed.length);
  if (launchError) {
    console.log('提示：可设置 PLAYWRIGHT_CHANNEL=msedge 或 chrome 指定浏览器；CI 中请执行 npx playwright install --with-deps chromium。');
  }
  if (failed.length) process.exitCode = 1;
}

if (require.main === module) {
  main().catch(error => {
    console.error('FAIL: ' + ((error && error.stack) || error));
    process.exitCode = 1;
  });
}

module.exports = { startServer, closeServer, requestedPaths };
