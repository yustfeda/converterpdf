import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import type { EditorPageState, PageNumberConfig, PdfAnnotation, PdfFontFamily, WatermarkConfig } from '../types';
import { bytesToBlob, dataUrlToUint8Array, hexToRgbNormalized } from './format';

function toSafeText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

type FontSet = Record<
  PdfFontFamily,
  {
    regular: Awaited<ReturnType<PDFDocument['embedFont']>>;
    bold: Awaited<ReturnType<PDFDocument['embedFont']>>;
    italic: Awaited<ReturnType<PDFDocument['embedFont']>>;
    boldItalic: Awaited<ReturnType<PDFDocument['embedFont']>>;
  }
>;

function pickFont(fonts: FontSet, family: PdfFontFamily = 'helvetica', bold = false, italic = false) {
  const f = fonts[family] ?? fonts.helvetica;
  if (bold && italic) return f.boldItalic;
  if (bold) return f.bold;
  if (italic) return f.italic;
  return f.regular;
}

/** Check whether a replacement annotation was actually modified from the original PDF text */
export function isReplacementModified(ann: PdfAnnotation): boolean {
  if (!ann.isReplacement) return true;
  if ((ann.text ?? '') !== (ann.originalText ?? '')) return true;
  if (ann.origFontSize !== undefined && Math.abs((ann.fontSize ?? ann.origFontSize) - ann.origFontSize) > 0.05) return true;
  if (ann.origFontFamily !== undefined && (ann.fontFamily ?? ann.origFontFamily) !== ann.origFontFamily) return true;
  if (ann.origBold !== undefined && Boolean(ann.bold) !== Boolean(ann.origBold)) return true;
  if (ann.origItalic !== undefined && Boolean(ann.italic) !== Boolean(ann.origItalic)) return true;
  if (ann.origColor !== undefined && (ann.color ?? '').toLowerCase() !== ann.origColor.toLowerCase()) return true;
  if (ann.origAlign !== undefined && (ann.align ?? 'left') !== ann.origAlign) return true;
  if (ann.origX !== undefined && Math.abs(ann.x - ann.origX) > 0.001) return true;
  if (ann.origY !== undefined && Math.abs(ann.y - ann.origY) > 0.001) return true;
  return false;
}

