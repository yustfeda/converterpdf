import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ExtractedPdfTextItem, PdfFontFamily } from '../types';
import { makeId } from './format';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export type LoadedPdfDoc = pdfjsLib.PDFDocumentProxy;

export interface ExtractedTextRun {
  str: string;
  x: number;
  y: number; // top-down coordinate
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
}

export interface ExtractedPageContent {
  pageNumber: number;
  width: number;
  height: number;
  runs: ExtractedTextRun[];
  lines: Array<{ y: number; text: string; fontSize: number; items: ExtractedTextRun[] }>;
  rows: string[][];
}

export async function loadPdfDocument(data: ArrayBuffer | Uint8Array): Promise<LoadedPdfDoc> {
  // Always clone buffer so pdf.js worker transfer does not detach caller's copy
  const copy = data instanceof Uint8Array ? data.slice() : new Uint8Array(data).slice();
  const task = pdfjsLib.getDocument({ data: copy });
  return task.promise;
}

export async function disposePdfDocument(doc: LoadedPdfDoc): Promise<void> {
  try {
    if (typeof (doc as unknown as { destroy?: () => Promise<void> }).destroy === 'function') {
      await (doc as unknown as { destroy: () => Promise<void> }).destroy();
    } else if (doc.loadingTask && typeof doc.loadingTask.destroy === 'function') {
      await doc.loadingTask.destroy();
    } else if (typeof doc.cleanup === 'function') {
      await doc.cleanup();
    }
  } catch {
    // Ignore already-destroyed worker errors
  }
}

export async function renderPdfPageToCanvas(
  doc: LoadedPdfDoc,
  pageNumber: number,
  options?: {
    scale?: number;
    rotation?: number;
    grayscale?: boolean;
    background?: string;
  }
): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNumber);
  const scale = options?.scale ?? 1.5;
  const rotation = options?.rotation ?? undefined;
  const viewport = page.getViewport({ scale, rotation });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas browser tidak tersedia.');

  ctx.fillStyle = options?.background ?? '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport,
    canvas,
  }).promise;

  if (options?.grayscale) {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      d[i] = lum;
      d[i + 1] = lum;
      d[i + 2] = lum;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Gagal mengonversi kanvas ke gambar.'));
      },
      mimeType,
      quality
    );
  });
}

