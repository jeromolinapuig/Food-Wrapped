import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

// A real browser is needed: jsdom cannot test scroll chaining or touch gestures.
const chrome = process.env.CHROME_BIN || ['google-chrome', 'chromium', 'chromium-browser'].find((name) => {
  try {
    execFileSync(name, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
});

async function until(fn, description, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const result = await fn();
      if (result) return result;
    } catch { /* wait for Chrome or the page to become ready */ }
    await sleep(100);
  }
  throw new Error('Timed out waiting for ' + description);
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const pending = new Map();
    let nextId = 0;
    socket.addEventListener('open', () => resolve({
      close: () => socket.close(),
      send(method, params = {}) {
        return new Promise((done, fail) => {
          const id = ++nextId;
          const timer = setTimeout(() => {
            pending.delete(id);
            fail(new Error('Chrome command timed out: ' + method));
          }, 12000);
          pending.set(id, { done, fail, timer });
          socket.send(JSON.stringify({ id, method, params }));
        });
      },
    }), { once: true });
    socket.addEventListener('error', () => reject(new Error('Could not connect to Chrome')), { once: true });
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      clearTimeout(request.timer);
      if (message.error) request.fail(new Error(message.error.message));
      else request.done(message.result);
    });
  });
}

test('normal mobile pages scroll with touch, while viewport overscroll remains disabled', { timeout: 90000 }, async () => {
  assert.ok(chrome, 'Install Chrome or set CHROME_BIN for the real mobile scroll regression test.');
  const profile = await mkdtemp(join(tmpdir(), 'bw-mobile-scroll-'));
  const browser = spawn(chrome, [
    '--headless', '--no-sandbox', '--disable-dev-shm-usage',
    '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: 'ignore' });
  let cdp;
  try {
    const port = await until(async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0], 'Chrome');
    const page = await until(async () => {
      const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      return targets.find((target) => target.type === 'page');
    }, 'page target');
    cdp = await connect(page.webSocketDebuggerUrl);
    const send = cdp.send;
    const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
    const index = await readFile(new URL('../src/index.css', import.meta.url), 'utf8');
    const layout = await readFile(new URL('../src/styles/layout.css', import.meta.url), 'utf8');
    const dashboard = await readFile(new URL('../src/components/Dashboard/Dashboard.css', import.meta.url), 'utf8');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    const pages = ['bw-dashboard-main', 'bw-search-main', 'bw-profile-main', 'bw-more-page', 'bw-post-main', ''];
    for (const pageClass of pages) {
      // Use the real root and layout styles with enough content to scroll.
      // Home has its own override; all other pages share the generic main.
      const html = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>' +
        index + layout + dashboard + '</style><div id="root"><div class="bw-app-root"><section class="bw-shell">' +
        '<header class="bw-header">Page header</header><main class="bw-main ' + pageClass + '">' +
        '<div style="height:1800px">Tall page content</div></main></section></div></div>';
      await send('Page.navigate', { url: 'data:text/html;charset=utf-8,' + encodeURIComponent(html) });
      await until(() => evaluate('document.readyState === "complete" && document.querySelector(".bw-main")?.className === ' + JSON.stringify('bw-main ' + pageClass)), 'fixture');
      assert.equal(await evaluate('getComputedStyle(document.documentElement).overscrollBehaviorY'), 'none');
      assert.equal(await evaluate('getComputedStyle(document.querySelector(".bw-main")).overflowY'), 'visible', pageClass || 'generic page');
      assert.equal(await evaluate('getComputedStyle(document.querySelector(".bw-main")).overscrollBehaviorY'), 'auto');
      assert.ok(await evaluate('document.documentElement.scrollHeight > innerHeight'), 'fixture is taller than viewport');
      await sleep(200);
      // Touch events (not a programmatic scrollTo) exercise the actual scroll chain.
      const touch = (type, x, y) => send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
      });
      await touch('touchStart', 195, 680);
      for (let step = 1; step <= 15; step++) {
        await sleep(20);
        await touch('touchMove', 195, 680 - step * 30);
      }
      await touch('touchEnd', 195, 230);
      const y = await until(() => evaluate('scrollY > 50 && scrollY'), 'touch scroll: ' + (pageClass || 'generic page'), 3000)
        .catch(async (error) => {
          const state = await evaluate('({scrollY, innerHeight, scrollHeight: document.documentElement.scrollHeight, main: document.querySelector(".bw-main").getBoundingClientRect().toJSON(), hit: document.elementFromPoint(195,680)?.tagName, overscroll: getComputedStyle(document.documentElement).overscrollBehaviorY})');
          throw new Error(error.message + '; ' + JSON.stringify(state));
        });
      assert.ok(y > 50, pageClass || 'generic page');
      assert.ok(await evaluate('Math.abs(document.querySelector(".bw-header").getBoundingClientRect().top) < 2'), 'header remains sticky');
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await evaluate('scrollTo(0, 0)');
    assert.equal(await evaluate('getComputedStyle(document.documentElement).overscrollBehaviorY'), 'auto');
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 800, y: 500, deltaX: 0, deltaY: 400 });
    await until(() => evaluate('scrollY > 50'), 'desktop wheel scrolling', 3000);
  } finally {
    cdp?.close();
    browser.kill();
    await new Promise((resolve) => {
      if (browser.exitCode !== null || browser.signalCode !== null) resolve();
      else browser.once('exit', resolve);
    });
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
});
