import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(root, 'dist');
const outDir = join(tmpdir(), 'rosterpilot-screenshots');
mkdirSync(outDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function startStaticServer() {
  const server = createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    const file = join(distDir, rel);
    const target = existsSync(file) ? file : join(distDir, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[extname(target)] || 'application/octet-stream' });
    res.end(readFileSync(target));
  });
  return new Promise((res) => server.listen(0, '127.0.0.1', () => res(server)));
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

async function waitForHttp(url, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // Wait and retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve: res, reject: rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { resolve: res, reject: rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

async function main() {
  const chromePath = findChrome();
  if (!chromePath) {
    throw new Error('Chrome/Edge executable not found');
  }

  const server = await startStaticServer();
  const { port } = server.address();
  const previewUrl = `http://127.0.0.1:${port}/`;

  const userDataDir = join(tmpdir(), `rp-chrome-${Date.now()}`);
  const debugPort = 9330 + (process.pid % 500);
  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      previewUrl,
    ],
    { stdio: 'ignore' },
  );

  try {
    await waitForHttp(`http://127.0.0.1:${debugPort}/json/list`);
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === 'page') ?? targets[0];
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });
    const cdp = new CdpClient(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    async function evalJs(expression) {
      const res = await cdp.send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (res.exceptionDetails) {
        throw new Error(JSON.stringify(res.exceptionDetails));
      }
      return res.result?.value;
    }

    async function setViewport(width, height) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width < 500,
      });
      await new Promise((r) => setTimeout(r, 150));
    }

    async function capture(name) {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const { writeFileSync } = await import('node:fs');
      const file = join(outDir, `${name}.png`);
      writeFileSync(file, Buffer.from(data, 'base64'));
      return file;
    }

    const waitTick = (ms = 80) => new Promise((r) => setTimeout(r, ms));

    // Wait up to 6s for React mount and initial first-visit tour dialog
    await setViewport(1280, 800);
    for (let i = 0; i < 30; i++) {
      const ready = await evalJs(`Boolean(document.querySelector('[role="dialog"]'))`);
      if (ready) break;
      await waitTick(200);
    }

    const hasWelcome = await evalJs(`Boolean(document.querySelector('[role="dialog"]')?.textContent.includes('Welcome to RosterPilot'))`);
    if (!hasWelcome) throw new Error('Tour welcome dialog did not appear on first visit');

    await evalJs(`[...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Start tour')?.click()`);
    await waitTick();
    const hasStep1 = await evalJs(`Boolean(document.querySelector('[role="dialog"]')?.textContent.includes('1 / 6'))`);
    if (!hasStep1) throw new Error('Start tour did not advance to 1 / 6');

    const trapWorksAfterStart = await evalJs(`(() => {
      const dlg = document.querySelector('[role="dialog"]');
      if (!dlg || !dlg.contains(document.activeElement)) return false;
      const btns = [...dlg.querySelectorAll('button:not([disabled])')];
      btns[btns.length - 1].focus();
      const tabEv = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      window.dispatchEvent(tabEv);
      return dlg.contains(document.activeElement) && document.activeElement === btns[0];
    })()`);
    if (!trapWorksAfterStart) throw new Error('Focus trap did not contain/wrap focus after Start tour');

    await evalJs(`[...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Next')?.click()`);
    await waitTick();
    await evalJs(`[...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Next')?.click()`);
    await waitTick();
    const step3Centered = await evalJs(`(() => {
      const d = document.querySelector('[role="dialog"]');
      return Boolean(d && d.textContent.includes('3 / 6') && d.classList.contains('centered'));
    })()`);
    if (!step3Centered) throw new Error('Step 3 did not center when Undo is absent');

    await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await waitTick();
    const afterEscape = await evalJs(`({
      open: Boolean(document.querySelector('[role="dialog"]')),
      seen: window.localStorage.getItem('rosterpilot-tour-seen-v1'),
    })`);
    if (afterEscape.open || afterEscape.seen !== '1') {
      throw new Error(`Escape close/persist failed: ${JSON.stringify(afterEscape)}`);
    }

    await evalJs(`(() => {
      const takeBtn = document.querySelector('button[aria-label="Take tour"]');
      takeBtn.focus();
      takeBtn.click();
    })()`);
    await waitTick();
    const reopened = await evalJs(`Boolean(document.querySelector('[role="dialog"]')?.textContent.includes('1 / 6'))`);
    if (!reopened) throw new Error('Take tour button did not reopen tour');

    await evalJs(`[...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Skip')?.click()`);
    await waitTick();
    const restoredFocus = await evalJs(`document.activeElement === document.querySelector('button[aria-label="Take tour"]')`);
    if (!restoredFocus) throw new Error('Closing tour did not restore focus to trigger button');

    // Trigger one edit so Undo appears in .top
    await evalJs(`(() => {
      const cell = document.querySelector('button[data-emp][data-date]');
      if (cell) cell.click();
    })()`);
    await new Promise((r) => setTimeout(r, 100));
    await evalJs(`(() => {
      const popBtns = [...document.querySelectorAll('.pop button.pi')];
      const wo = popBtns.find(b => b.textContent && b.textContent.includes('Weekly off'));
      if (wo) wo.click();
    })()`);
    await new Promise((r) => setTimeout(r, 150));

    const results = [];
    for (const [w, h, label] of [
      [1024, 768, '1024-light'],
      [1280, 800, '1280-light'],
      [375, 812, '375-light'],
    ]) {
      await setViewport(w, h);
      const metrics = await evalJs(`(() => {
        const hdr = document.querySelector('header.top');
        const btns = [...hdr.querySelectorAll('button')];
        const gen = btns.find(b => b.textContent && b.textContent.includes('Generate roster'));
        const undoBtn = btns.find(b => b.textContent && b.textContent.includes('Undo'));
        const genRect = gen.getBoundingClientRect();
        const hdrRect = hdr.getBoundingClientRect();
        const undoRect = undoBtn ? undoBtn.getBoundingClientRect() : null;
        return {
          hasUndo: Boolean(undoBtn),
          hdrHeight: Math.round(hdrRect.height),
          genHeight: Math.round(genRect.height),
          genBottom: Math.round(genRect.bottom),
          undoTop: undoRect ? Math.round(undoRect.top) : null,
          genTop: Math.round(genRect.top),
          sameRowAsUndo: undoRect ? Math.abs(genRect.top - undoRect.top) <= 4 : true,
          hdrOverflowX: hdr.scrollWidth > hdr.clientWidth + 1,
          docOverflowX: document.documentElement.scrollWidth > window.innerWidth,
        };
      })()`);
      const file = await capture(label);
      results.push({ label, file, ...metrics });
    }

    // Dark mode captures at 1280 & 375 (+ tour card in 375 mobile centered & 1280 dark)
    await setViewport(1280, 800);
    await evalJs(`([...document.querySelectorAll('aside .foot button')].find(b => b.textContent.includes('Dark mode'))?.click())`);
    await new Promise((r) => setTimeout(r, 150));
    const dark1280 = await capture('1280-dark');
    await setViewport(375, 812);
    const dark375Metrics = await evalJs(`(() => ({
      docOverflowX: document.documentElement.scrollWidth > window.innerWidth,
      mobileTourVisible: getComputedStyle(document.querySelector('.tour-mob')).display !== 'none',
    }))()`);
    const dark375 = await capture('375-dark');
    for (const v of ['calendar', 'settings']) {
      await evalJs(`document.querySelector('button[data-tour="${'${v}'}"]')?.click()`);
      await waitTick();
      const viewOverflow = await evalJs(`document.documentElement.scrollWidth > window.innerWidth`);
      if (viewOverflow) {
        throw new Error(`Horizontal document overflow at 375px on view: ${'${v}'}`);
      }
    }
    await evalJs(`document.querySelector('button[data-tour="coverage"]')?.parentElement?.querySelector('button')?.click()`);
    await waitTick();
    await setViewport(1280, 800);
    await evalJs(`document.querySelector('button[aria-label="Take tour"]')?.click()`);
    await new Promise((r) => setTimeout(r, 180));
    const tourDark1280 = await capture('tour-1280-dark');
    results.push(
      { label: '1280-dark', file: dark1280 },
      { label: '375-dark', file: dark375, ...dark375Metrics },
      { label: 'tour-1280-dark', file: tourDark1280 },
    );

    console.log(JSON.stringify(results, null, 2));

    for (const r of results) {
      if (r.label === '1024-light' || r.label === '1280-light') {
        if (!r.hasUndo || !r.sameRowAsUndo || r.genHeight > 36 || r.hdrOverflowX) {
          throw new Error(`Top bar wrapping check failed on ${r.label}: ${JSON.stringify(r)}`);
        }
      }
      if ((r.label === '375-light' || r.label === '375-dark') && r.docOverflowX) {
        throw new Error(`Horizontal document overflow at 375px: ${JSON.stringify(r)}`);
      }
      if (r.label === '375-dark' && !r.mobileTourVisible) {
        throw new Error(`Mobile tour button not visible at 375px: ${JSON.stringify(r)}`);
      }
    }
    ws.close();
  } finally {
    chrome.kill();
    server.close();
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup lock
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