export async function extractPdfContent(doc: LoadedPdfDoc): Promise<ExtractedPageContent[]> {
  const pages: ExtractedPageContent[] = [];

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const runs: ExtractedTextRun[] = [];
    for (const raw of textContent.items) {
      if (!('str' in raw)) continue;
      const str = raw.str;
      if (!str || !str.trim()) continue;
      const tx = raw.transform;
      const x = tx[4];
      const yBottom = tx[5];
      const fontSize = Math.max(6, Math.hypot(tx[0], tx[1]) || raw.height || 10);
      const y = viewport.height - yBottom;
      runs.push({
        str,
        x,
        y,
        width: raw.width || str.length * fontSize * 0.5,
        height: raw.height || fontSize,
        fontSize,
        fontName: raw.fontName || '',
      });
    }

    // Group runs into lines by Y proximity
    const sorted = [...runs].sort((a, b) => a.y - b.y || a.x - b.x);
    const lineBuckets: Array<{ y: number; items: ExtractedTextRun[] }> = [];
    for (const run of sorted) {
      const tolerance = Math.max(4, run.fontSize * 0.55);
      const last = lineBuckets[lineBuckets.length - 1];
      if (last && Math.abs(last.y - run.y) <= tolerance) {
        last.items.push(run);
        last.y = (last.y * (last.items.length - 1) + run.y) / last.items.length;
      } else {
        lineBuckets.push({ y: run.y, items: [run] });
      }
    }

    const lines = lineBuckets
      .map((bucket) => {
        const items = [...bucket.items].sort((a, b) => a.x - b.x);
        let joined = '';
        for (let i = 0; i < items.length; i++) {
          const cur = items[i];
          if (i > 0) {
            const prev = items[i - 1];
            const gap = cur.x - (prev.x + prev.width);
            if (gap > cur.fontSize * 0.18 && !joined.endsWith(' ') && !cur.str.startsWith(' ')) {
              joined += ' ';
            }
          }
          joined += cur.str;
        }
        const avgFont = items.reduce((s, r) => s + r.fontSize, 0) / Math.max(1, items.length);
        return { y: bucket.y, text: joined.replace(/\s+/g, ' ').trim(), fontSize: avgFont, items };
      })
      .filter((l) => l.text.length > 0);

    // Estimate column anchors for spreadsheet extraction
    const colPositions: number[] = [];
    const allStarts = runs.map((r) => Math.round(r.x / 10) * 10).sort((a, b) => a - b);
    for (const sx of allStarts) {
      if (colPositions.length === 0 || sx - colPositions[colPositions.length - 1] >= 28) {
        colPositions.push(sx);
      }
    }

    const rows: string[][] = lines.map((line) => {
      if (colPositions.length <= 1 || line.items.length <= 1) {
        if (/\s{2,}/.test(line.text)) {
          return line.text.split(/\s{2,}/).map((c) => c.trim());
        }
        return [line.text];
      }
      const cells: Array<{ x: number; text: string }> = [];
      for (const item of line.items) {
        const prev = cells[cells.length - 1];
        if (!prev) {
          cells.push({ x: item.x, text: item.str.trim() });
        } else {
          const prevItem = line.items[line.items.indexOf(item) - 1];
          const gap = prevItem ? item.x - (prevItem.x + prevItem.width) : 0;
          if (gap > Math.max(14, item.fontSize * 1.4)) {
            cells.push({ x: item.x, text: item.str.trim() });
          } else {
            prev.text = `${prev.text}${gap > item.fontSize * 0.15 ? ' ' : ''}${item.str.trim()}`;
          }
        }
      }
      if (cells.length === 1) return [cells[0].text];
      if (colPositions.length <= 18) {
        const rowArr: string[] = [];
        for (const c of cells) {
          let bestIdx = 0;
          let bestDist = Infinity;
          for (let ci = 0; ci < colPositions.length; ci++) {
            const d = Math.abs(colPositions[ci] - c.x);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = ci;
            }
          }
          while (rowArr.length <= bestIdx) rowArr.push('');
          rowArr[bestIdx] = rowArr[bestIdx] ? `${rowArr[bestIdx]} ${c.text}` : c.text;
        }
        return rowArr;
      }
      return cells.map((c) => c.text);
    });

    pages.push({
      pageNumber: p,
      width: viewport.width,
      height: viewport.height,
      runs,
      lines,
      rows,
    });
  }

  return pages;
}

function detectFontMeta(
  rawFontName: string,
  styleFontFamily?: string
): { fontFamily: PdfFontFamily; bold: boolean; italic: boolean } {
  const combined = `${rawFontName} ${styleFontFamily ?? ''}`.toLowerCase();
  const fontFamily: PdfFontFamily =
    combined.includes('times') ||
    combined.includes('roman') ||
    combined.includes('serif') ||
    combined.includes('georgia') ||
    combined.includes('garamond') ||
    combined.includes('cambria') ||
    combined.includes('palatino') ||
    combined.includes('baskerville')
      ? 'times'
      : combined.includes('courier') ||
          combined.includes('mono') ||
          combined.includes('consolas') ||
          combined.includes('menlo') ||
          combined.includes('inconsolata') ||
          combined.includes('lucida console')
        ? 'courier'
        : 'helvetica';
  const bold =
    combined.includes('bold') ||
    combined.includes('black') ||
    combined.includes('heavy') ||
    combined.includes('demi') ||
    combined.includes('semibold') ||
    combined.includes('extrabold') ||
    /-b($|i|-)/i.test(rawFontName);
  const italic =
    combined.includes('italic') ||
    combined.includes('oblique') ||
    combined.includes('slant') ||
    /-(i|bi|it)$/i.test(rawFontName);
  return { fontFamily, bold, italic };
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g).toString(16).padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
}

