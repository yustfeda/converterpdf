import React, { useEffect, useState } from 'react';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import { convertPdfToExcel, convertPdfToPptx, convertPdfToWord } from '../../lib/converters';
import { recordHistoryItem } from '../../lib/db';
import { downloadBlob, formatBytes, stripExtension } from '../../lib/format';
import { disposePdfDocument, loadPdfDocument } from '../../lib/pdfEngine';
import type { ToolId } from '../../types';
import { FileDropzone } from '../FileDropzone';

type OfficeMode = 'word' | 'excel' | 'ppt';

interface PdfToOfficeToolProps {
  mode: OfficeMode;
  initialFile?: File | null;
  onConsumeInitial?: () => void;
  onHistoryChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const MODE_COPY: Record<OfficeMode, { title: string; subtitle: string; ext: string; origin: string; toolId: ToolId; cat: 'word' | 'excel' | 'ppt' }> = {
  word: {
    title: 'PDF ke Word (.docx)',
    subtitle: 'Ekstrak isi teks dan struktur paragraf PDF menjadi berkas Word yang siap diedit.',
    ext: '.docx',
    origin: 'PDF ke Word',
    toolId: 'pdf-to-word',
    cat: 'word',
  },
  excel: {
    title: 'PDF ke Excel (.xlsx)',
    subtitle: 'Deteksi kolom dan baris tabel dari PDF menjadi buku kerja Excel multi-sheet.',
    ext: '.xlsx',
    origin: 'PDF ke Excel',
    toolId: 'pdf-to-excel',
    cat: 'excel',
  },
  ppt: {
    title: 'PDF ke PowerPoint (.pptx)',
    subtitle: 'Ubah PDF menjadi presentasi slide gambar presisi tinggi atau slide teks dapat diedit.',
    ext: '.pptx',
    origin: 'PDF ke PowerPoint',
    toolId: 'pdf-to-ppt',
    cat: 'ppt',
  },
};

export function PdfToOfficeTool({ mode, initialFile, onConsumeInitial, onHistoryChanged, onNotify }: PdfToOfficeToolProps) {
  const copy = MODE_COPY[mode];
  const [file, setFile] = useState<File | null>(null);
  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null);
  const [pageCount, setPageCount] = useState(0);

  const [includePageBreaks, setIncludePageBreaks] = useState(true);
  const [detectHeadings, setDetectHeadings] = useState(true);
  const [combineSheet, setCombineSheet] = useState(false);
  const [parseNumbers, setParseNumbers] = useState(true);
  const [pptMode, setPptMode] = useState<'image' | 'text'>('image');
  const [pptScale, setPptScale] = useState(1.6);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [resultSummary, setResultSummary] = useState('');
  const [excelPreview, setExcelPreview] = useState<string[][]>([]);

  useEffect(() => {
    setResultBlob(null);
    setResultSummary('');
    setExcelPreview([]);
  }, [mode]);

