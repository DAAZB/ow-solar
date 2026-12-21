#!/usr/bin/env node
'use strict';

// Self-contained Playwright regression runner for the ow-solar site.
// - serves site/ from a tiny static HTTP server on an ephemeral loopback port
// - launches headless Chromium (bundled, PLAYWRIGHT_CHANNEL or msedge/chrome fallbacks)
// - runs the regression sections in order and prints a PASS/FAIL summary
// - `--smoke` runs only the CI smoke set (A, B, I, K); default is the full A–K suite
// - exits non-zero on failure and always closes the browser and server
// - never writes screenshots or report artifacts

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const SITE_ROOT = path.resolve(__dirname, '..', 'site');
const LAUNCH_ARGS = ['--enable-unsafe-swiftshader'];
const HARD_TIMEOUT_MS = Number(process.env.OW_TEST_TIMEOUT || 180000);
const SMOKE = process.argv.includes('--smoke');
const SMOKE_STEPS = new Set(['A', 'B', 'I', 'K']);
const enabled = letter => !SMOKE || SMOKE_STEPS.has(letter);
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
  '/js/mesh.js', '/js/cycle.js', '/js/render3d.js', '/js/effects.js', '/js/map.js', '/js/controls.js',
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

async function openPage(browser) {
  // Keep the desktop layout at 1440x840 but render at 0.5x DPR: software WebGL in
  // CI is otherwise slow enough for per-frame polling to exceed short timeouts.
  const context = await browser.newContext({ viewport: { width: 1440, height: 840 }, deviceScaleFactor: 0.5, reducedMotion: 'reduce' });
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
    if (document.querySelectorAll('#entries button').length !== 15) return false;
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
    holdPhoto(false);
    for (const [key, value] of Object.entries({
      language: 'zh-CN', labels: true, orbits: true, poles: false, focusFront: false, realScale: false,
      orbitFocus: true, inverted: true, autoHide: false, light: 80, level: 30,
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
      console.log('测试范围: ' + (SMOKE ? '精简 smoke（A、B、I、K）' : '完整（A–K）'));

      const local = await openPage(browser);
      try {
        const page = local.page;
        const state = local.state;

        if (enabled('A')) await step('A. 站点入口：同源、无错误、proxyData 15 项、WebGL、无桌面宿主残留', async () => {
          await page.goto(base + '/', { waitUntil: 'load' });
          await ready(page);
          assert.equal(await page.evaluate(() => typeof proxyData), 'object');
          assert.equal(await page.evaluate(() => Object.keys(proxyData).length), 15);
          assert.equal(await page.evaluate(() => Object.keys(proxyData).includes('scout')), true);
          assert.equal(await page.evaluate(() => models.deep.length > 0), true);
          assert.equal(await page.evaluate(() => scene3D.accelerated), true);
          assert.equal(await page.evaluate(() => document.getElementById('entries').children.length), 15);
          assert.equal(await page.evaluate(() => document.querySelectorAll('#entries button').length), 15);
          assert.equal(await page.evaluate(() => typeof desktop === 'undefined' && !('sleeping' in sim)), true);
          assert.equal(await page.evaluate(() => sim.paused), true);
          assert.equal(await page.evaluate(() => options.realScale && $('realScale').checked), true);
          assert.equal(await page.evaluate(() => $('scaleNote').textContent), '按米制比例显示 · 投影中可能互相遮挡');
          assert.equal(await page.evaluate(() => byId.timber.track === orbits.timber.r / metresPerUnit), true);
          assert.deepEqual(await page.evaluate(() => ({
            language: options.language, htmlLang: document.documentElement.lang,
            picker: $('language').value, poles: options.poles, polesChecked: $('poles').checked,
            focusFront: options.focusFront, focusFrontChecked: $('focusFront').checked,
          })), { language: 'zh-CN', htmlLang: 'zh-CN', picker: 'zh-CN', poles: false, polesChecked: false, focusFront: false, focusFrontChecked: false });
          assert.equal(await page.evaluate(() => Object.keys(bodiesInfo).every(id => bodiesInfo[id].length === 4 && bodiesInfo[id][1] && bodiesInfo[id][3])), true);
          assert.equal(await page.evaluate(() => twinInfo.ash.length === 4 && twinInfo.ember.length === 4 && anomaly.length === 4 && scoutInfo.length === 4), true);
          assert.equal(await page.evaluate(() => $('language').querySelectorAll('option').length), 2);
          assertClean(state, base);
          expectRequested(state, LOCAL_ASSETS);
        });

        if (enabled('B')) await step('B. 深空卫星：40.0°、真实比例读数、异常影像跳转', async () => {
          await page.evaluate(() => setOption('realScale', false));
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
          await page.click('#eventJump');
          await page.waitForFunction(() => sim.focus === 'stranger' && sim.paused === true && sim.t === 201.279, null, { timeout: 30000 });
          const jumped = await page.evaluate(() => ({ focus: sim.focus, paused: sim.paused, t: sim.t }));
          assert.equal(jumped.focus, 'stranger');
          assert.equal(jumped.paused, true);
          assert.equal(jumped.t, 201.279);
          await page.click('#reset');
          await page.waitForFunction(() => sim.focus === null && $('detail').hidden === true, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.focus), null);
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

        if (enabled('F')) await step('F. 陌生者号：靠近、环内切换与重置', async () => {
          await resetState(page, { t: 0, settle: false });
          await page.click('#settings');
          await page.waitForFunction(() => !$('options').hidden, null, { timeout: 30000 });
          await page.click('#signal');
          await page.waitForFunction(() => sim.focus === 'stranger' && $('options').hidden === true &&
            !$('approach').hidden && $('detail').hidden === false, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.inside), false);
          assert.equal(await page.evaluate(() => sim.interior), false);
          assert.equal(await page.evaluate(() => $('interior').hidden), true);
          await page.click('#approach');
          await page.waitForFunction(() => sim.inside === true && sim.focus === 'stranger' &&
            $('approach').hidden === true && $('interior').hidden === false &&
            $('interior').textContent === '查看环内', null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => sim.interior), false);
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

        if (enabled('H')) await step('H. 控件与设置：名称/轨道/自转轴、倍率、进度、暂停、声音、拖动、自动新循环', async () => {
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
          await page.click('#sound');
          await page.waitForFunction(() => typeof audio !== 'undefined' && audio && audio.state === 'running', null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => $('sound').getAttribute('aria-pressed')), 'true');
          await page.click('#sound');
          await page.waitForFunction(() => $('sound').getAttribute('aria-pressed') === 'false', null, { timeout: 30000 });
          await page.waitForFunction(() => typeof audio !== 'undefined' && audio && audio.state === 'suspended', null, { timeout: 30000 });
          const point = await safeSpacePoint(page);
          await page.mouse.move(point.x, point.y);
          await page.mouse.down();
          await page.mouse.move(point.x + 116, point.y - 74, { steps: 6 });
          await page.mouse.up();
          await page.waitForFunction(() => goal.yaw < -.1 && goal.pitch < -.05, null, { timeout: 30000 });
          const dragged = await page.evaluate(() => ({ yaw: goal.yaw, pitch: goal.pitch, focus: sim.focus }));
          assert(dragged.yaw < -.1 && dragged.pitch < -.05, '拖动未旋转总览视角: ' + JSON.stringify(dragged));
          assert.equal(dragged.focus, null);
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

        if (enabled('J')) await step('J. 设置与语言：默认值、中英切换、英文布局、星空随视角旋转、聚焦置前', async () => {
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
          await page.waitForFunction(() => goal.yaw === .15, null, { timeout: 30000 });
          await page.evaluate(() => { view.yaw = goal.yaw; frozenKey = ''; });
          await page.waitForFunction(() => !!frozenKey, null, { timeout: 30000 });
          assert.notEqual(await stars(), start, '总览旋转视角后星空应随之转动');
          await page.click('#reset');
          await page.waitForFunction(() => sim.focus === null && goal.yaw === 0, null, { timeout: 30000 });
          await converge(page, null);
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
          assert.equal(await stars(), start, '聚焦本身不应改变星空');
          // With orbitFocus on, orbit-dragging rotates the surroundings and stars.
          await page.evaluate(() => document.activeElement && document.activeElement.blur());
          await page.keyboard.press('ArrowLeft');
          await page.waitForFunction(() => inspect.yaw === -.15 && !!focusRotation && !!frozenKey && frozenKey.endsWith('|-0.15|0'), null, { timeout: 30000 });
          assert.notEqual(await stars(), start, '开启相对朝向时近景旋转应带动星空');
          // With orbitFocus off, rotating only the model leaves the stars fixed.
          await page.evaluate(() => setOption('orbitFocus', false));
          await page.waitForFunction(() => !focusRotation && !!frozenKey && frozenKey.split('|')[2] === 'twins', null, { timeout: 30000 });
          assert.equal(await stars(), start, '只旋转模型时星空应保持不动');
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
            const errors = await page.evaluate(() => {
              const errors = [];
              for (const id of Object.keys({ ...bodiesInfo, ...twinInfo })) {
                sim.focus = id; sim.inside = id === 'stranger'; showDetail();
                const box = $('detail'), rect = box.getBoundingClientRect();
                if (/[\u4e00-\u9fff]/.test(box.innerText)) errors.push([id, 'translation']);
                const over = rect.bottom - $('camera').getBoundingClientRect().top;
                if (over > 1 || rect.top < 0) errors.push([id, 'height', Math.ceil(over)]);
                if ([...box.querySelectorAll('*')].some(n => n.getBoundingClientRect().right > rect.right + 2)) errors.push([id, 'width']);
              }
              sim.inside = false; focusBody('twins');
              return errors;
            });
            if (errors.length) problems.push({ width, height, errors });
          }
          await page.setViewportSize({ width: 1440, height: 840 });
          assert.deepEqual(problems, [], '英文详情布局溢出或残留中文: ' + JSON.stringify(problems));

          // focusFront is the explicit override: by default the Sun hides the
          // twins at this side view; enabling it brings the focused pair forward.
          await resetState(page, { t: 962, settle: false });
          await page.evaluate(() => { setOption('realScale', true); focusBody('twins'); });
          await converge(page, 'twins');
          await page.evaluate(() => {
            goal.yaw = view.yaw = -orbitalAngle(satellites.twins);
            inspect.pitch = -Math.asin(tilt) + .09;
            inspect.yaw = 0; inspect.zoom = 1.53;
            frozenKey = '';
          });
          await page.waitForFunction(() => !!frozenKey && blend > .999, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => {
            const b = byId.twins;
            const [r, g] = ctx.getImageData(b.sx * dpr, b.sy * dpr, 1, 1).data;
            return !options.focusFront && b.depth < byId.sun.depth && r < 85 && g < 55;
          }), true, '默认情况下太阳应遮住后方的沙漏双星');
          await page.click('#settings');
          await page.check('#focusFront');
          await page.click('#settings');
          await page.waitForFunction(() => options.focusFront && !!frozenKey, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => {
            const b = byId.twins;
            const [r, g] = ctx.getImageData(b.sx * dpr, b.sy * dpr, 1, 1).data;
            return r > 85 && g > 55;
          }), true, '开启聚焦置前后沙漏双星应显示在太阳前方');
          assert.equal(await page.evaluate(() => $('focusFront').checked), true);
        });

      } finally {
        await local.context.close().catch(() => {});
      }

      if (enabled('K')) await step('K. 软件渲染回退：禁用 webgl2 后正常绘制、聚焦深巨星并使用云层滑块', async () => {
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
            if (document.querySelectorAll('#entries button').length !== 15) return false;
            return frozenKey !== '' && sim.paused === true && scene3D.accelerated === false;
          }, null, { timeout: 30000 });
          assert.equal(await page.evaluate(() => scene3D.accelerated), false);
          assert.equal(await page.evaluate(() => document.getElementById('entries').children.length), 15);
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
          assertClean(state, base);
          expectRequested(state, LOCAL_ASSETS);
        } finally {
          await soft.context.close().catch(() => {});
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
