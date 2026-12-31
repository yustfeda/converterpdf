import { Document, HeadingLevel, Packer, Paragraph, TextRun, AlignmentType } from 'docx';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import PptxGenJS from 'pptxgenjs';
import * as XLSX from 'xlsx';
import type { TextBlock } from '../types';
import { bytesToBlob, stripExtension } from './format';
import { canvasToBlob, disposePdfDocument, extractPdfContent, loadPdfDocument, renderPdfPageToCanvas } from './pdfEngine';

export interface RenderedImageResult {
  pageNumber: number;
  filename: string;
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
}

export async function convertPdfToImages(
  pdfBytes: ArrayBuffer,
  baseName: string,
  options: {
    format: 'png' | 'jpeg' | 'webp';
    scale: number;
    quality: number;
    pages: number[];
    grayscale?: boolean;
    onProgress?: (current: number, total: number) => void;
  }
): Promise<RenderedImageResult[]> {
  const doc = await loadPdfDocument(pdfBytes);
  const mimeType = options.format === 'png'
    ? 'image/png'
    : options.format === 'webp'
      ? 'image/webp'
      : 'image/jpeg';
  const ext = options.format === 'jpeg' ? 'jpg' : options.format;
  const stem = stripExtension(baseName);

  const results: RenderedImageResult[] = [];
  for (let i = 0; i < options.pages.length; i++) {
    const pageNumber = options.pages[i];
    if (pageNumber < 1 || pageNumber > doc.numPages) continue;
    const canvas = await renderPdfPageToCanvas(doc, pageNumber, {
      scale: options.scale,
      grayscale: options.grayscale,
    });
    const blob = await canvasToBlob(canvas, mimeType, options.quality);
    const dataUrl = canvas.toDataURL(mimeType, options.quality);
    results.push({
      pageNumber,
      filename: `${stem}_hal_${String(pageNumber).padStart(2, '0')}.${ext}`,
      blob,
      dataUrl,
      width: canvas.width,
      height: canvas.height,
    });
    options.onProgress?.(i + 1, options.pages.length);
  }
  await disposePdfDocument(doc);
  return results;
}

export async function createZipFromBlobs(
  items: Array<{ filename: string; blob: Blob }>
): Promise<Blob> {
  const zip = new JSZip();
  for (const item of items) {
    zip.file(item.filename, item.blob);
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

export const PAGE_DIMENSIONS_PT: Record<string, [number, number]> = {
  A4: [595.28, 841.89],
  Letter: [612, 792],
  Legal: [612, 1008],
  F4: [609.45, 935.43],
};

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar.'));
    img.src = src;
  });
}

