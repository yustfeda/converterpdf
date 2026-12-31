import React, { useState } from 'react';
import { Archive, Download, Loader2, Plus, Trash2 } from 'lucide-react';
import { compressImageFile, type CompressImageResult } from '../../lib/compressors';
import { createZipFromBlobs } from '../../lib/converters';
import { recordHistoryItem } from '../../lib/db';
import { downloadBlob, formatBytes, formatPercentSaved, makeId } from '../../lib/format';
import { FileDropzone } from '../FileDropzone';

interface ImgEntry {
  id: string;
  file: File;
  origUrl: string;
  result?: CompressImageResult;
}

interface CompressImageToolProps {
  onHistoryChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const MB_PRESETS = [0.2, 0.5, 1, 2];

export function CompressImageTool({ onHistoryChanged, onNotify }: CompressImageToolProps) {
  const [entries, setEntries] = useState<ImgEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [splitPos, setSplitPos] = useState(50);

  const [format, setFormat] = useState<'keep' | 'webp' | 'jpeg' | 'png'>('keep');
  const [targetMb, setTargetMb] = useState(0.5);
  const [grayscale, setGrayscale] = useState(false);
  const [processing, setProcessing] = useState(false);

  const addFiles = (files: File[]) => {
    const valid = files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(f.name));
    if (valid.length === 0) {
      onNotify('error', 'Format tidak didukung', 'Pilih gambar JPG, PNG, atau WebP.');
      return;
    }
    const next: ImgEntry[] = valid.map((file) => ({ id: makeId('ci'), file, origUrl: URL.createObjectURL(file) }));
    setEntries((prev) => {
      const merged = [...prev, ...next];
      if (!selectedId && merged[0]) setSelectedId(merged[0].id);
      return merged;
    });
  };

