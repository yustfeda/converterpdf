import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { bytesToBlob } from './format';
import { canvasToBlob, disposePdfDocument, loadPdfDocument, renderPdfPageToCanvas } from './pdfEngine';

export interface CompressPdfOptions {
  /** Target maximum output size in bytes. Algorithm picks highest sharpness fitting this target. */
  targetBytes: number;
  grayscale?: boolean;
  onProgress?: (label: string, percent: number) => void;
}

export interface CompressPdfResult {
  blob: Blob;
  pageCount: number;
  previewUrl: string | null;
  strategy: string;
}

export async function compressPdf(
  pdfBytes: ArrayBuffer,
  options: CompressPdfOptions
): Promise<CompressPdfResult> {
  const originalSize = pdfBytes.byteLength;
  options.onProgress?.('Mengoptimalkan struktur PDF...', 12);

  // Step 1: Always attempt lossless repack first (100% original text & image sharpness)
  const src = await PDFDocument.load(pdfBytes.slice(0), { ignoreEncryption: true });
  src.setTitle('');
  src.setAuthor('');
  src.setSubject('');
  src.setKeywords([]);
  src.setProducer('doc.convert');
  src.setCreator('doc.convert by satupintu.click');
  const losslessBytes = await src.save({ useObjectStreams: true, addDefaultPage: false });
  const losslessBlob = bytesToBlob(losslessBytes, 'application/pdf');
  const pageCount = src.getPageCount();

  if (!options.grayscale && losslessBlob.size <= options.targetBytes && losslessBlob.size < originalSize) {
    let previewUrl: string | null = null;
    try {
      const doc = await loadPdfDocument(losslessBytes);
      const canvas = await renderPdfPageToCanvas(doc, 1, { scale: 0.75 });
      previewUrl = canvas.toDataURL('image/jpeg', 0.85);
      await disposePdfDocument(doc);
    } catch {
      previewUrl = null;
    }
    options.onProgress?.('Selesai tanpa menurunkan ketajaman', 100);
    return {
      blob: losslessBlob,
      pageCount,
      previewUrl,
      strategy: 'Optimasi struktur tanpa hilang ketajaman',
    };
  }

  // Step 2: Adaptive high-quality rendering to hit target MB cleanly
  const doc = await loadPdfDocument(pdfBytes);

  // Ladder from sharpest to smallest; stops at FIRST tier that meets targetBytes!
  const tiers: Array<{ scale: number; quality: number; label: string }> = [
    { scale: 2.0, quality: 0.9, label: 'Resolusi penuh sangat tajam' },
    { scale: 1.75, quality: 0.86, label: 'Resolusi tinggi tajam' },
    { scale: 1.5, quality: 0.82, label: 'Resolusi tinggi seimbang' },
    { scale: 1.35, quality: 0.78, label: 'Resolusi nyaman dibaca' },
    { scale: 1.2, quality: 0.74, label: 'Optimasi ukuran menengah' },
    { scale: 1.05, quality: 0.7, label: 'Optimasi ukuran hemat' },
    { scale: 0.92, quality: 0.65, label: 'Optimasi ukuran ekstra hemat' },
    { scale: 0.82, quality: 0.58, label: 'Optimasi target ukuran kecil' },
  ];

  // Pick a smart starting tier based on ratio to avoid redundant passes on huge PDFs
  const estRatio = options.targetBytes / Math.max(1, losslessBlob.size);
  let startIdx = 0;
  if (estRatio < 0.2) startIdx = 4;
  else if (estRatio < 0.4) startIdx = 2;
  else if (estRatio < 0.65) startIdx = 1;

  let bestBlob: Blob = losslessBlob;
  let bestPreview: string | null = null;
  let bestStrategy = 'Optimasi struktur PDF';

  const renderTier = async (tier: { scale: number; quality: number; label: string }, pct: number) => {
    const outPdf = await PDFDocument.create();
    outPdf.setProducer('doc.convert');
    outPdf.setCreator('doc.convert by satupintu.click');
    let previewUrl: string | null = null;

    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const origViewport = page.getViewport({ scale: 1 });
      const canvas = await renderPdfPageToCanvas(doc, p, {
        scale: tier.scale,
        grayscale: options.grayscale,
      });
      const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', tier.quality);
      if (p === 1) previewUrl = canvas.toDataURL('image/jpeg', 0.82);
      const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
      const embedded = await outPdf.embedJpg(jpgBytes);
      const newPage = outPdf.addPage([origViewport.width, origViewport.height]);
      newPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: origViewport.width,
        height: origViewport.height,
      });
      options.onProgress?.(`Menyesuaikan ukuran (${p}/${doc.numPages} hal)...`, pct + Math.round((p / doc.numPages) * 14));
    }

    const saved = await outPdf.save({ useObjectStreams: true });
    return { blob: bytesToBlob(saved, 'application/pdf'), previewUrl };
  };

  for (let i = startIdx; i < tiers.length; i++) {
    const tier = tiers[i];
    const pct = Math.min(92, 20 + Math.round(((i - startIdx) / Math.max(1, tiers.length - startIdx)) * 70));
    const attempt = await renderTier(tier, pct);

    if (attempt.blob.size < bestBlob.size || bestPreview === null) {
      bestBlob = attempt.blob;
      bestPreview = attempt.previewUrl;
      bestStrategy = tier.label;
    }

    if (attempt.blob.size <= options.targetBytes) {
      bestBlob = attempt.blob;
      bestPreview = attempt.previewUrl;
      bestStrategy = tier.label;
      break;
    }
  }

  // Never accidentally return a file larger than lossless if grayscale wasn't requested
  if (!options.grayscale && losslessBlob.size <= bestBlob.size) {
    bestBlob = losslessBlob;
    bestStrategy = 'Optimasi struktur tanpa hilang ketajaman';
  }

  await disposePdfDocument(doc);
  options.onProgress?.('Selesai', 100);
  return {
    blob: bestBlob,
    pageCount,
    previewUrl: bestPreview,
    strategy: bestStrategy,
  };
}

