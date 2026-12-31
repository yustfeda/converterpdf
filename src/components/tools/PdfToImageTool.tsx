import React, { useEffect, useState } from 'react';
import { Archive, Download, Loader2, RefreshCw } from 'lucide-react';
import { convertPdfToImages, createZipFromBlobs, type RenderedImageResult } from '../../lib/converters';
import { recordHistoryItem } from '../../lib/db';
import { downloadBlob, formatBytes, parsePageRange, stripExtension } from '../../lib/format';
import { disposePdfDocument, loadPdfDocument } from '../../lib/pdfEngine';
import { FileDropzone } from '../FileDropzone';

interface PdfToImageToolProps {
  initialFile?: File | null;
  onConsumeInitial?: () => void;
  onHistoryChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

export function PdfToImageTool({ initialFile, onConsumeInitial, onHistoryChanged, onNotify }: PdfToImageToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null);
  const [pageCount, setPageCount] = useState(0);

  const [format, setFormat] = useState<'png' | 'jpeg' | 'webp'>('png');
  const [scale, setScale] = useState<number>(2);
  const [quality, setQuality] = useState<number>(0.9);
  const [pageRange, setPageRange] = useState('');
  const [grayscale, setGrayscale] = useState(false);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [results, setResults] = useState<RenderedImageResult[]>([]);

  const loadFile = async (f: File) => {
    try {
      const buf = await f.arrayBuffer();
      const doc = await loadPdfDocument(buf);
      setFile(f);
      setBuffer(buf);
      setPageCount(doc.numPages);
      setPageRange(doc.numPages > 1 ? `1-${doc.numPages}` : '1');
      setResults([]);
      await disposePdfDocument(doc);
    } catch (err) {
      onNotify('error', 'Gagal membaca PDF', err instanceof Error ? err.message : 'Pastikan berkas PDF valid.');
    }
  };

  useEffect(() => {
    if (initialFile) {
      loadFile(initialFile);
      onConsumeInitial?.();
    }
  }, [initialFile]);

  const handleConvert = async () => {
    if (!file || !buffer) return;
    const pages = parsePageRange(pageRange, pageCount);
    if (pages.length === 0) {
      onNotify('error', 'Rentang halaman tidak valid', `Pilih halaman antara 1 sampai ${pageCount}.`);
      return;
    }
    setProcessing(true);
    setProgress({ current: 0, total: pages.length });
    setResults([]);
    try {
      const out = await convertPdfToImages(buffer, file.name, {
        format,
        scale,
        quality,
        pages,
        grayscale,
        onProgress: (current, total) => setProgress({ current, total }),
      });
      setResults(out);

      // Silently add to History
      if (out.length === 1) {
        await recordHistoryItem({
          name: out[0].filename,
          blob: out[0].blob,
          toolOrigin: 'PDF ke Gambar',
          sourceToolId: 'pdf-to-image',
          category: 'image',
        });
      } else if (out.length > 1) {
        const zipBlob = await createZipFromBlobs(out.map((r) => ({ filename: r.filename, blob: r.blob })));
        await recordHistoryItem({
          name: `${stripExtension(file.name)}_gambar.zip`,
          blob: zipBlob,
          toolOrigin: 'PDF ke Gambar',
          sourceToolId: 'pdf-to-image',
          category: 'archive',
          pageCount: out.length,
        });
      }
      onHistoryChanged();
      onNotify('success', `${out.length} gambar selesai dibuat`, 'Tersedia untuk diunduh dan tercatat di Riwayat.');
    } catch (err) {
      onNotify('error', 'Konversi gagal', err instanceof Error ? err.message : 'Terjadi kesalahan saat merender halaman.');
    } finally {
      setProcessing(false);
    }
  };