export async function exportEditedPdf(params: {
  pages: EditorPageState[];
  sourceBuffers: Record<string, ArrayBuffer>;
  watermark: WatermarkConfig;
  pageNumbers: PageNumberConfig;
  title?: string;
}): Promise<Blob> {
  const outDoc = await PDFDocument.create();
  if (params.title) outDoc.setTitle(toSafeText(params.title));
  outDoc.setCreator('doc.convert by satupintu.click');
  outDoc.setProducer('doc.convert');

  const fonts: FontSet = {
    helvetica: {
      regular: await outDoc.embedFont(StandardFonts.Helvetica),
      bold: await outDoc.embedFont(StandardFonts.HelveticaBold),
      italic: await outDoc.embedFont(StandardFonts.HelveticaOblique),
      boldItalic: await outDoc.embedFont(StandardFonts.HelveticaBoldOblique),
    },
    times: {
      regular: await outDoc.embedFont(StandardFonts.TimesRoman),
      bold: await outDoc.embedFont(StandardFonts.TimesRomanBold),
      italic: await outDoc.embedFont(StandardFonts.TimesRomanItalic),
      boldItalic: await outDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
    },
    courier: {
      regular: await outDoc.embedFont(StandardFonts.Courier),
      bold: await outDoc.embedFont(StandardFonts.CourierBold),
      italic: await outDoc.embedFont(StandardFonts.CourierOblique),
      boldItalic: await outDoc.embedFont(StandardFonts.CourierBoldOblique),
    },
  };

  const loadedSources = new Map<string, PDFDocument>();
  for (const [key, buf] of Object.entries(params.sourceBuffers)) {
    const src = await PDFDocument.load(buf.slice(0), { ignoreEncryption: true });
    loadedSources.set(key, src);
  }

  for (let i = 0; i < params.pages.length; i++) {
    const pState = params.pages[i];
    let page;
    if (pState.sourceKey && loadedSources.has(pState.sourceKey)) {
      const srcDoc = loadedSources.get(pState.sourceKey)!;
      const [copied] = await outDoc.copyPages(srcDoc, [pState.sourcePageIndex]);
      page = outDoc.addPage(copied);
      const baseRot = page.getRotation().angle;
      page.setRotation(degrees((baseRot + pState.rotation) % 360));
    } else {
      page = outDoc.addPage([pState.width || 595.28, pState.height || 841.89]);
      if (pState.rotation % 360 !== 0) {
        page.setRotation(degrees(pState.rotation % 360));
      }
    }

    const { width: pw, height: ph } = page.getSize();

    // Watermark layer
    if (params.watermark.enabled && params.watermark.text.trim()) {
      const wmRgb = hexToRgbNormalized(params.watermark.color);
      const wmText = toSafeText(params.watermark.text.trim());
      const wmSize = params.watermark.fontSize;
      const wmFont = fonts.helvetica.bold;
      const wmW = wmFont.widthOfTextAtSize(wmText, wmSize);
      page.drawText(wmText, {
        x: pw / 2 - (wmW * Math.cos((params.watermark.angle * Math.PI) / 180)) / 2,
        y: ph / 2 - (wmW * Math.sin((params.watermark.angle * Math.PI) / 180)) / 2,
        size: wmSize,
        font: wmFont,
        color: rgb(wmRgb.r, wmRgb.g, wmRgb.b),
        opacity: params.watermark.opacity,
        rotate: degrees(params.watermark.angle),
      });
    }

    // Annotations & ONLY truly modified replacement text layers
    for (const ann of pState.annotations) {
      if (ann.isReplacement && !isReplacementModified(ann)) {
        // Leave original PDF vector text 100% untouched!
        continue;
      }
      await drawAnnotationOnPage(outDoc, page, ann, pw, ph, fonts);
    }

    // Page number layer
    if (params.pageNumbers.enabled) {
      const num = params.pageNumbers.startAt + i;
      const total = params.pageNumbers.startAt + params.pages.length - 1;
      const label =
        params.pageNumbers.format === 'of'
          ? `${num} / ${total}`
          : params.pageNumbers.format === 'hal'
            ? `Halaman ${num} dari ${total}`
            : `${num}`;
      const size = params.pageNumbers.fontSize || 10;
      const fontReg = fonts.helvetica.regular;
      const tw = fontReg.widthOfTextAtSize(label, size);
      let x = pw / 2 - tw / 2;
      let y = 22;
      if (params.pageNumbers.position === 'bottom-right') x = pw - tw - 28;
      else if (params.pageNumbers.position === 'bottom-left') x = 28;
      else if (params.pageNumbers.position === 'top-right') {
        x = pw - tw - 28;
        y = ph - 28;
      }
      page.drawText(label, {
        x,
        y,
        size,
        font: fontReg,
        color: rgb(0.28, 0.34, 0.41),
      });
    }
  }

  const outBytes = await outDoc.save({ useObjectStreams: true });
  return bytesToBlob(outBytes, 'application/pdf');
}

