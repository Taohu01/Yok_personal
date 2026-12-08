// Turns a page of the app into a PNG or a one-page PDF with the browser already on this PC
// (Edge, else Chrome) running hidden, driven over the DevTools protocol. No extra packages.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [
  process.env.YOK_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
];

export const findBrowser = () => CANDIDATES.find((p) => p && existsSync(p)) || null;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(fn, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`หมดเวลารอ${what}`);
    await wait(150);
  }
}

/**
 * Opens `url` at `width` px, waits for `[data-report-ready]` and the fonts, then returns
 * a Buffer: the whole page as PNG, or as a single PDF page the size of the content.
 */
export async function capture(url, format, { width = 1600 } = {}) {
  const exe = findBrowser();
  if (!exe) throw Object.assign(new Error('ไม่พบเบราว์เซอร์ Edge หรือ Chrome ในเครื่อง ใช้ปุ่มพิมพ์ในหน้ารายงานแล้วเลือก "บันทึกเป็น PDF" แทน'), { status: 501 });

  const profile = mkdtempSync(join(tmpdir(), 'yok-shot-'));
  const proc = spawn(exe, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], {
    stdio: 'ignore',
    windowsHide: true,
  });
  let ws;
  try {
    // the browser writes the port it picked into the profile folder
    const port = await until(async () => {
      const f = join(profile, 'DevToolsActivePort');
      return existsSync(f) ? Number(readFileSync(f, 'utf8').split('\n')[0]) || null : null;
    }, 15000, 'เบราว์เซอร์เปิด');
    const target = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'), 10000, 'หน้าว่าง');

    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, bad) => ((ws.onopen = ok), (ws.onerror = () => bad(new Error('ต่อเบราว์เซอร์ไม่ได้')))));
    let id = 0;
    const call = (method, params = {}) =>
      new Promise((ok, bad) => {
        const my = ++id;
        const h = (e) => {
          const m = JSON.parse(e.data);
          if (m.id !== my) return;
          ws.removeEventListener('message', h);
          m.error ? bad(new Error(m.error.message)) : ok(m.result);
        };
        ws.addEventListener('message', h);
        ws.send(JSON.stringify({ id: my, method, params }));
      });
    const ev = async (expression) => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;

    await call('Page.enable');
    await call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: format === 'png' ? 2 : 1, mobile: false });
    await call('Page.navigate', { url });
    const ready = await until(() => ev(`document.querySelector('[data-report-ready]')?.getAttribute('data-report-ready') || null`), 20000, 'หน้ารายงานโหลด');
    if (ready !== 'ok') throw new Error(ready);
    await ev('document.fonts.ready.then(() => true)');
    await wait(150);
    const height = Math.ceil(await ev(`document.querySelector('[data-report-ready]').getBoundingClientRect().height`));

    if (format === 'png') {
      await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
      await wait(150);
      const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } });
      return Buffer.from(data, 'base64');
    }
    // lay out exactly as on screen, on one page the size of the sheet
    await call('Emulation.setEmulatedMedia', { media: 'screen' });
    await ev(`(() => { const s = document.createElement('style'); s.textContent = '@page { size: ${width}px ${height + 1}px; margin: 0 }'; document.head.append(s); return true; })()`);
    const { data } = await call('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, pageRanges: '1' });
    return Buffer.from(data, 'base64');
  } finally {
    try {
      ws?.close();
    } catch {
      /* already closed */
    }
    proc.kill();
    // the browser lets go of its profile a moment after it exits
    for (let i = 0; i < 10; i++) {
      try {
        rmSync(profile, { recursive: true, force: true });
        break;
      } catch {
        await wait(300);
      }
    }
  }
}