  const handleDownloadZip = async () => {
    if (!file || results.length === 0) return;
    const zipBlob = await createZipFromBlobs(results.map((r) => ({ filename: r.filename, blob: r.blob })));
    downloadBlob(zipBlob, `${stripExtension(file.name)}_gambar.zip`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1D47]">PDF ke Gambar</h1>
        <p className="mt-1 text-sm text-[#6C7FA6]">
          Konversi halaman PDF ke PNG, JPG, atau WebP resolusi tinggi beserta unduhan ZIP.
        </p>
      </div>

      {!file ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Pilih berkas PDF untuk diubah ke gambar"
          hint="Mendukung PDF multi-halaman. Bekerja penuh secara offline."
          onFilesSelected={(files) => loadFile(files[0])}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 bg-white border border-[#DCE6FA] rounded-xl p-5 space-y-5">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E8EFFC]">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#0B1D47] truncate">{file.name}</p>
                <p className="mt-0.5 text-xs font-mono tabular-nums text-[#6C7FA6]">
                  {formatBytes(file.size)} · {pageCount} halaman
                </p>
              </div>
              <button
                onClick={() => {
                  setFile(null);
                  setBuffer(null);
                  setResults([]);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1463FF] hover:underline shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Ganti
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1D47] mb-2">Format Keluaran</label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#F0F5FF] rounded-lg">
                {(['png', 'jpeg', 'webp'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormat(fmt)}
                    className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                      format === fmt ? 'bg-[#1463FF] text-white' : 'text-[#4B5F8A] hover:bg-[#DCE6FA]'
                    }`}
                  >
                    {fmt === 'jpeg' ? 'JPG' : fmt.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label className="font-semibold text-[#0B1D47]">Resolusi Render</label>
                <span className="font-mono tabular-nums text-[#1463FF] font-semibold">
                  {Math.round(scale * 72)} DPI
                </span>
              </div>
              <input type="range" min={1} max={3.5} step={0.5} value={scale} onChange={(e) => setScale(Number(e.target.value))} className="dc-range w-full" />
            </div>

            {format !== 'png' && (
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label className="font-semibold text-[#0B1D47]">Kualitas</label>
                  <span className="font-mono tabular-nums text-[#1463FF] font-semibold">
                    {Math.round(quality * 100)}%
                  </span>
                </div>
                <input type="range" min={0.4} max={1} step={0.05} value={quality} onChange={(e) => setQuality(Number(e.target.value))} className="dc-range w-full" />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#0B1D47] mb-1.5">Rentang Halaman</label>
              <input
                type="text"
                value={pageRange}
                onChange={(e) => setPageRange(e.target.value)}
                placeholder={`1-${pageCount}`}
                className="w-full px-3 py-2 text-sm font-mono bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg focus:outline-none focus:border-[#1463FF]"
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm text-[#0B1D47] cursor-pointer">
              <input type="checkbox" checked={grayscale} onChange={(e) => setGrayscale(e.target.checked)} className="w-4 h-4 accent-[#1463FF]" />
              <span>Hitam-Putih (Grayscale)</span>
            </label>

            <button
              onClick={handleConvert}
              disabled={processing}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] disabled:opacity-60 rounded-lg transition-colors flex items-center justify-center gap-2"
            >
              {processing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Merender {progress.current}/{progress.total}...
                </>
              ) : (
                'Konversi ke Gambar'
              )}
            </button>
          </div>

          <div className="lg:col-span-8 space-y-4">
            {results.length > 0 && (
              <div className="bg-white border border-[#DCE6FA] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold text-[#0B1D47]">
                  {results.length} gambar · <span className="font-mono tabular-nums text-[#1463FF]">{formatBytes(results.reduce((s, r) => s + r.blob.size, 0))}</span>
                </p>
                <button
                  onClick={handleDownloadZip}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] rounded-lg"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Unduh Semua (.ZIP)
                </button>
              </div>
            )}

            {results.length === 0 ? (
              <div className="bg-white border border-[#DCE6FA] rounded-xl p-12 text-center">
                <p className="text-sm font-medium text-[#0B1D47]">Siap mengonversi {pageCount} halaman dari {file.name}</p>
                <p className="mt-1 text-xs text-[#6C7FA6]">Atur opsi di kiri lalu tekan &ldquo;Konversi ke Gambar&rdquo;.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {results.map((item) => (
                  <div key={item.pageNumber} className="bg-white border border-[#DCE6FA] rounded-xl overflow-hidden flex flex-col">
                    <div className="bg-[#F0F5FF] p-3 flex items-center justify-center h-48">
                      <img src={item.dataUrl} alt={`Halaman ${item.pageNumber}`} className="max-h-full max-w-full object-contain border border-[#DCE6FA] bg-white" />
                    </div>
                    <div className="p-3 flex items-center justify-between gap-2 border-t border-[#E8EFFC]">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0B1D47] truncate">Halaman {item.pageNumber}</p>
                        <p className="text-[11px] font-mono tabular-nums text-[#6C7FA6]">{formatBytes(item.blob.size)}</p>
                      </div>
                      <button
                        onClick={() => downloadBlob(item.blob, item.filename)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1463FF] hover:bg-[#0D4ED1] text-white text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Unduh
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