export interface OfficeInspection {
  type: 'docx' | 'pptx' | 'other';
  totalEntries: number;
  mediaCount: number;
  mediaBytes: number;
  xmlBytes: number;
}

export async function inspectOfficeArchive(file: File): Promise<OfficeInspection> {
  const buf = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buf);
  const names = Object.keys(zip.files);
  const isDocx = names.some((n) => n.startsWith('word/'));
  const isPptx = names.some((n) => n.startsWith('ppt/'));

  let mediaCount = 0;
  let mediaBytes = 0;
  let xmlBytes = 0;

  for (const name of names) {
    const entry = zip.files[name];
    if (entry.dir) continue;
    const data = await entry.async('uint8array');
    if (/^(word|ppt)\/media\//i.test(name)) {
      mediaCount++;
      mediaBytes += data.byteLength;
    } else if (name.endsWith('.xml') || name.endsWith('.rels')) {
      xmlBytes += data.byteLength;
    }
  }

  return {
    type: isDocx ? 'docx' : isPptx ? 'pptx' : 'other',
    totalEntries: names.length,
    mediaCount,
    mediaBytes,
    xmlBytes,
  };
}

function loadImgFromBlob(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gagal membaca gambar di dalam berkas.'));
    };
    img.src = url;
  });
}

export async function compressOfficeFile(
  file: File,
  options: {
    targetBytes: number;
    stripThumb?: boolean;
    onProgress?: (percent: number) => void;
  }
): Promise<{
  blob: Blob;
  imagesProcessed: number;
  mediaBytesBefore: number;
  mediaBytesAfter: number;
}> {
  const buf = await file.arrayBuffer();

  // Smart ladder prioritizing high sharpness first until archive fits targetBytes
  const ladders: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 2400, quality: 0.9 },
    { maxDim: 1920, quality: 0.85 },
    { maxDim: 1600, quality: 0.8 },
    { maxDim: 1280, quality: 0.74 },
    { maxDim: 1024, quality: 0.68 },
    { maxDim: 860, quality: 0.62 },
  ];

  let bestResult: {
    blob: Blob;
    imagesProcessed: number;
    mediaBytesBefore: number;
    mediaBytesAfter: number;
  } | null = null;

  for (let li = 0; li < ladders.length; li++) {
    const step = ladders[li];
    const zip = await JSZip.loadAsync(buf.slice(0));
    const mediaNames = Object.keys(zip.files).filter((n) =>
      /^(word|ppt)\/media\/.+\.(jpe?g|png|webp)$/i.test(n) && !zip.files[n].dir
    );

    let mediaBytesBefore = 0;
    let mediaBytesAfter = 0;
    let imagesProcessed = 0;

    for (let i = 0; i < mediaNames.length; i++) {
      const name = mediaNames[i];
      const origBytes = await zip.files[name].async('uint8array');
      mediaBytesBefore += origBytes.byteLength;

      const lower = name.toLowerCase();
      const isJpeg = lower.endsWith('.jpg') || lower.endsWith('.jpeg');
      const isPng = lower.endsWith('.png');
      const mime = isJpeg ? 'image/jpeg' : isPng ? 'image/png' : 'image/webp';

      try {
        const imgBlob = bytesToBlob(origBytes, mime);
        const img = await loadImgFromBlob(imgBlob);
        const scale = Math.min(1, step.maxDim / Math.max(img.naturalWidth, img.naturalHeight, 1));
        const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
        const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (isJpeg) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, targetW, targetH);
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const reencoded = await canvasToBlob(canvas, mime, step.quality);
          if (reencoded.size < origBytes.byteLength) {
            zip.file(name, await reencoded.arrayBuffer(), { compression: 'DEFLATE', compressionOptions: { level: 9 } });
            mediaBytesAfter += reencoded.size;
            imagesProcessed++;
          } else {
            mediaBytesAfter += origBytes.byteLength;
          }
        } else {
          mediaBytesAfter += origBytes.byteLength;
        }
      } catch {
        mediaBytesAfter += origBytes.byteLength;
      }
    }

    if (options.stripThumb !== false && zip.files['docProps/thumbnail.jpeg']) {
      zip.remove('docProps/thumbnail.jpeg');
    }

    const outBlob = await zip.generateAsync({
      type: 'blob',
      mimeType: file.type || (file.name.endsWith('.pptx')
        ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
      compression: 'DEFLATE',
      compressionOptions: { level: 9 },
    });

    if (!bestResult || outBlob.size < bestResult.blob.size) {
      bestResult = { blob: outBlob, imagesProcessed, mediaBytesBefore, mediaBytesAfter };
    }

    options.onProgress?.(Math.min(98, Math.round(((li + 1) / ladders.length) * 100)));

    if (outBlob.size <= options.targetBytes || mediaNames.length === 0) {
      break;
    }
  }

  options.onProgress?.(100);
  return bestResult!;
}

