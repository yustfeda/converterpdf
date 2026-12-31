import React, { useState } from 'react';
import { Download, Loader2, Plus, Trash2 } from 'lucide-react';
import { compressOfficeFile, inspectOfficeArchive, type OfficeInspection } from '../../lib/compressors';
import { recordHistoryItem } from '../../lib/db';
import { downloadBlob, formatBytes, formatPercentSaved, getExtension, makeId, stripExtension } from '../../lib/format';
import { FileDropzone } from '../FileDropzone';

interface OfficeQueueItem {
  id: string;
  file: File;
  inspection: OfficeInspection | null;
  status: 'ready' | 'processing' | 'done' | 'error';
  progress: number;
  resultBlob?: Blob;
  imagesProcessed?: number;
  error?: string;
}

interface CompressOfficeToolProps {
  onHistoryChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const MB_PRESETS = [1, 2, 5, 10];

export function CompressOfficeTool({ onHistoryChanged, onNotify }: CompressOfficeToolProps) {
  const [items, setItems] = useState<OfficeQueueItem[]>([]);
  const [targetMb, setTargetMb] = useState(2);
  const [busy, setBusy] = useState(false);

  const addFiles = async (files: File[]) => {
    const valid = files.filter((f) => /\.(docx|pptx)$/i.test(f.name));
    if (valid.length === 0) {
      onNotify('error', 'Format belum didukung', 'Pilih berkas .docx (Word) atau .pptx (PowerPoint).');
      return;
    }
    const added: OfficeQueueItem[] = valid.map((file) => ({ id: makeId('off'), file, inspection: null, status: 'ready', progress: 0 }));
    setItems((prev) => [...prev, ...added]);

    for (const entry of added) {
      try {
        const info = await inspectOfficeArchive(entry.file);
        setItems((prev) => prev.map((it) => (it.id === entry.id ? { ...it, inspection: info } : it)));
      } catch {
        setItems((prev) => prev.map((it) => (it.id === entry.id ? { ...it, status: 'error', error: 'Bukan berkas DOCX/PPTX valid.' } : it)));
      }
    }
  };

  const handleCompressAll = async () => {
    const targetBytes = Math.max(100 * 1024, Math.round(targetMb * 1024 * 1024));
    setBusy(true);
    for (const item of items) {
      if (item.status === 'error') continue;
      setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, status: 'processing', progress: 5 } : it)));
      try {
        const res = await compressOfficeFile(item.file, {
          targetBytes,
          stripThumb: true,
          onProgress: (p) => setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, progress: p } : it))),
        });
        const ext = getExtension(item.file.name);
        const outName = `${stripExtension(item.file.name)}_kompres.${ext}`;
        await recordHistoryItem({
          name: outName,
          blob: res.blob,
          toolOrigin: ext === 'pptx' ? 'Kompres PPT' : 'Kompres Word',
          sourceToolId: 'compress-office',
          category: ext === 'pptx' ? 'ppt' : 'word',
          originalSize: item.file.size,
        });
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? { ...it, status: 'done', progress: 100, resultBlob: res.blob, imagesProcessed: res.imagesProcessed }
              : it
          )
        );
      } catch (err) {
        setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, status: 'error', error: err instanceof Error ? err.message : 'Gagal.' } : it)));
      }
    }
    setBusy(false);
    onHistoryChanged();
    onNotify('success', 'Kompresi Word & PPT selesai', 'Hasil tersedia untuk diunduh dan tercatat di Riwayat.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1D47]">Kompres Word &amp; PowerPoint</h1>
        <p className="mt-1 text-sm text-[#6C7FA6]">
          Tentukan target ukuran MB — teks tetap utuh dan tampilan media di dalam berkas tetap tajam.
        </p>
      </div>

      {items.length === 0 ? (
        <FileDropzone
          accept=".docx,.pptx"
          multiple
          label="Pilih berkas Word (.docx) atau PowerPoint (.pptx)"
          hint="Mendukung banyak berkas sekaligus dalam satu kali proses."
          onFilesSelected={addFiles}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 bg-white border border-[#DCE6FA] rounded-xl p-5 space-y-5">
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
                  min={0.2}
                  max={100}
                  step={0.5}
                  value={targetMb}
                  onChange={(e) => setTargetMb(Math.max(0.2, Number(e.target.value) || 2))}
                  className="flex-1 px-3 py-2 text-sm font-mono bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg focus:outline-none focus:border-[#1463FF]"
                />
                <span className="text-xs font-semibold text-[#4B5F8A] shrink-0">MB maks</span>
              </div>
              <p className="mt-1.5 text-[11px] text-[#6C7FA6] leading-relaxed">
                Otomatis menjaga resolusi gambar tertinggi agar berkas tetap enak dilihat saat mencapai target ukuran.
              </p>
            </div>

            <button onClick={handleCompressAll} disabled={busy} className="w-full py-2.5 text-sm font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] disabled:opacity-60 rounded-lg flex items-center justify-center gap-2">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {busy ? 'Menyesuaikan ukuran...' : `Kompres ke ≤ ${targetMb} MB`}
            </button>
            <label className="w-full py-2 text-xs font-semibold text-[#1463FF] bg-[#EBF2FF] hover:bg-[#DCE8FF] rounded-lg flex items-center justify-center gap-1.5 cursor-pointer">
              <Plus className="w-3.5 h-3.5" />
              Tambah Berkas
              <input type="file" accept=".docx,.pptx" multiple className="hidden" onChange={(e) => { if (e.target.files) addFiles(Array.from(e.target.files)); e.target.value = ''; }} />
            </label>
          </div>

          <div className="lg:col-span-8 space-y-3">
            {items.map((item) => {
              const ext = getExtension(item.file.name);
              const outName = `${stripExtension(item.file.name)}_kompres.${ext}`;
              return (
                <div key={item.id} className="bg-white border border-[#DCE6FA] rounded-xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0B1D47] truncate">{item.file.name}</p>
                      <p className="mt-0.5 text-xs font-mono tabular-nums text-[#6C7FA6]">
                        {ext.toUpperCase()} · {formatBytes(item.file.size)}
                        {item.inspection && <> · {item.inspection.mediaCount} gambar ({formatBytes(item.inspection.mediaBytes)})</>}
                      </p>
                    </div>
                    <button onClick={() => setItems((p) => p.filter((x) => x.id !== item.id))} className="p-1.5 rounded-lg hover:bg-[#FEE2E2] text-[#DC2626]"><Trash2 className="w-4 h-4" /></button>
                  </div>
                  {item.status === 'processing' && (
                    <div className="h-2 bg-[#E8EFFC] rounded-full overflow-hidden">
                      <div className="h-full bg-[#1463FF] transition-all" style={{ width: `${item.progress}%` }} />
                    </div>
                  )}
                  {item.status === 'error' && <p className="text-xs font-medium text-[#DC2626]">{item.error}</p>}
                  {item.status === 'done' && item.resultBlob && (
                    <div className="pt-3 border-t border-[#E8EFFC] flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs font-mono tabular-nums text-[#4B5F8A]">
                        <strong className="text-[#1463FF]">{formatBytes(item.resultBlob.size)}</strong> · <span className="text-[#059669]">{formatPercentSaved(item.file.size, item.resultBlob.size)}</span> · {item.imagesProcessed ?? 0} gambar dioptimalkan
                      </p>
                      <button onClick={() => downloadBlob(item.resultBlob!, outName)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] rounded-lg">
                        <Download className="w-3.5 h-3.5" />
                        Unduh
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
