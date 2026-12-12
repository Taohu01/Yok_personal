// A price list laid out in side-by-side panels (a poster with 3 columns of phones, each boxed, with a
// light gutter between the boxes) reads line by line only one panel at a time. This finds the panels
// from the picture's pixels; the page then stacks them one under the other before reading.
// Plain JS so tests can import it.

/**
 * @param {Uint8Array|number[]} gray  luminance 0-255, row by row
 * @returns {{top: number, panels: [number, number][]} | null}  the row where the panels start and each
 *   panel's x range; null when the picture isn't split into panels (an ordinary table).
 */
export function findPanels(gray, w, h) {
  if (w < 300 || h < 300) return null;
  const y0 = Math.round(h * 0.15);
  const y1 = Math.round(h * 0.9);
  const ratio = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    let d = 0;
    for (let y = y0; y < y1; y += 2) if (gray[y * w + x] < 110) d++;
    ratio[x] = d / Math.ceil((y1 - y0) / 2);
  }
  // full-height lines: runs of dark columns
  const lines = [];
  for (let x = 0; x < w; x++) {
    if (ratio[x] < 0.6) continue;
    let e = x;
    while (e + 1 < w && ratio[e + 1] >= 0.6) e++;
    if (e - x < 15) lines.push([x, e]);
    x = e;
  }
  // a gutter: two lines close together with light between them, away from the picture's edges
  const gutters = [];
  for (let i = 0; i + 1 < lines.length; i++) {
    const [a, b] = [lines[i][1] + 1, lines[i + 1][0]];
    const gap = b - a;
    if (gap < Math.max(5, w * 0.004) || gap > w * 0.04) continue;
    if (a < w * 0.15 || b > w * 0.85) continue;
    let light = true;
    for (let x = a; x < b && light; x++) if (ratio[x] > 0.2) light = false;
    if (!light) continue;
    // a narrow empty column right after the gutter (a blank first cell) is not another gutter
    if (gutters.length && lines[i][0] - gutters.at(-1)[1] < w * 0.15) continue;
    gutters.push([lines[i][0], lines[i + 1][1]]);
    i++;
  }
  if (!gutters.length) return null;
  const edges = [0, ...gutters.flat(), w];
  const panels = [];
  for (let i = 0; i < edges.length; i += 2) panels.push([edges[i], edges[i + 1]]);
  if (panels.some(([a, b]) => b - a < w * 0.15)) return null;
  // the panels start where the first gutter's line turns dark (a title above spans the whole width)
  const gx = gutters[0][0];
  let top = 0;
  for (let y = 0; y < h; y++) {
    let run = 0;
    while (y + run < h && run < 40 && gray[(y + run) * w + gx] < 110) run++;
    if (run >= 40) {
      top = y;
      break;
    }
  }
  return { top, panels };
}
