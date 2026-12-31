import type { DocCategory } from '../types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  return `${val < 10 && exp > 0 ? val.toFixed(2) : val.toFixed(1)} ${units[exp]}`;
}

export function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function formatPercentSaved(original: number, compressed: number): string {
  if (original <= 0) return '0%';
  const diff = ((original - compressed) / original) * 100;
  if (diff >= 0) return `-${diff.toFixed(1)}%`;
  return `+${Math.abs(diff).toFixed(1)}%`;
}

export function makeId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function stripExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, '');
}

export function getExtension(filename: string): string {
  const m = /\.([^.]+)$/.exec(filename);
  return m ? m[1].toLowerCase() : '';
}

export function detectCategory(filename: string, mimeType = ''): DocCategory {
  const ext = getExtension(filename);
  if (ext === 'pdf' || mimeType === 'application/pdf') return 'pdf';
  if (ext === 'docx' || ext === 'doc' || mimeType.includes('wordprocessingml')) return 'word';
  if (ext === 'xlsx' || ext === 'xls' || ext === 'csv' || mimeType.includes('spreadsheetml')) return 'excel';
  if (ext === 'pptx' || ext === 'ppt' || mimeType.includes('presentationml')) return 'ppt';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext) || mimeType.startsWith('image/')) return 'image';
  if (ext === 'zip' || mimeType === 'application/zip') return 'archive';
  return 'text';
}

export function categoryLabel(cat: DocCategory): string {
  switch (cat) {
    case 'pdf': return 'PDF';
    case 'word': return 'Word';
    case 'excel': return 'Excel';
    case 'ppt': return 'PowerPoint';
    case 'image': return 'Gambar';
    case 'archive': return 'Arsip ZIP';
    default: return 'Teks';
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Gagal membaca berkas'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function parsePageRange(input: string, totalPages: number): number[] {
  const clean = input.trim();
  if (!clean) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const set = new Set<number>();
  const parts = clean.split(',');
  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-');
      const a = Math.max(1, parseInt(aStr, 10) || 1);
      const b = Math.min(totalPages, parseInt(bStr, 10) || totalPages);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
        set.add(i);
      }
    } else {
      const n = parseInt(part, 10);
      if (n >= 1 && n <= totalPages) set.add(n);
    }
  }
  return Array.from(set).sort((x, y) => x - y);
}

export function hexToRgbNormalized(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

export function bytesToBlob(bytes: Uint8Array, mimeType: string): Blob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: mimeType });
}
