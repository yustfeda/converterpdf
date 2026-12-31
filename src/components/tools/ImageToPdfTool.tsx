import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, Loader2, Plus, RotateCw, Trash2 } from 'lucide-react';
import { convertImagesToPdf } from '../../lib/converters';
import { recordHistoryItem } from '../../lib/db';
import { downloadBlob, formatBytes, makeId } from '../../lib/format';
import { FileDropzone } from '../FileDropzone';

interface ImageItem {
  id: string;
  file: File;
  previewUrl: string;
  rotation: number;
}

interface ImageToPdfToolProps {
  onHistoryChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

export function ImageToPdfTool({ onHistoryChanged, onNotify }: ImageToPdfToolProps) {
  const [items, setItems] = useState<ImageItem[]>([]);
  const [outputName, setOutputName] = useState('dokumen-gambar.pdf');
  const [pageSize, setPageSize] = useState<'A4' | 'Letter' | 'Legal' | 'F4' | 'FIT'>('A4');
  const [orientation, setOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [marginPt, setMarginPt] = useState(24);
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain');
  const [quality, setQuality] = useState(0.9);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [lastBlob, setLastBlob] = useState<Blob | null>(null);

  useEffect(() => {
    return () => {
      items.forEach((i) => URL.revokeObjectURL(i.previewUrl));
    };
  }, []);

  const addFiles = (files: File[]) => {
    const valid = files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(f.name));
    if (valid.length === 0) {
      onNotify('error', 'Format tidak didukung', 'Pilih berkas gambar PNG, JPG, atau WebP.');
      return;
    }
    setItems((prev) => [...prev, ...valid.map((file) => ({ id: makeId('img'), file, previewUrl: URL.createObjectURL(file), rotation: 0 }))]);
    setLastBlob(null);
  };

  const move = (idx: number, delta: number) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
    setLastBlob(null);
  };

  const safeOutName = outputName.trim().endsWith('.pdf') ? outputName.trim() : `${outputName.trim() || 'dokumen-gambar'}.pdf`;