  const loadFile = async (f: File) => {
    try {
      const buf = await f.arrayBuffer();
      const doc = await loadPdfDocument(buf);
      setFile(f);
      setBuffer(buf);
      setPageCount(doc.numPages);
      setResultBlob(null);
      setResultSummary('');
      setExcelPreview([]);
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

  const outFilename = file ? `${stripExtension(file.name)}${copy.ext}` : `hasil${copy.ext}`;

  const handleConvert = async () => {
    if (!file || !buffer) return;
    setProcessing(true);
    setProgress({ current: 0, total: pageCount });
    setResultBlob(null);
    try {
      let blob: Blob;
      let summary = '';
      if (mode === 'word') {
        const res = await convertPdfToWord(buffer, { includePageBreaks, detectHeadings });
        blob = res.blob;
        summary = `${res.pageCount} halaman · ${res.paragraphCount} paragraf`;
      } else if (mode === 'excel') {
        const res = await convertPdfToExcel(buffer, { combineIntoOneSheet: combineSheet, parseNumbers });
        blob = res.blob;
        setExcelPreview(res.previewRows);
        summary = `${res.pageCount} halaman · ${res.rowCount} baris`;
      } else {
        const res = await convertPdfToPptx(buffer, {
          mode: pptMode,
          scale: pptScale,
          onProgress: (current, total) => setProgress({ current, total }),
        });
        blob = res.blob;
        summary = `${res.slideCount} slide 16:9`;
      }
      setResultBlob(blob);
      setResultSummary(summary);
      await recordHistoryItem({
        name: outFilename,
        blob,
        toolOrigin: copy.origin,
        sourceToolId: copy.toolId,
        category: copy.cat,
        originalSize: file.size,
        pageCount,
      });
      onHistoryChanged();
      onNotify('success', `${copy.origin} selesai`, 'Siap diunduh dan tercatat di Riwayat.');
    } catch (err) {
      onNotify('error', 'Konversi gagal', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1D47]">{copy.title}</h1>
        <p className="mt-1 text-sm text-[#6C7FA6]">{copy.subtitle}</p>
      </div>

      {!file ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          label={`Pilih PDF untuk dikonversi ke ${copy.ext.toUpperCase()}`}
          hint="Format teks dan struktur dokumen tetap rapi dan mudah diedit."
          onFilesSelected={(files) => loadFile(files[0])}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 bg-white border border-[#DCE6FA] rounded-xl p-5 space-y-5">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E8EFFC]">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#0B1D47] truncate">{file.name}</p>
                <p className="mt-0.5 text-xs font-mono tabular-nums text-[#6C7FA6]">
                  {formatBytes(file.size)} · {pageCount} hal
                </p>
              </div>
              <button onClick={() => { setFile(null); setBuffer(null); setResultBlob(null); }} className="inline-flex items-center gap-1 text-xs font-semibold text-[#1463FF] hover:underline shrink-0">
                <RefreshCw className="w-3.5 h-3.5" />
                Ganti
              </button>
            </div>

            {mode === 'word' && (
              <div className="space-y-3">
                <label className="flex items-center gap-2.5 text-sm text-[#0B1D47] cursor-pointer">
                  <input type="checkbox" checked={includePageBreaks} onChange={(e) => setIncludePageBreaks(e.target.checked)} className="w-4 h-4 accent-[#1463FF]" />
                  Pisahkan antar halaman PDF
                </label>
                <label className="flex items-center gap-2.5 text-sm text-[#0B1D47] cursor-pointer">
                  <input type="checkbox" checked={detectHeadings} onChange={(e) => setDetectHeadings(e.target.checked)} className="w-4 h-4 accent-[#1463FF]" />
                  Deteksi judul otomatis
                </label>
              </div>
            )}

            {mode === 'excel' && (
              <div className="space-y-3">
                <label className="flex items-center gap-2.5 text-sm text-[#0B1D47] cursor-pointer">
                  <input type="checkbox" checked={combineSheet} onChange={(e) => setCombineSheet(e.target.checked)} className="w-4 h-4 accent-[#1463FF]" />
                  Gabung ke 1 sheet
                </label>
                <label className="flex items-center gap-2.5 text-sm text-[#0B1D47] cursor-pointer">
                  <input type="checkbox" checked={parseNumbers} onChange={(e) => setParseNumbers(e.target.checked)} className="w-4 h-4 accent-[#1463FF]" />
                  Konversi otomatis sel angka
                </label>
              </div>
            )}

            {mode === 'ppt' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#F0F5FF] rounded-lg">
                  <button onClick={() => setPptMode('image')} className={`py-2 text-xs font-semibold rounded-md ${pptMode === 'image' ? 'bg-[#1463FF] text-white' : 'text-[#4B5F8A]'}`}>Presisi Gambar</button>
                  <button onClick={() => setPptMode('text')} className={`py-2 text-xs font-semibold rounded-md ${pptMode === 'text' ? 'bg-[#1463FF] text-white' : 'text-[#4B5F8A]'}`}>Teks Edit</button>
                </div>
                {pptMode === 'image' && (
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-semibold text-[#0B1D47]">Ketajaman</span>
                      <span className="font-mono text-[#1463FF]">{pptScale}x</span>
                    </div>
                    <input type="range" min={1} max={2.5} step={0.3} value={pptScale} onChange={(e) => setPptScale(Number(e.target.value))} className="dc-range w-full" />
                  </div>
                )}
              </div>
            )}

            <button
              onClick={handleConvert}
              disabled={processing}
              className="w-full py-2.5 text-sm font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] disabled:opacity-60 rounded-lg flex items-center justify-center gap-2"
            >
              {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {processing ? `Memproses ${progress.total > 0 ? `${progress.current}/${progress.total}` : '...'}` : `Konversi ke ${copy.ext.toUpperCase()}`}
            </button>
          </div>

          <div className="lg:col-span-8">
            {resultBlob ? (
              <div className="bg-white border border-[#DCE6FA] rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[#059669]">Selesai Dikonversi</p>
                    <h3 className="mt-1 text-lg font-bold text-[#0B1D47]">{outFilename}</h3>
                    <p className="mt-0.5 text-xs font-mono tabular-nums text-[#6C7FA6]">
                      {formatBytes(resultBlob.size)} · {resultSummary}
                    </p>
                  </div>
                  <button
                    onClick={() => downloadBlob(resultBlob, outFilename)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] rounded-lg"
                  >
                    <Download className="w-4 h-4" />
                    Unduh {copy.ext.toUpperCase()}
                  </button>
                </div>

                {mode === 'excel' && excelPreview.length > 0 && (
                  <div className="border-t border-[#E8EFFC] pt-4">
                    <p className="text-xs font-semibold text-[#6C7FA6] mb-2">Pratinjau baris pertama</p>
                    <div className="overflow-x-auto border border-[#DCE6FA] rounded-lg">
                      <table className="w-full text-xs">
                        <tbody className="divide-y divide-[#E8EFFC]">
                          {excelPreview.map((row, ri) => (
                            <tr key={ri} className={ri === 0 ? 'bg-[#F0F5FF] font-semibold' : 'bg-white'}>
                              {row.slice(0, 8).map((cell, ci) => (
                                <td key={ci} className="px-3 py-2 border-r border-[#E8EFFC] last:border-r-0 max-w-[180px] truncate">{cell}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white border border-[#DCE6FA] rounded-xl p-12 text-center">
                <p className="text-sm font-medium text-[#0B1D47]">{file.name} siap dikonversi ke {copy.ext.toUpperCase()}.</p>
                <p className="mt-1 text-xs text-[#6C7FA6]">Atur opsi di kiri lalu tekan tombol Konversi.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
