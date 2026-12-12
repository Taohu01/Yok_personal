// Reads text out of a picture with tesseract.js, on this machine.
// The language files are downloaded once (needs internet the first time) into data/tessdata.
// Each setup (languages + layout mode) has its own worker, started on first use and closed after a
// few idle minutes to give the memory back.
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Tesseract from 'tesseract.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = process.env.YOK_TESSDATA || join(root, 'data', 'tessdata');
const IDLE_MS = 5 * 60_000;

const workers = new Map(); // key -> { p: Promise<worker>, active, timer }

function getWorker(langs, psm) {
  const key = `${langs.join('+')}:${psm}`;
  let w = workers.get(key);
  if (!w) {
    mkdirSync(cacheDir, { recursive: true });
    const p = Tesseract.createWorker(langs, 1, { cachePath: cacheDir }).then(async (worker) => {
      // keep each table row on one line; wide gaps between columns stay wide
      await worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: '1' });
      return worker;
    });
    w = { p, active: 0, timer: null };
    p.catch(() => workers.delete(key));
    workers.set(key, w);
  }
  return [key, w];
}

function closeLater(key, w) {
  clearTimeout(w.timer);
  w.timer = setTimeout(() => {
    if (w.active || workers.get(key) !== w) return;
    workers.delete(key);
    w.p.then((x) => x.terminate()).catch(() => {});
  }, IDLE_MS);
  w.timer.unref();
}

/**
 * Text of an image (PNG / JPG / WebP / BMP buffer), one table row per line.
 * Default: Thai + English, one block of text (mode 6). A price list in English reads far better
 * with English only and column-aware mode 4: { langs: ['eng'], psm: '4' }.
 */
export async function ocrImage(buf, opts = {}) {
  return (await recognize(buf, opts)).text || '';
}

/** Each line of an image with where it sits: [{ text, y0, y1 }], top to bottom. */
export async function ocrLines(buf, opts = {}) {
  const data = await recognize(buf, opts, { blocks: true });
  return (data.blocks || [])
    .flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
    .map((l) => ({ text: l.text.replace(/\n$/, ''), y0: l.bbox.y0, y1: l.bbox.y1 }))
    .sort((a, b) => a.y0 - b.y0);
}

async function recognize(buf, { langs = ['tha', 'eng'], psm = '6' } = {}, output) {
  const [key, w] = getWorker(langs, psm);
  w.active++;
  clearTimeout(w.timer);
  try {
    let worker;
    try {
      worker = await w.p;
    } catch {
      const e = new Error('เปิดตัวอ่านรูปไม่ได้ ครั้งแรกต้องต่ออินเทอร์เน็ตเพื่อโหลดข้อมูลภาษา (ครั้งเดียว)');
      e.status = 503;
      throw e;
    }
    const { data } = await worker.recognize(buf, {}, output);
    return data;
  } finally {
    w.active--;
    closeLater(key, w);
  }
}

export const isImage = (name, type = '') => /^image\//.test(type) || /\.(png|jpe?g|webp|bmp)$/i.test(name);