async function normalizeImageToBytes(
  file: File,
  rotation: number,
  jpegQuality = 0.92
): Promise<{ bytes: Uint8Array; isPng: boolean; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(url);
    const rotated = rotation % 180 !== 0;
    const w = rotated ? img.naturalHeight : img.naturalWidth;
    const h = rotated ? img.naturalWidth : img.naturalHeight;

    const isPng = file.type === 'image/png' && rotation % 360 === 0;
    if (isPng) {
      const buf = await file.arrayBuffer();
      return { bytes: new Uint8Array(buf), isPng: true, width: img.naturalWidth, height: img.naturalHeight };
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Kanvas browser tidak tersedia.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

    const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await canvasToBlob(canvas, outMime, jpegQuality);
    const buf = await blob.arrayBuffer();
    return { bytes: new Uint8Array(buf), isPng: outMime === 'image/png', width: w, height: h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function convertImagesToPdf(
  items: Array<{ file: File; rotation: number }>,
  options: {
    pageSize: 'A4' | 'Letter' | 'Legal' | 'F4' | 'FIT';
    orientation: 'portrait' | 'landscape' | 'auto';
    marginPt: number;
    fitMode: 'contain' | 'cover';
    quality: number;
    onProgress?: (current: number, total: number) => void;
  }
): Promise<Blob> {
  const pdf = await PDFDocument.create();
  pdf.setCreator('doc.convert by satupintu.click');
  pdf.setProducer('doc.convert');

  for (let i = 0; i < items.length; i++) {
    const { file, rotation } = items[i];
    const encoded = await normalizeImageToBytes(file, rotation, options.quality);
    const embedded = encoded.isPng
      ? await pdf.embedPng(encoded.bytes)
      : await pdf.embedJpg(encoded.bytes);

    let pw: number;
    let ph: number;
    if (options.pageSize === 'FIT') {
      pw = encoded.width;
      ph = encoded.height;
    } else {
      const [baseW, baseH] = PAGE_DIMENSIONS_PT[options.pageSize] ?? PAGE_DIMENSIONS_PT.A4;
      const useLandscape = options.orientation === 'landscape'
        || (options.orientation === 'auto' && encoded.width > encoded.height);
      pw = useLandscape ? Math.max(baseW, baseH) : Math.min(baseW, baseH);
      ph = useLandscape ? Math.min(baseW, baseH) : Math.max(baseW, baseH);
    }

    const page = pdf.addPage([pw, ph]);
    const margin = options.pageSize === 'FIT' ? 0 : options.marginPt;
    const maxW = Math.max(10, pw - margin * 2);
    const maxH = Math.max(10, ph - margin * 2);
    const ratio = options.fitMode === 'cover'
      ? Math.max(maxW / encoded.width, maxH / encoded.height)
      : Math.min(maxW / encoded.width, maxH / encoded.height);
    const drawW = encoded.width * ratio;
    const drawH = encoded.height * ratio;
    const x = (pw - drawW) / 2;
    const y = (ph - drawH) / 2;

    page.drawImage(embedded, { x, y, width: drawW, height: drawH });
    options.onProgress?.(i + 1, items.length);
  }

  const outBytes = await pdf.save();
  return bytesToBlob(outBytes, 'application/pdf');
}

function sanitizePdfWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

function wrapTextLines(
  text: string,
  font: { widthOfTextAtSize: (t: string, s: number) => number },
  size: number,
  maxWidth: number
): string[] {
  const safe = sanitizePdfWinAnsi(text);
  const paragraphs = safe.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

export async function convertTextBlocksToPdf(options: {
  title: string;
  blocks: TextBlock[];
  fontFamily: 'helvetica' | 'times' | 'courier';
  fontSize: number;
  pageSize: 'A4' | 'Letter' | 'Legal' | 'F4';
  marginPt: number;
  headerText?: string;
  footerText?: string;
  showPageNumbers: boolean;
}): Promise<Blob> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sanitizePdfWinAnsi(options.title || 'Dokumen'));
  pdf.setCreator('doc.convert by satupintu.click');

  const regularMap = {
    helvetica: StandardFonts.Helvetica,
    times: StandardFonts.TimesRoman,
    courier: StandardFonts.Courier,
  };
  const boldMap = {
    helvetica: StandardFonts.HelveticaBold,
    times: StandardFonts.TimesRomanBold,
    courier: StandardFonts.CourierBold,
  };
  const italicMap = {
    helvetica: StandardFonts.HelveticaOblique,
    times: StandardFonts.TimesRomanItalic,
    courier: StandardFonts.CourierOblique,
  };

  const fontReg = await pdf.embedFont(regularMap[options.fontFamily]);
  const fontBold = await pdf.embedFont(boldMap[options.fontFamily]);
  const fontItalic = await pdf.embedFont(italicMap[options.fontFamily]);

  const [pw, ph] = PAGE_DIMENSIONS_PT[options.pageSize] ?? PAGE_DIMENSIONS_PT.A4;
  const margin = options.marginPt;
  const usableW = pw - margin * 2;
  const topStart = ph - margin - (options.headerText ? 22 : 0);
  const bottomLimit = margin + (options.footerText || options.showPageNumbers ? 24 : 0);

  const ink = rgb(0.06, 0.125, 0.098);
  const muted = rgb(0.29, 0.36, 0.33);
  const accent = rgb(0.059, 0.239, 0.18);
  const lineClr = rgb(0.79, 0.84, 0.81);

  let page = pdf.addPage([pw, ph]);
  let cursorY = topStart;

  const ensureSpace = (needed: number) => {
    if (cursorY - needed < bottomLimit) {
      page = pdf.addPage([pw, ph]);
      cursorY = topStart;
    }
  };

  for (const block of options.blocks) {
    if (block.type === 'divider') {
      ensureSpace(20);
      cursorY -= 8;
      page.drawLine({
        start: { x: margin, y: cursorY },
        end: { x: pw - margin, y: cursorY },
        thickness: 0.75,
        color: lineClr,
      });
      cursorY -= 12;
      continue;
    }

    const isH1 = block.type === 'heading1';
    const isH2 = block.type === 'heading2';
    const isQuote = block.type === 'quote';
    const isBullet = block.type === 'bullet';

    const size = isH1
      ? options.fontSize * 1.65
      : isH2
        ? options.fontSize * 1.25
        : isQuote
          ? options.fontSize * 0.98
          : options.fontSize;
    const lineHeight = size * (isH1 ? 1.3 : 1.5);
    const activeFont = isH1 || isH2 ? fontBold : isQuote ? fontItalic : fontReg;
    const activeColor = isH1 ? accent : isQuote ? muted : ink;
    const indent = isBullet ? 16 : isQuote ? 18 : 0;
    const rawContent = isBullet ? block.content.trim() : block.content;
    const lines = wrapTextLines(rawContent, activeFont, size, usableW - indent);

    if (isH1) cursorY -= 4;
    if (isH2) cursorY -= 6;

    const quoteTopY = cursorY;
    for (let li = 0; li < lines.length; li++) {
      ensureSpace(lineHeight);
      const line = lines[li];
      const textW = activeFont.widthOfTextAtSize(line, size);
      let drawX = margin + indent;
      if (block.align === 'center') drawX = margin + (usableW - textW) / 2;
      else if (block.align === 'right') drawX = pw - margin - textW;

      if (isBullet && li === 0) {
        page.drawText('-', {
          x: margin + 4,
          y: cursorY - size,
          size,
          font: fontBold,
          color: accent,
        });
      }

      if (isQuote) {
        page.drawLine({
          start: { x: margin + 6, y: cursorY - lineHeight + 2 },
          end: { x: margin + 6, y: cursorY },
          thickness: 2,
          color: accent,
        });
      }

      page.drawText(line, {
        x: Math.max(margin, drawX),
        y: cursorY - size,
        size,
        font: activeFont,
        color: activeColor,
      });
      cursorY -= lineHeight;
    }

    if (isQuote && cursorY === quoteTopY) {
      cursorY -= lineHeight;
    }
    cursorY -= isH1 ? 10 : isH2 ? 6 : 7;
  }

  // Draw headers, footers, page numbers
  const pages = pdf.getPages();
  const total = pages.length;
  pages.forEach((p, idx) => {
    if (options.headerText) {
      const safeHeader = sanitizePdfWinAnsi(options.headerText);
      p.drawText(safeHeader, {
        x: margin,
        y: ph - margin + 2,
        size: 8.5,
        font: fontReg,
        color: muted,
      });
      p.drawLine({
        start: { x: margin, y: ph - margin - 6 },
        end: { x: pw - margin, y: ph - margin - 6 },
        thickness: 0.5,
        color: lineClr,
      });
    }
    if (options.footerText || options.showPageNumbers) {
      p.drawLine({
        start: { x: margin, y: margin + 12 },
        end: { x: pw - margin, y: margin + 12 },
        thickness: 0.5,
        color: lineClr,
      });
    }
    if (options.footerText) {
      p.drawText(sanitizePdfWinAnsi(options.footerText), {
        x: margin,
        y: margin - 2,
        size: 8.5,
        font: fontReg,
        color: muted,
      });
    }
    if (options.showPageNumbers) {
      const numLabel = `${idx + 1} / ${total}`;
      const nw = fontReg.widthOfTextAtSize(numLabel, 8.5);
      p.drawText(numLabel, {
        x: pw - margin - nw,
        y: margin - 2,
        size: 8.5,
        font: fontReg,
        color: muted,
      });
    }
  });

  const outBytes = await pdf.save();
  return bytesToBlob(outBytes, 'application/pdf');
}

export async function convertPdfToWord(
  pdfBytes: ArrayBuffer,
  options?: { includePageBreaks?: boolean; detectHeadings?: boolean }
): Promise<{ blob: Blob; pageCount: number; paragraphCount: number }> {
  const doc = await loadPdfDocument(pdfBytes);
  const pages = await extractPdfContent(doc);
  const children: Paragraph[] = [];
  let paragraphCount = 0;

  for (let pi = 0; pi < pages.length; pi++) {
    const p = pages[pi];
    if (pi > 0 && options?.includePageBreaks !== false) {
      children.push(new Paragraph({ pageBreakBefore: true, children: [] }));
    }

    const medianFont = p.lines.length
      ? [...p.lines].sort((a, b) => a.fontSize - b.fontSize)[Math.floor(p.lines.length / 2)].fontSize
      : 11;

    if (p.lines.length === 0) {
      children.push(new Paragraph({
        children: [new TextRun({ text: `[Halaman ${p.pageNumber} — tidak ditemukan teks yang dapat diekstrak]`, italics: true, color: '667870' })],
      }));
      paragraphCount++;
    } else {
      for (const line of p.lines) {
        const isHeading1 = options?.detectHeadings !== false && line.fontSize >= medianFont * 1.45 && line.text.length < 140;
        const isHeading2 = options?.detectHeadings !== false && !isHeading1 && line.fontSize >= medianFont * 1.2 && line.text.length < 160;
        children.push(
          new Paragraph({
            heading: isHeading1 ? HeadingLevel.HEADING_1 : isHeading2 ? HeadingLevel.HEADING_2 : undefined,
            alignment: AlignmentType.LEFT,
            spacing: { after: isHeading1 ? 180 : isHeading2 ? 120 : 80 },
            children: [
              new TextRun({
                text: line.text,
                size: Math.max(18, Math.min(48, Math.round(line.fontSize * 2))),
                bold: isHeading1 || isHeading2,
                font: 'Calibri',
              }),
            ],
          })
        );
        paragraphCount++;
      }
    }
  }

  const wordDoc = new Document({
    creator: 'doc.convert by satupintu.click',
    sections: [{ properties: {}, children }],
  });

  const blob = await Packer.toBlob(wordDoc);
  const pageCount = doc.numPages;
  await disposePdfDocument(doc);
  return { blob, pageCount, paragraphCount };
}

function parseMaybeNumber(value: string): string | number {
  const cleaned = value.trim();
  if (!cleaned) return '';
  // Indonesian / standard numeric parsing without harming dates/codes
  if (/^-?\d{1,3}([.,]\d{3})*([.,]\d+)?$/.test(cleaned) || /^-?\d+(\.\d+)?$/.test(cleaned)) {
    // Only convert plain decimals or dot-grouped integers
    if (/^-?\d+(\.\d+)?$/.test(cleaned) && !/^0\d+/.test(cleaned)) {
      const n = Number(cleaned);
      if (Number.isFinite(n)) return n;
    }
  }
  return cleaned;
}

export async function convertPdfToExcel(
  pdfBytes: ArrayBuffer,
  options?: { combineIntoOneSheet?: boolean; parseNumbers?: boolean }
): Promise<{ blob: Blob; pageCount: number; rowCount: number; previewRows: string[][] }> {
  const doc = await loadPdfDocument(pdfBytes);
  const pages = await extractPdfContent(doc);
  const wb = XLSX.utils.book_new();
  let totalRows = 0;
  let previewRows: string[][] = [];

  const applyColWidths = (ws: XLSX.WorkSheet, rows: Array<Array<string | number>>) => {
    const widths: number[] = [];
    for (const r of rows) {
      r.forEach((cell, idx) => {
        const len = String(cell ?? '').length;
        widths[idx] = Math.min(52, Math.max(widths[idx] ?? 10, len + 2));
      });
    }
    ws['!cols'] = widths.map((wch) => ({ wch }));
  };

  if (options?.combineIntoOneSheet) {
    const combined: Array<Array<string | number>> = [];
    for (const p of pages) {
      combined.push([`--- Halaman ${p.pageNumber} ---`]);
      for (const r of p.rows) {
        combined.push(options?.parseNumbers ? r.map(parseMaybeNumber) : r);
      }
      combined.push([]);
    }
    totalRows = combined.length;
    previewRows = pages[0]?.rows.slice(0, 12) ?? [];
    const ws = XLSX.utils.aoa_to_sheet(combined.length ? combined : [['Tidak ada data teks yang ditemukan']]);
    applyColWidths(ws, combined);
    XLSX.utils.book_append_sheet(wb, ws, 'Semua Halaman');
  } else {
    for (const p of pages) {
      const sheetRows = p.rows.map((r) => (options?.parseNumbers ? r.map(parseMaybeNumber) : r));
      totalRows += sheetRows.length;
      if (p.pageNumber === 1) previewRows = p.rows.slice(0, 12);
      const ws = XLSX.utils.aoa_to_sheet(sheetRows.length ? sheetRows : [['Halaman kosong / berbasis gambar']]);
      applyColWidths(ws, sheetRows);
      XLSX.utils.book_append_sheet(wb, ws, `Hal ${p.pageNumber}`.slice(0, 31));
    }
  }

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const pageCount = doc.numPages;
  await disposePdfDocument(doc);
  return { blob, pageCount, rowCount: totalRows, previewRows };
}

export async function convertPdfToPptx(
  pdfBytes: ArrayBuffer,
  options: {
    mode: 'image' | 'text';
    scale?: number;
    onProgress?: (current: number, total: number) => void;
  }
): Promise<{ blob: Blob; slideCount: number }> {
  const doc = await loadPdfDocument(pdfBytes);
  const pptx = new PptxGenJS();
  pptx.author = 'doc.convert by satupintu.click';
  pptx.layout = 'LAYOUT_16x9';

  const slideW = 10;
  const slideH = 5.625;

  if (options.mode === 'image') {
    for (let p = 1; p <= doc.numPages; p++) {
      const canvas = await renderPdfPageToCanvas(doc, p, { scale: options.scale ?? 1.6 });
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      const slide = pptx.addSlide();
      slide.background = { color: 'FFFFFF' };

      const imgRatio = canvas.width / canvas.height;
      const slideRatio = slideW / slideH;
      let w = slideW;
      let h = slideH;
      if (imgRatio > slideRatio) {
        h = slideW / imgRatio;
      } else {
        w = slideH * imgRatio;
      }
      slide.addImage({
        data: dataUrl,
        x: (slideW - w) / 2,
        y: (slideH - h) / 2,
        w,
        h,
      });
      options.onProgress?.(p, doc.numPages);
    }
  } else {
    const pages = await extractPdfContent(doc);
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const slide = pptx.addSlide();
      slide.background = { color: 'F4F6F4' };

      if (p.lines.length === 0) {
        slide.addText(`Halaman ${p.pageNumber} tidak berisi teks yang dapat diekstrak.`, {
          x: 0.6,
          y: 2.3,
          w: 8.8,
          h: 0.8,
          fontSize: 16,
          color: '4A5D54',
          align: 'center',
        });
      } else {
        const heading = p.lines[0]?.text ?? `Slide ${p.pageNumber}`;
        const bodyLines = p.lines.slice(1).map((l) => l.text);
        slide.addText(heading, {
          x: 0.6,
          y: 0.45,
          w: 8.8,
          h: 0.7,
          fontSize: 22,
          bold: true,
          color: '0F3D2E',
          valign: 'top',
        });
        if (bodyLines.length > 0) {
          slide.addText(bodyLines.join('\n'), {
            x: 0.6,
            y: 1.3,
            w: 8.8,
            h: 3.9,
            fontSize: 12.5,
            color: '102019',
            valign: 'top',
            lineSpacingMultiple: 1.25,
          });
        }
      }
      slide.addText(`${p.pageNumber}`, {
        x: 9.0,
        y: 5.2,
        w: 0.6,
        h: 0.3,
        fontSize: 9,
        color: '667870',
        align: 'right',
      });
      options.onProgress?.(i + 1, pages.length);
    }
  }

  const out = await pptx.write({ outputType: 'blob' }) as Blob;
  const slideCount = doc.numPages;
  await disposePdfDocument(doc);
  return { blob: out, slideCount };
}