  const handleCompressAll = async () => {
    if (entries.length === 0) return;
    const targetBytes = Math.max(20 * 1024, Math.round(targetMb * 1024 * 1024));
    setProcessing(true);
    try {
      const updated: ImgEntry[] = [];
      for (const entry of entries) {
        const res = await compressImageFile(entry.file, { format, targetBytes, grayscale });
        updated.push({ ...entry, result: res });
      }
      setEntries(updated);
      const before = updated.reduce((s, e) => s + e.file.size, 0);
      const after = updated.reduce((s, e) => s + (e.result?.blob.size ?? e.file.size), 0);

      if (updated.length === 1 && updated[0].result) {
        await recordHistoryItem({
          name: updated[0].result.filename,
          blob: updated[0].result.blob,
          toolOrigin: 'Kompres Gambar',
          sourceToolId: 'compress-image',
          category: 'image',
          originalSize: before,
        });
      } else if (updated.length > 1) {
        const zipBlob = await createZipFromBlobs(
          updated.filter((u) => u.result).map((u) => ({ filename: u.result!.filename, blob: u.result!.blob }))
        );
        await recordHistoryItem({
          name: 'gambar_kompres.zip',
          blob: zipBlob,
          toolOrigin: 'Kompres Gambar',
          sourceToolId: 'compress-image',
          category: 'archive',
          originalSize: before,
        });
      }
      onHistoryChanged();
      onNotify('success', `${updated.length} gambar selesai`, `${formatBytes(before)} → ${formatBytes(after)} (${formatPercentSaved(before, after)})`);
    } catch (err) {
      onNotify('error', 'Kompresi gagal', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setProcessing(false);
    }
  };

  const handleDownloadZip = async () => {
    const done = entries.filter((e) => e.result);
    if (done.length === 0) return;
    const blob = await createZipFromBlobs(done.map((e) => ({ filename: e.result!.filename, blob: e.result!.blob })));
    downloadBlob(blob, 'gambar_kompres.zip');
  };

  const selected = entries.find((e) => e.id === selectedId) ?? entries[0] ?? null;
  const doneCount = entries.filter((e) => e.result).length;
  const totalBefore = entries.reduce((s, e) => s + e.file.size, 0);
  const totalAfter = entries.reduce((s, e) => s + (e.result?.blob.size ?? e.file.size), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1D47]">Kompres Gambar</h1>
        <p className="mt-1 text-sm text-[#6C7FA6]">
          Tentukan target ukuran MB — ketajaman dan detail foto tetap dijaga semaksimal mungkin.
        </p>
      </div>

      {entries.length === 0 ? (
        <FileDropzone accept="image/*,.png,.jpg,.jpeg,.webp" multiple label="Pilih gambar dari perangkat" hint="Mendukung JPG, PNG, dan WebP sekaligus." onFilesSelected={addFiles} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 bg-white border border-[#DCE6FA] rounded-xl p-5 space-y-5">
            <div>
              <label className="block text-xs font-semibold text-[#0B1D47] mb-2">Target Ukuran per Gambar (MB)</label>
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
                  min={0.05}
                  max={25}
                  step={0.1}
                  value={targetMb}
                  onChange={(e) => setTargetMb(Math.max(0.05, Number(e.target.value) || 0.5))}
                  className="flex-1 px-3 py-2 text-sm font-mono bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg focus:outline-none focus:border-[#1463FF]"
                />
                <span className="text-xs font-semibold text-[#4B5F8A] shrink-0">MB maks</span>
              </div>
              <p className="mt-1.5 text-[11px] text-[#6C7FA6] leading-relaxed">
                Sistem otomatis memilih ketajaman tertinggi agar ukuran berkas turun di bawah target tanpa membuat gambar buram.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1D47] mb-1.5">Format Keluaran</label>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[#F0F5FF] rounded-lg">
                {([['keep', 'Asli'], ['webp', 'WebP'], ['jpeg', 'JPG'], ['png', 'PNG']] as const).map(([v, l]) => (
                  <button key={v} onClick={() => setFormat(v)} className={`py-2 text-xs font-semibold rounded-md ${format === v ? 'bg-[#1463FF] text-white' : 'text-[#4B5F8A]'}`}>
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-[#0B1D47] cursor-pointer">
              <input type="checkbox" checked={grayscale} onChange={(e) => setGrayscale(e.target.checked)} className="w-4 h-4 accent-[#1463FF]" />
              Hitam-putih (opsional)
            </label>

            <button onClick={handleCompressAll} disabled={processing} className="w-full py-2.5 text-sm font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] disabled:opacity-60 rounded-lg flex items-center justify-center gap-2">
              {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {processing ? 'Menyesuaikan ukuran...' : `Kompres ke ≤ ${targetMb} MB`}
            </button>

            <label className="w-full py-2 text-xs font-semibold text-[#1463FF] bg-[#EBF2FF] hover:bg-[#DCE8FF] rounded-lg flex items-center justify-center gap-1.5 cursor-pointer">
              <Plus className="w-3.5 h-3.5" />
              Tambah Gambar
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files) addFiles(Array.from(e.target.files)); e.target.value = ''; }} />
            </label>

            {doneCount > 0 && (
              <div className="pt-4 border-t border-[#E8EFFC] space-y-2">
                <p className="text-xs font-mono tabular-nums text-[#4B5F8A]">
                  {formatBytes(totalBefore)} → <strong className="text-[#1463FF]">{formatBytes(totalAfter)}</strong> ({formatPercentSaved(totalBefore, totalAfter)})
                </p>
                <button onClick={handleDownloadZip} className="w-full py-2 text-xs font-semibold text-white bg-[#0B1D47] hover:bg-[#11264D] rounded-lg inline-flex items-center justify-center gap-1.5">
                  <Archive className="w-3.5 h-3.5" />
                  Unduh Semua (.ZIP)
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-8 space-y-4">
            {selected && (
              <div className="bg-white border border-[#DCE6FA] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#0B1D47] truncate">{selected.file.name}</span>
                  <span className="font-mono tabular-nums text-[#6C7FA6]">
                    {selected.result
                      ? `${formatBytes(selected.file.size)} → ${formatBytes(selected.result.blob.size)} · ${selected.result.width}×${selected.result.height}px`
                      : formatBytes(selected.file.size)}
                  </span>
                </div>
                {selected.result ? (
                  <div className="space-y-2">
                    <div className="relative h-[300px] sm:h-[360px] bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg overflow-hidden select-none">
                      <img src={selected.result.dataUrl} alt="Sesudah" className="w-full h-full object-contain" />
                      <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}>
                        <img src={selected.origUrl} alt="Sebelum" className="w-full h-full object-contain" />
                      </div>
                      <div className="absolute top-0 bottom-0 w-0.5 bg-[#1463FF]" style={{ left: `${splitPos}%` }} />
                      <span className="absolute top-2 left-2 bg-[#0B1D47] text-white text-[11px] font-semibold px-2 py-0.5 rounded">Sebelum</span>
                      <span className="absolute top-2 right-2 bg-[#1463FF] text-white text-[11px] font-semibold px-2 py-0.5 rounded">Sesudah</span>
                    </div>
                    <input type="range" min={0} max={100} value={splitPos} onChange={(e) => setSplitPos(Number(e.target.value))} className="dc-range w-full" />
                  </div>
                ) : (
                  <div className="h-[260px] bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg flex items-center justify-center p-3">
                    <img src={selected.origUrl} alt={selected.file.name} className="max-h-full max-w-full object-contain" />
                  </div>
                )}
              </div>
            )}

            <div className="bg-white border border-[#DCE6FA] rounded-xl divide-y divide-[#E8EFFC]">
              {entries.map((entry) => (
                <div key={entry.id} onClick={() => setSelectedId(entry.id)} className={`p-3.5 flex items-center justify-between gap-3 cursor-pointer ${selected?.id === entry.id ? 'bg-[#EBF2FF]' : 'hover:bg-[#F0F5FF]'}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <img src={entry.origUrl} alt={entry.file.name} className="w-11 h-11 object-cover rounded-lg border border-[#DCE6FA] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0B1D47] truncate">{entry.file.name}</p>
                      <p className="text-[11px] font-mono tabular-nums text-[#6C7FA6]">
                        {formatBytes(entry.file.size)}
                        {entry.result && (
                          <> → <strong className="text-[#059669]">{formatBytes(entry.result.blob.size)}</strong> ({entry.result.width}×{entry.result.height}px)</>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {entry.result && (
                      <button onClick={() => downloadBlob(entry.result!.blob, entry.result!.filename)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1463FF] hover:bg-[#0D4ED1] text-white text-xs font-semibold">
                        <Download className="w-3.5 h-3.5" />
                        Unduh
                      </button>
                    )}
                    <button onClick={() => { URL.revokeObjectURL(entry.origUrl); setEntries((p) => p.filter((x) => x.id !== entry.id)); }} className="p-1.5 rounded-lg hover:bg-[#FEE2E2] text-[#DC2626]"><Trash2 className="w-3.5 h-3.5" /></button>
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