export interface CompressImageResult {
  blob: Blob;
  dataUrl: string;
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
  filename: string;
  usedQuality: number;
  metTarget: boolean;
}

/**
 * Smart perceptual target-size image compressor.
 * Keeps original dimensions and highest visual quality possible while bringing file size <= targetBytes.
 */
export async function compressImageFile(
  file: File,
  options: {
    format: 'keep' | 'jpeg' | 'webp' | 'png';
    targetBytes: number;
    grayscale?: boolean;
  }
): Promise<CompressImageResult> {
  const img = await loadImgFromBlob(file);
  const ow = img.naturalWidth;
  const oh = img.naturalHeight;

  const preferredMime = options.format === 'keep'
    ? (['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ? file.type : 'image/jpeg')
    : options.format === 'jpeg'
      ? 'image/jpeg'
      : options.format === 'webp'
        ? 'image/webp'
        : 'image/png';

  // PNG is lossless, so if user keeps PNG and needs target size smaller than PNG, gracefully use WebP when needed
  const drawAtScale = (scale: number): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(ow * scale));
    canvas.height = Math.max(1, Math.round(oh * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Kanvas browser tidak tersedia.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (preferredMime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    if (options.grayscale) {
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
  };

  // Helper: binary search highest quality at a given canvas & mime within [minQ, maxQ]
  const findBestQuality = async (
    canvas: HTMLCanvasElement,
    mime: string,
    minQ: number,
    maxQ: number
  ): Promise<{ blob: Blob; quality: number; met: boolean }> => {
    const topBlob = await canvasToBlob(canvas, mime, maxQ);
    if (topBlob.size <= options.targetBytes) {
      return { blob: topBlob, quality: maxQ, met: true };
    }
    let lo = minQ;
    let hi = maxQ;
    let bestFitting: { blob: Blob; quality: number } | null = null;
    for (let iter = 0; iter < 7; iter++) {
      const mid = (lo + hi) / 2;
      const b = await canvasToBlob(canvas, mime, mid);
      if (b.size <= options.targetBytes) {
        bestFitting = { blob: b, quality: mid };
        lo = mid;
      } else {
        hi = mid;
      }
    }
    if (bestFitting) {
      return { blob: bestFitting.blob, quality: bestFitting.quality, met: true };
    }
    const minBlob = await canvasToBlob(canvas, mime, minQ);
    return { blob: minBlob, quality: minQ, met: minBlob.size <= options.targetBytes };
  };

  const encoderMime = preferredMime === 'image/png' ? 'image/webp' : preferredMime;
  const fullCanvas = drawAtScale(1);

  // First: preserve 100% original resolution with high perceptual quality (0.76 - 0.96)
  let best = await findBestQuality(fullCanvas, encoderMime, 0.74, 0.96);
  let outCanvas = fullCanvas;
  let outMime = encoderMime;

  // If keeping PNG is already small enough at native resolution, keep original PNG
  if (preferredMime === 'image/png') {
    const pngBlob = await canvasToBlob(fullCanvas, 'image/png', 1);
    if (pngBlob.size <= options.targetBytes) {
      best = { blob: pngBlob, quality: 1, met: true };
      outMime = 'image/png';
    }
  }

  // Fallback only when target MB is very small relative to high-res photo:
  // Gently lower quality floor to 0.58 then mildly reduce dimension while keeping image sharp
  if (!best.met) {
    const scaleSteps = [1.0, 0.88, 0.76, 0.64, 0.52, 0.42];
    for (const sc of scaleSteps) {
      const c = sc === 1.0 ? fullCanvas : drawAtScale(sc);
      const attempt = await findBestQuality(c, encoderMime, sc === 1.0 ? 0.58 : 0.7, 0.9);
      best = attempt;
      outCanvas = c;
      outMime = encoderMime;
      if (attempt.met) break;
    }
  }

  const ext = outMime === 'image/jpeg' ? 'jpg' : outMime === 'image/webp' ? 'webp' : 'png';
  const stem = file.name.replace(/\.[^.]+$/, '');
  const dataUrl = outCanvas.toDataURL(outMime, best.quality);

  return {
    blob: best.blob,
    dataUrl,
    originalWidth: ow,
    originalHeight: oh,
    width: outCanvas.width,
    height: outCanvas.height,
    filename: `${stem}_kompres.${ext}`,
    usedQuality: best.quality,
    metTarget: best.met,
  };
}
