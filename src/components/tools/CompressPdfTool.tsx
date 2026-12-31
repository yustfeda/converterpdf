import React, { useEffect, useState } from 'react';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import { compressPdf } from '../../lib/compressors';
import { recordHistoryItem } from '../../lib/db';
import { downloadBlob, formatBytes, formatPercentSaved, stripExtension } from '../../lib/format';
import { disposePdfDocument, loadPdfDocument } from '../../lib/pdfEngine';
import { FileDropzone } from '../FileDropzone';

interface CompressPdfToolProps {
  initialFile?: File | null;
  onConsumeInitial?: () => void;
  onHistoryChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const MB_PRESETS = [0.5, 1, 2, 5];

export function CompressPdfTool({ initialFile, onConsumeInitial, onHistoryChanged, onNotify }: CompressPdfToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null);
  const [pageCount, setPageCount] = useState(0);

  const [targetMb, setTargetMb] = useState(1);
  const [grayscale, setGrayscale] = useState(false);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState({ label: '', percent: 0 });
  const [result, setResult] = useState<{ blob: Blob; previewUrl: string | null; strategy: string } | null>(null);

  const loadFile = async (f: File) => {
    try {
      const buf = await f.arrayBuffer();
      const doc = await loadPdfDocument(buf);
      setFile(f);
      setBuffer(buf);
      setPageCount(doc.numPages);
      setResult(null);
      // Suggest a sensible default target MB smaller than input
      const mb = f.size / (1024 * 1024);
      setTargetMb(mb > 4 ? 2 : mb > 1.5 ? 1 : 0.5);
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

  const outFilename = file ? `${stripExtension(file.name)}_kompres.pdf` : 'kompres.pdf';

  const handleCompress = async () => {
    if (!file || !buffer) return;
    const targetBytes = Math.max(50 * 1024, Math.round(targetMb * 1024 * 1024));
    setProcessing(true);
    setProgress({ label: 'Menyiapkan kompresi...', percent: 5 });
    setResult(null);
    try {
      const out = await compressPdf(buffer, {
        targetBytes,
        grayscale,
        onProgress: (label, percent) => setProgress({ label, percent }),
      });
      setResult({ blob: out.blob, previewUrl: out.previewUrl, strategy: out.strategy });
      await recordHistoryItem({
        name: outFilename,
        blob: out.blob,
        toolOrigin: 'Kompres PDF',
        sourceToolId: 'compress-pdf',
        category: 'pdf',
        originalSize: file.size,
        pageCount,
      });
      onHistoryChanged();
      onNotify('success', 'Kompresi PDF selesai', `${formatBytes(file.size)} → ${formatBytes(out.blob.size)} (${formatPercentSaved(file.size, out.blob.size)})`);
    } catch (err) {
      onNotify('error', 'Kompresi gagal', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setProcessing(false);
    }
  };

  const ratioSaved = result && file ? Math.max(0, Math.min(100, ((file.size - result.blob.size) / file.size) * 100)) : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1D47]">Kompres PDF</h1>
        <p className="mt-1 text-sm text-[#6C7FA6]">
          Pilih target ukuran MB — struktur dan ketajaman halaman dijaga setinggi mungkin.
        </p>
      </div>

      {!file ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Pilih berkas PDF untuk dikompres"
          hint="Pilih langsung dari handphone atau komputer."
          onFilesSelected={(files) => loadFile(files[0])}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-white border border-[#DCE6FA] rounded-xl p-5 space-y-5">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E8EFFC]">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#0B1D47] truncate">{file.name}</p>
                <p className="mt-0.5 text-xs font-mono tabular-nums text-[#6C7FA6]">{formatBytes(file.size)} · {pageCount} hal</p>
              </div>
              <button onClick={() => { setFile(null); setBuffer(null); setResult(null); }} className="inline-flex items-center gap-1 text-xs font-semibold text-[#1463FF] hover:underline shrink-0">
                <RefreshCw className="w-3.5 h-3.5" />
                Ganti
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1D47] mb-2">Target Ukuran Akhir (MB)</label>
              <div className="grid grid-cols-4 gap-1.5 mb-2.5">
                {MB_PRESETS.map((mb) => (
                  <button
                    key={mb}
                    type="button"
                    onClick={() => setTargetMb(mb)}
                    className={`py-2 text-xs font-mono font-semibold rounded-lg border transition-colors ${
                      targetMb === mb
                        ? 'bg-[#1463FF] text-white border-[#1463FF]'
                        : 'bg-[#F0F5FF] text-[#0B1D47] border-[#DCE6FA] hover:bg-[#EBF2FF]'
                    }`}
                  >
                    {mb} MB
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0.1}
                  max={50}
                  step={0.1}
                  value={targetMb}
                  onChange={(e) => setTargetMb(Math.max(0.1, Number(e.target.value) || 1))}
                  className="flex-1 px-3 py-2 text-sm font-mono bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg focus:outline-none focus:border-[#1463FF]"
                />
                <span className="text-xs font-semibold text-[#4B5F8A] shrink-0">MB maks</span>
              </div>
              <p className="mt-1.5 text-[11px] text-[#6C7FA6] leading-relaxed">
                Otomatis mengoptimalkan struktur terlebih dahulu tanpa menurunkan ketajaman, lalu menyesuaikan hanya seperlunya agar mencapai target MB.
              </p>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-[#0B1D47] cursor-pointer">
              <input type="checkbox" checked={grayscale} onChange={(e) => setGrayscale(e.target.checked)} className="w-4 h-4 accent-[#1463FF]" />
              Ubah ke hitam-putih (opsional)
            </label>

            <button
              onClick={handleCompress}
              disabled={processing}
              className="w-full py-2.5 text-sm font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] disabled:opacity-60 rounded-lg flex items-center justify-center gap-2"
            >
              {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {processing ? `${progress.label} (${progress.percent}%)` : `Kompres ke ≤ ${targetMb} MB`}
            </button>

            {processing && (
              <div className="h-2 bg-[#E8EFFC] rounded-full overflow-hidden">
                <div className="h-full bg-[#1463FF] transition-all" style={{ width: `${progress.percent}%` }} />
              </div>
            )}
          </div>

          <div className="lg:col-span-7">
            {result ? (
              <div className="bg-white border border-[#DCE6FA] rounded-xl p-6 space-y-5">
                <div className="grid grid-cols-3 gap-4 pb-5 border-b border-[#E8EFFC]">
                  <div>
                    <p className="text-xs text-[#6C7FA6]">Ukuran Awal</p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#0B1D47]">{formatBytes(file.size)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6C7FA6]">Ukuran Akhir</p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#1463FF]">{formatBytes(result.blob.size)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6C7FA6]">Hemat</p>
                    <p className={`mt-1 font-mono text-lg font-semibold tabular-nums ${result.blob.size <= file.size ? 'text-[#059669]' : 'text-[#D97706]'}`}>
                      {formatPercentSaved(file.size, result.blob.size)}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-[#4B5F8A]">
                  Mode otomatis: <strong className="text-[#0B1D47]">{result.strategy}</strong>
                </p>

                {result.blob.size <= file.size && (
                  <div className="h-2.5 bg-[#E8EFFC] rounded-full overflow-hidden">
                    <div className="h-full bg-[#1463FF]" style={{ width: `${ratioSaved}%` }} />
                  </div>
                )}

                <button
                  onClick={() => downloadBlob(result.blob, outFilename)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] rounded-lg"
                >
                  <Download className="w-4 h-4" />
                  Unduh PDF Hasil
                </button>

                {result.previewUrl && (
                  <div className="pt-4 border-t border-[#E8EFFC]">
                    <p className="text-xs font-semibold text-[#6C7FA6] mb-2">Pratinjau Halaman 1</p>
                    <div className="bg-[#F0F5FF] p-4 rounded-lg flex justify-center">
                      <img src={result.previewUrl} alt="Pratinjau hasil" className="max-h-64 object-contain border border-[#DCE6FA] bg-white" />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white border border-[#DCE6FA] rounded-xl p-12 text-center">
                <p className="text-sm font-medium text-[#0B1D47]">Siap mengompres {file.name} ({formatBytes(file.size)})</p>
                <p className="mt-1 text-xs text-[#6C7FA6]">Tentukan target ukuran MB lalu tekan tombol Kompres.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
