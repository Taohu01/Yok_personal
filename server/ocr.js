// Reads text out of a picture (Thai + English) with tesseract.js, on this machine.
// The language files are downloaded once (needs internet the first time) into data/tessdata.
// The worker starts on first use and is closed after a few idle minutes to give the memory back.
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Tesseract from 'tesseract.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = process.env.YOK_TESSDATA || join(root, 'data', 'tessdata');
const IDLE_MS = 5 * 60_000;

let workerP = null;
let active = 0;
let idleTimer = null;

function getWorker() {
  if (!workerP) {
    mkdirSync(cacheDir, { recursive: true });
    workerP = Tesseract.createWorker(['tha', 'eng'], 1, { cachePath: cacheDir }).then(async (w) => {
      // 6 = one block of text: keeps each table row on one line; wide gaps between columns stay wide
      await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
      return w;
    });
    workerP.catch(() => {
      workerP = null;
    });
  }
  return workerP;
}

function closeLater() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (active || !workerP) return;
    const p = workerP;
    workerP = null;
    p.then((w) => w.terminate()).catch(() => {});
  }, IDLE_MS);
  idleTimer.unref();
}

/** Text of an image (PNG / JPG / WebP / BMP buffer), one table row per line. */
export async function ocrImage(buf) {
  active++;
  clearTimeout(idleTimer);
  try {
    let worker;
    try {
      worker = await getWorker();
    } catch {
      const e = new Error('เปิดตัวอ่านรูปไม่ได้ ครั้งแรกต้องต่ออินเทอร์เน็ตเพื่อโหลดข้อมูลภาษาไทย (ครั้งเดียว)');
      e.status = 503;
      throw e;
    }
    const { data } = await worker.recognize(buf);
    return data.text || '';
  } finally {
    active--;
    closeLater();
  }
}

export const isImage = (name, type = '') => /^image\//.test(type) || /\.(png|jpe?g|webp|bmp)$/i.test(name);