  const handleBuildAndDownload = async () => {
    if (items.length === 0) return;
    setProcessing(true);
    setProgress({ current: 0, total: items.length });
    try {
      const blob = await convertImagesToPdf(
        items.map((it) => ({ file: it.file, rotation: it.rotation })),
        { pageSize, orientation, marginPt, fitMode, quality, onProgress: (current, total) => setProgress({ current, total }) }
      );
      setLastBlob(blob);
      await recordHistoryItem({
        name: safeOutName,
        blob,
        toolOrigin: 'Gambar ke PDF',
        sourceToolId: 'image-to-pdf',
        category: 'pdf',
        pageCount: items.length,
      });
      onHistoryChanged();
      downloadBlob(blob, safeOutName);
      onNotify('success', 'PDF berhasil diunduh', `${items.length} halaman (${formatBytes(blob.size)}) tercatat di Riwayat.`);
    } catch (err) {
      onNotify('error', 'Gagal membuat PDF', err instanceof Error ? err.message : 'Periksa kembali berkas gambar Anda.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1D47]">Gambar ke PDF</h1>
        <p className="mt-1 text-sm text-[#6C7FA6]">
          Gabungkan banyak foto, atur urutan &amp; rotasi halaman, lalu unduh sebagai satu berkas PDF.
        </p>
      </div>

      {items.length === 0 ? (
        <FileDropzone
          accept="image/*,.png,.jpg,.jpeg,.webp"
          multiple
          label="Pilih satu atau banyak gambar"
          hint="Mendukung PNG, JPG, dan WebP dari handphone atau komputer."
          onFilesSelected={addFiles}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 bg-white border border-[#DCE6FA] rounded-xl p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#0B1D47] mb-1.5">Nama Berkas PDF</label>
              <input
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg focus:outline-none focus:border-[#1463FF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1D47] mb-1.5">Ukuran Halaman</label>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value as typeof pageSize)}
                className="w-full px-3 py-2 text-sm bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg"
              >
                <option value="A4">A4 (210 × 297 mm)</option>
                <option value="F4">F4 / Folio (215 × 330 mm)</option>
                <option value="Letter">Letter (216 × 279 mm)</option>
                <option value="Legal">Legal (216 × 356 mm)</option>
                <option value="FIT">Sesuai Dimensi Gambar</option>
              </select>
            </div>

            {pageSize !== 'FIT' && (
              <>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#F0F5FF] rounded-lg">
                  {([['auto', 'Otomatis'], ['portrait', 'Tegak'], ['landscape', 'Mendatar']] as const).map(([v, l]) => (
                    <button key={v} onClick={() => setOrientation(v)} className={`py-2 text-xs font-semibold rounded-md ${orientation === v ? 'bg-[#1463FF] text-white' : 'text-[#4B5F8A]'}`}>
                      {l}
                    </button>
                  ))}
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-semibold text-[#0B1D47]">Margin</span>
                    <span className="font-mono text-[#1463FF]">{marginPt} pt</span>
                  </div>
                  <input type="range" min={0} max={72} step={4} value={marginPt} onChange={(e) => setMarginPt(Number(e.target.value))} className="dc-range w-full" />
                </div>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#F0F5FF] rounded-lg">
                  <button onClick={() => setFitMode('contain')} className={`py-2 text-xs font-semibold rounded-md ${fitMode === 'contain' ? 'bg-[#1463FF] text-white' : 'text-[#4B5F8A]'}`}>Pas Utuh</button>
                  <button onClick={() => setFitMode('cover')} className={`py-2 text-xs font-semibold rounded-md ${fitMode === 'cover' ? 'bg-[#1463FF] text-white' : 'text-[#4B5F8A]'}`}>Penuhi Area</button>
                </div>
              </>
            )}

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold text-[#0B1D47]">Kualitas</span>
                <span className="font-mono text-[#1463FF]">{Math.round(quality * 100)}%</span>
              </div>
              <input type="range" min={0.45} max={1} step={0.05} value={quality} onChange={(e) => setQuality(Number(e.target.value))} className="dc-range w-full" />
            </div>

            <button
              onClick={handleBuildAndDownload}
              disabled={processing}
              className="w-full py-2.5 text-sm font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] disabled:opacity-60 rounded-lg flex items-center justify-center gap-2"
            >
              {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              {processing ? `Menyusun ${progress.current}/${progress.total}...` : `Unduh PDF (${items.length} hal)`}
            </button>

            {lastBlob && (
              <p className="text-xs text-center text-[#059669] font-medium">
                Selesai ({formatBytes(lastBlob.size)}) — tercatat di Riwayat
              </p>
            )}
          </div>

          <div className="lg:col-span-8 space-y-4">
            <div className="bg-white border border-[#DCE6FA] rounded-xl px-5 py-3 flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-[#0B1D47]">Urutan Halaman ({items.length} gambar)</p>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1463FF] bg-[#EBF2FF] hover:bg-[#DCE8FF] rounded-lg cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                Tambah Gambar
                <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files) addFiles(Array.from(e.target.files)); e.target.value = ''; }} />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {items.map((item, idx) => (
                <div key={item.id} className="bg-white border border-[#DCE6FA] rounded-xl overflow-hidden flex flex-col">
                  <div className="bg-[#F0F5FF] h-44 p-3 flex items-center justify-center overflow-hidden">
                    <img src={item.previewUrl} alt={item.file.name} style={{ transform: `rotate(${item.rotation}deg)` }} className="max-h-full max-w-full object-contain transition-transform" />
                  </div>
                  <div className="p-3 border-t border-[#E8EFFC] space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#1463FF]">Hal {idx + 1}</span>
                      <span className="font-mono text-[#6C7FA6]">{formatBytes(item.file.size)}</span>
                    </div>
                    <p className="text-xs text-[#0B1D47] truncate">{item.file.name}</p>
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex gap-1">
                        <button onClick={() => move(idx, -1)} disabled={idx === 0} className="p-1.5 rounded-lg bg-[#F0F5FF] hover:bg-[#DCE6FA] disabled:opacity-35"><ArrowLeft className="w-3.5 h-3.5" /></button>
                        <button onClick={() => move(idx, 1)} disabled={idx === items.length - 1} className="p-1.5 rounded-lg bg-[#F0F5FF] hover:bg-[#DCE6FA] disabled:opacity-35"><ArrowRight className="w-3.5 h-3.5" /></button>
                        <button onClick={() => { setItems((p) => p.map((it) => (it.id === item.id ? { ...it, rotation: (it.rotation + 90) % 360 } : it))); setLastBlob(null); }} className="p-1.5 rounded-lg bg-[#F0F5FF] hover:bg-[#DCE6FA] text-[#1463FF]"><RotateCw className="w-3.5 h-3.5" /></button>
                      </div>
                      <button onClick={() => { URL.revokeObjectURL(item.previewUrl); setItems((p) => p.filter((it) => it.id !== item.id)); setLastBlob(null); }} className="p-1.5 rounded-lg hover:bg-[#FEE2E2] text-[#DC2626]"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