async function drawAnnotationOnPage(
  doc: PDFDocument,
  page: ReturnType<PDFDocument['addPage']>,
  ann: PdfAnnotation,
  pw: number,
  ph: number,
  fonts: FontSet
) {
  const c = hexToRgbNormalized(ann.color || '#111827');
  const color = rgb(c.r, c.g, c.b);
  const opacity = ann.opacity ?? 1;
  const strokeW = ann.strokeWidth ?? 2;

  const x = ann.x * pw;
  const w = ann.width * pw;
  const h = ann.height * ph;
  const y = ph - (ann.y + ann.height) * ph;

  if (ann.type === 'text') {
    const fSize = ann.fontSize ?? ann.origFontSize ?? 12;
    const activeFont = pickFont(fonts, ann.fontFamily, ann.bold, ann.italic);

    if (ann.isReplacement && ann.origXPt !== undefined && ann.origBaselineYPt !== undefined) {
      const origW = ann.origWidthPt ?? w;
      const origFs = ann.origFontSize ?? fSize;
      const coverPadX = 0.6;
      const coverDescent = origFs * 0.28;
      const coverHeight = Math.max(origFs * 1.18, ann.origHeightPt ?? origFs * 1.18);

      // Tightly mask ONLY the exact original text bounding box (never neighboring columns)
      if (!ann.transparentBg) {
        const bg = hexToRgbNormalized(ann.fillColor || '#FFFFFF');
        page.drawRectangle({
          x: Math.max(0, ann.origXPt - coverPadX),
          y: Math.max(0, ann.origBaselineYPt - coverDescent),
          width: Math.max(4, origW + coverPadX * 2),
          height: coverHeight,
          color: rgb(bg.r, bg.g, bg.b),
          opacity: 1,
        });
      }

      if (ann.text) {
        // Exact baseline position + any explicit user drag offset from select tool
        const deltaX = ann.origX !== undefined ? (ann.x - ann.origX) * pw : 0;
        const deltaY = ann.origY !== undefined ? (ann.origY - ann.y) * ph : 0;
        const anchorX = ann.origXPt + deltaX;
        let ly = ann.origBaselineYPt + deltaY;
        const boxW = Math.max(origW, w);
        const lines = toSafeText(ann.text).split('\n');

        for (const line of lines) {
          const lineW = activeFont.widthOfTextAtSize(line, fSize);
          let drawX = anchorX;
          if (ann.align === 'center') drawX = anchorX + (boxW - lineW) / 2;
          else if (ann.align === 'right') drawX = anchorX + boxW - lineW;
          page.drawText(line, {
            x: Math.max(0, drawX),
            y: ly,
            size: fSize,
            font: activeFont,
            color,
            opacity,
          });
          ly -= fSize * 1.2;
        }
      }
      return;
    }

    // Standard added text box
    if (!ann.transparentBg && ann.fillColor) {
      const bg = hexToRgbNormalized(ann.fillColor);
      page.drawRectangle({
        x: Math.max(0, x),
        y: Math.max(0, y),
        width: Math.max(8, w),
        height: Math.max(fSize + 4, h),
        color: rgb(bg.r, bg.g, bg.b),
        opacity: 1,
      });
    }

    if (ann.text) {
      const lines = toSafeText(ann.text).split('\n');
      let ly = ph - ann.y * ph - fSize * 0.85;
      for (const line of lines) {
        const lineW = activeFont.widthOfTextAtSize(line, fSize);
        let drawX = x;
        if (ann.align === 'center') drawX = x + (w - lineW) / 2;
        else if (ann.align === 'right') drawX = x + w - lineW;
        page.drawText(line, {
          x: Math.max(0, drawX),
          y: ly,
          size: fSize,
          font: activeFont,
          color,
          opacity,
        });
        ly -= fSize * 1.2;
      }
    }
    return;
  }

  if (ann.type === 'highlight') {
    page.drawRectangle({
      x,
      y,
      width: Math.max(4, w),
      height: Math.max(4, h),
      color,
      opacity: Math.min(0.45, opacity),
    });
    return;
  }

  if (ann.type === 'rect') {
    const fill = ann.fillColor ? hexToRgbNormalized(ann.fillColor) : null;
    page.drawRectangle({
      x,
      y,
      width: Math.max(2, w),
      height: Math.max(2, h),
      borderColor: color,
      borderWidth: strokeW,
      color: fill ? rgb(fill.r, fill.g, fill.b) : undefined,
      opacity,
    });
    return;
  }

  if (ann.type === 'circle') {
    page.drawEllipse({
      x: x + w / 2,
      y: y + h / 2,
      xScale: Math.max(2, w / 2),
      yScale: Math.max(2, h / 2),
      borderColor: color,
      borderWidth: strokeW,
      opacity,
    });
    return;
  }

  if (ann.type === 'line') {
    const x1 = ann.x * pw;
    const y1 = ph - ann.y * ph;
    const x2 = (ann.x2 ?? ann.x + ann.width) * pw;
    const y2 = ph - (ann.y2 ?? ann.y + ann.height) * ph;
    page.drawLine({
      start: { x: x1, y: y1 },
      end: { x: x2, y: y2 },
      thickness: strokeW,
      color,
      opacity,
    });
    return;
  }

  if (ann.type === 'draw' && ann.points && ann.points.length > 1) {
    for (let i = 1; i < ann.points.length; i++) {
      const a = ann.points[i - 1];
      const b = ann.points[i];
      page.drawLine({
        start: { x: a.x * pw, y: ph - a.y * ph },
        end: { x: b.x * pw, y: ph - b.y * ph },
        thickness: strokeW,
        color,
        opacity,
      });
    }
    return;
  }

  if (ann.type === 'note' && ann.text) {
    const boxW = Math.max(120, w);
    const boxH = Math.max(48, h);
    const ny = ph - ann.y * ph - boxH;
    page.drawRectangle({
      x,
      y: ny,
      width: boxW,
      height: boxH,
      color: rgb(0.99, 0.96, 0.78),
      borderColor: rgb(0.75, 0.62, 0.18),
      borderWidth: 1,
      opacity: 0.95,
    });
    const noteLines = toSafeText(ann.text).split('\n').slice(0, 5);
    let ly = ny + boxH - 14;
    for (const line of noteLines) {
      page.drawText(line.slice(0, 38), {
        x: x + 6,
        y: ly,
        size: 9,
        font: fonts.helvetica.bold,
        color: rgb(0.24, 0.19, 0.04),
      });
      ly -= 12;
    }
    return;
  }

  if (ann.type === 'image' && ann.imageDataUrl) {
    const bytes = dataUrlToUint8Array(ann.imageDataUrl);
    const isPng = ann.imageDataUrl.startsWith('data:image/png');
    const embedded = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    page.drawImage(embedded, {
      x,
      y,
      width: Math.max(10, w),
      height: Math.max(10, h),
      opacity,
    });
  }
}