function median(vals: number[]): number {
  if (vals.length === 0) return 255;
  const s = [...vals].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** Sample actual background & ink colors directly from the rendered PDF canvas */
function sampleTextColors(
  ctx: CanvasRenderingContext2D,
  cw: number,
  ch: number,
  nx: number,
  ny: number,
  nw: number,
  nh: number
): { bgColor: string; textColor: string } {
  const x0 = Math.max(0, Math.floor(nx * cw));
  const y0 = Math.max(0, Math.floor(ny * ch));
  const x1 = Math.min(cw - 1, Math.ceil((nx + nw) * cw));
  const y1 = Math.min(ch - 1, Math.ceil((ny + nh) * ch));

  const bgR: number[] = [];
  const bgG: number[] = [];
  const bgB: number[] = [];
  const pad = 2;

  const pushBg = (px: number, py: number) => {
    if (px < 0 || py < 0 || px >= cw || py >= ch) return;
    const d = ctx.getImageData(px, py, 1, 1).data;
    bgR.push(d[0]);
    bgG.push(d[1]);
    bgB.push(d[2]);
  };

  const stepX = Math.max(1, Math.floor((x1 - x0) / 10));
  for (let px = x0; px <= x1; px += stepX) {
    pushBg(px, y0 - pad);
    pushBg(px, y1 + pad);
  }
  pushBg(x0 - pad, Math.floor((y0 + y1) / 2));
  pushBg(x1 + pad, Math.floor((y0 + y1) / 2));

  const mr = median(bgR);
  const mg = median(bgG);
  const mb = median(bgB);
  const bgColor = toHex(mr, mg, mb);

  // Sample ink pixels with highest color distance from background
  const rw = Math.max(1, Math.min(cw - x0, x1 - x0));
  const rh = Math.max(1, Math.min(ch - y0, y1 - y0));
  const samples: Array<{ dist: number; r: number; g: number; b: number }> = [];
  try {
    const img = ctx.getImageData(x0, y0, rw, rh).data;
    const stride = Math.max(1, Math.floor((rw * rh) / 600));
    for (let i = 0; i < rw * rh; i += stride) {
      const idx = i * 4;
      const r = img[idx];
      const g = img[idx + 1];
      const b = img[idx + 2];
      const dist = Math.hypot(r - mr, g - mg, b - mb);
      if (dist > 36) {
        samples.push({ dist, r, g, b });
      }
    }
  } catch {
    // Canvas read fallback
  }

  let textColor = '#111827';
  if (samples.length > 0) {
    samples.sort((a, b) => b.dist - a.dist);
    const top = samples.slice(0, Math.max(3, Math.ceil(samples.length * 0.25)));
    const ar = top.reduce((s, p) => s + p.r, 0) / top.length;
    const ag = top.reduce((s, p) => s + p.g, 0) / top.length;
    const ab = top.reduce((s, p) => s + p.b, 0) / top.length;
    textColor = toHex(ar, ag, ab);
  } else {
    const lum = 0.299 * mr + 0.587 * mg + 0.114 * mb;
    textColor = lum < 128 ? '#FFFFFF' : '#111827';
  }

  return { bgColor, textColor };
}

export async function extractEditableTextItems(
  doc: LoadedPdfDoc,
  pageNumber: number,
  renderedCanvas?: HTMLCanvasElement
): Promise<ExtractedPdfTextItem[]> {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent();
  const styles = (textContent.styles ?? {}) as Record<string, { fontFamily?: string }>;
  const pw = Math.max(1, viewport.width);
  const ph = Math.max(1, viewport.height);
  const ctx = renderedCanvas?.getContext('2d', { willReadFrequently: true }) ?? null;

  interface RawRun {
    str: string;
    xPt: number;
    baselineYPt: number;
    widthPt: number;
    heightPt: number;
    fontSize: number;
    fontName: string;
    meta: { fontFamily: PdfFontFamily; bold: boolean; italic: boolean };
  }

  const raws: RawRun[] = [];
  for (const item of textContent.items) {
    if (!('str' in item)) continue;
    const str = item.str;
    if (!str || !str.trim()) continue;
    const tx = item.transform;
    const xPt = tx[4];
    const baselineYPt = tx[5];
    const fontSize = Math.max(4, Math.hypot(tx[0], tx[1]) || item.height || 10);
    const heightPt = Math.max(fontSize, item.height || fontSize);
    const widthPt = Math.max(fontSize * 0.35, item.width || str.length * fontSize * 0.5);
    const fontName = item.fontName || '';
    const styleObj = styles[fontName];
    const meta = detectFontMeta(fontName, styleObj?.fontFamily);
    raws.push({ str, xPt, baselineYPt, widthPt, heightPt, fontSize, fontName, meta });
  }

  // Group strictly only runs on the SAME baseline, SAME font style, and TIGHT horizontal gap
  // so tables, columns, labels, and numbers NEVER merge and lose alignment!
  raws.sort((a, b) => b.baselineYPt - a.baselineYPt || a.xPt - b.xPt);
  const groups: RawRun[][] = [];
  for (const run of raws) {
    const prevGroup = groups[groups.length - 1];
    if (prevGroup) {
      const last = prevGroup[prevGroup.length - 1];
      const minFont = Math.min(last.fontSize, run.fontSize);
      const sameBaseline = Math.abs(last.baselineYPt - run.baselineYPt) <= Math.max(1.2, minFont * 0.18);
      const gap = run.xPt - (last.xPt + last.widthPt);
      const tightGap = gap <= Math.max(5.5, minFont * 0.65) && gap >= -2;
      const sameStyle =
        last.meta.fontFamily === run.meta.fontFamily &&
        last.meta.bold === run.meta.bold &&
        last.meta.italic === run.meta.italic &&
        Math.abs(last.fontSize - run.fontSize) <= 0.8;
      if (sameBaseline && tightGap && sameStyle) {
        prevGroup.push(run);
        continue;
      }
    }
    groups.push([run]);
  }

  return groups
    .map((grp) => {
      let text = '';
      for (let i = 0; i < grp.length; i++) {
        const cur = grp[i];
        if (i > 0) {
          const prev = grp[i - 1];
          const gap = cur.xPt - (prev.xPt + prev.widthPt);
          if (gap > cur.fontSize * 0.16 && !text.endsWith(' ') && !cur.str.startsWith(' ')) {
            text += ' ';
          }
        }
        text += cur.str;
      }
      const cleanText = text.replace(/\s+/g, ' ').trim();
      const first = grp[0];
      const xPt = Math.min(...grp.map((g) => g.xPt));
      const maxXPt = Math.max(...grp.map((g) => g.xPt + g.widthPt));
      const widthPt = Math.max(first.fontSize * 0.4, maxXPt - xPt);
      const baselineYPt = grp.reduce((s, g) => s + g.baselineYPt, 0) / grp.length;
      const fontSize = Math.round(first.fontSize * 100) / 100;
      const ascentPt = fontSize * 0.82;
      const descentPt = fontSize * 0.24;
      const heightPt = Math.max(first.heightPt, ascentPt + descentPt);
      const yTopPt = ph - baselineYPt - ascentPt;

      const nx = Math.max(0, Math.min(0.99, xPt / pw));
      const ny = Math.max(0, Math.min(0.99, yTopPt / ph));
      const nw = Math.max(0.01, Math.min(1 - nx, widthPt / pw));
      const nh = Math.max(0.01, Math.min(0.5, heightPt / ph));

      const sampled =
        ctx && renderedCanvas
          ? sampleTextColors(ctx, renderedCanvas.width, renderedCanvas.height, nx, ny, nw, nh)
          : { bgColor: '#FFFFFF', textColor: '#111827' };

      return {
        id: makeId('txt'),
        text: cleanText,
        x: nx,
        y: ny,
        width: nw,
        height: nh,
        xPt,
        baselineYPt,
        widthPt,
        heightPt,
        fontSize,
        fontFamily: first.meta.fontFamily,
        fontName: first.fontName,
        bold: first.meta.bold,
        italic: first.meta.italic,
        textColor: sampled.textColor,
        bgColor: sampled.bgColor,
      };
    })
    .filter((t) => t.text.length > 0);
}
