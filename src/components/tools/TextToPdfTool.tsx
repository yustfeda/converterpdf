import React, { useEffect, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Download,
  FilePlus2,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { convertTextBlocksToPdf } from '../../lib/converters';
import { getTextDraft, recordHistoryItem, saveTextDraft } from '../../lib/db';
import { downloadBlob, formatBytes, makeId } from '../../lib/format';
import type { TextBlock } from '../../types';

interface TextToPdfToolProps {
  initialDraftId?: string | null;
  onConsumeInitial?: () => void;
  onHistoryChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const DEFAULT_BLOCKS: TextBlock[] = [
  { id: 'b1', type: 'heading1', content: 'Ringkasan Dokumen', align: 'left' },
  {
    id: 'b2',
    type: 'paragraph',
    content: 'Tulis atau susun konten Anda di sini. Tambahkan judul, subjudul, paragraf, daftar poin, kutipan, maupun garis pemisah lalu unduh langsung sebagai berkas PDF.',
    align: 'left',
  },
  { id: 'b3', type: 'divider', content: '', align: 'left' },
  { id: 'b4', type: 'heading2', content: 'Catatan Utama', align: 'left' },
  { id: 'b5', type: 'bullet', content: 'Berjalan penuh bahkan tanpa koneksi internet.', align: 'left' },
  { id: 'b6', type: 'bullet', content: 'Otomatis tersimpan di Riwayat agar mudah diedit kembali.', align: 'left' },
];

const TEMPLATES: Array<{ label: string; title: string; blocks: Omit<TextBlock, 'id'>[] }> = [
  {
    label: 'Surat Resmi',
    title: 'Surat Resmi',
    blocks: [
      { type: 'heading1', content: 'NAMA INSTANSI / PERUSAHAAN', align: 'center' },
      { type: 'paragraph', content: 'Alamat Lengkap · Telepon · Email', align: 'center' },
      { type: 'divider', content: '', align: 'left' },
      { type: 'paragraph', content: 'Nomor: 012/SP/XII/2026\nLampiran: -\nPerihal: Permohonan Kerja Sama', align: 'left' },
      { type: 'paragraph', content: 'Kepada Yth.\nPimpinan Mitra Kerja\ndi Tempat', align: 'left' },
      { type: 'paragraph', content: 'Dengan hormat,\nMelalui surat ini kami menyampaikan permohonan kerja sama untuk pelaksanaan program mendatang.', align: 'left' },
      { type: 'paragraph', content: 'Hormat kami,\n\n\n(Nama Penandatangan)\nJabatan', align: 'right' },
    ],
  },
  {
    label: 'Notulen Rapat',
    title: 'Notulen Rapat',
    blocks: [
      { type: 'heading1', content: 'Notulen Rapat Mingguan', align: 'left' },
      { type: 'paragraph', content: 'Tanggal: 31 Desember 2026\nPeserta: Tim Produk & Operasional', align: 'left' },
      { type: 'divider', content: '', align: 'left' },
      { type: 'heading2', content: 'Agenda', align: 'left' },
      { type: 'bullet', content: 'Evaluasi progres kerja bulan berjalan.', align: 'left' },
      { type: 'bullet', content: 'Penetapan prioritas kerja berikutnya.', align: 'left' },
    ],
  },
];

export function TextToPdfTool({ initialDraftId, onConsumeInitial, onHistoryChanged, onNotify }: TextToPdfToolProps) {
  const [draftId, setDraftId] = useState<string>(() => makeId('draft'));
  const [title, setTitle] = useState('Dokumen Baru');
  const [blocks, setBlocks] = useState<TextBlock[]>(DEFAULT_BLOCKS);
  const [fontFamily, setFontFamily] = useState<'helvetica' | 'times' | 'courier'>('helvetica');
  const [fontSize, setFontSize] = useState(11);
  const [pageSize, setPageSize] = useState<'A4' | 'Letter' | 'Legal' | 'F4'>('A4');
  const [margin, setMargin] = useState(50);
  const [headerText, setHeaderText] = useState('');
  const [footerText, setFooterText] = useState('doc.convert · by satupintu.click');
  const [showPageNumbers, setShowPageNumbers] = useState(true);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!initialDraftId) return;
    getTextDraft(initialDraftId)
      .then((d) => {
        if (!d) return;
        setDraftId(d.id);
        setTitle(d.title);
        setBlocks(d.blocks);
        setFontFamily(d.fontFamily);
        setFontSize(d.fontSize);
        setPageSize(d.pageSize);
        setMargin(d.margin);
        setHeaderText(d.headerText);
        setFooterText(d.footerText);
        setShowPageNumbers(d.showPageNumbers);
      })
      .finally(() => onConsumeInitial?.());
  }, [initialDraftId]);

  const addBlock = (type: TextBlock['type']) => {
    setBlocks((prev) => [...prev, { id: makeId('blk'), type, content: '', align: 'left' }]);
  };

  const updateBlock = (id: string, patch: Partial<TextBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const moveBlock = (idx: number, delta: number) => {
    const t = idx + delta;
    if (t < 0 || t >= blocks.length) return;
    setBlocks((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(t, 0, item);
      return next;
    });
  };

  const handleDownloadPdf = async () => {
    setProcessing(true);
    try {
      const blob = await convertTextBlocksToPdf({
        title,
        blocks,
        fontFamily,
        fontSize,
        pageSize,
        marginPt: margin,
        headerText,
        footerText,
        showPageNumbers,
      });
      const filename = `${(title.trim() || 'dokumen').replace(/[\\/:*?"<>|]/g, '_')}.pdf`;
      await saveTextDraft({
        id: draftId,
        title,
        blocks,
        fontFamily,
        fontSize,
        pageSize,
        margin,
        headerText,
        footerText,
        showPageNumbers,
        updatedAt: Date.now(),
      });
      await recordHistoryItem({
        id: `his_${draftId}`,
        name: filename,
        blob,
        toolOrigin: 'Teks ke PDF',
        sourceToolId: 'text-to-pdf',
        category: 'pdf',
        textDraftId: draftId,
      });
      onHistoryChanged();
      downloadBlob(blob, filename);
      onNotify('success', 'PDF berhasil diunduh', `${filename} (${formatBytes(blob.size)}) tercatat di Riwayat.`);
    } catch (err) {
      onNotify('error', 'Gagal mengekspor PDF', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setProcessing(false);
    }
  };

  const previewFontClass = fontFamily === 'times' ? 'font-serif' : fontFamily === 'courier' ? 'font-mono' : 'font-sans';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1D47]">Teks ke PDF</h1>
          <p className="mt-1 text-sm text-[#6C7FA6]">
            Susun teks dengan template, tipografi, header/footer, dan pratinjau langsung lalu unduh sebagai PDF.
          </p>
        </div>
        <button
          onClick={handleDownloadPdf}
          disabled={processing}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] rounded-lg whitespace-nowrap"
        >
          {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Unduh PDF
        </button>
      </div>

      {/* Template Strip */}
      <div className="bg-white border border-[#DCE6FA] rounded-xl p-3.5 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-[#6C7FA6] mr-1">Template:</span>
        {TEMPLATES.map((tpl) => (
          <button
            key={tpl.label}
            onClick={() => {
              setDraftId(makeId('draft'));
              setTitle(tpl.title);
              setBlocks(tpl.blocks.map((b) => ({ ...b, id: makeId('blk') })));
            }}
            className="px-3 py-1.5 text-xs font-semibold bg-[#F0F5FF] hover:bg-[#EBF2FF] hover:text-[#1463FF] text-[#0B1D47] rounded-lg"
          >
            {tpl.label}
          </button>
        ))}
        <button
          onClick={() => {
            setDraftId(makeId('draft'));
            setTitle('Dokumen Kosong');
            setBlocks([{ id: makeId('blk'), type: 'heading1', content: 'Judul Dokumen', align: 'left' }]);
          }}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-white hover:bg-[#F0F5FF] text-[#1463FF] border border-[#DCE6FA] rounded-lg"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          Baru
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-6 space-y-4">
          <div className="bg-white border border-[#DCE6FA] rounded-xl p-5 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0B1D47] mb-1">Judul / Nama Berkas</label>
                <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1D47] mb-1">Ukuran Kertas</label>
                <select value={pageSize} onChange={(e) => setPageSize(e.target.value as typeof pageSize)} className="w-full px-3 py-2 text-sm bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg">
                  <option value="A4">A4</option>
                  <option value="F4">F4 / Folio</option>
                  <option value="Letter">Letter</option>
                  <option value="Legal">Legal</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <select value={fontFamily} onChange={(e) => setFontFamily(e.target.value as typeof fontFamily)} className="px-2.5 py-2 text-xs bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg">
                <option value="helvetica">Sans-serif</option>
                <option value="times">Serif</option>
                <option value="courier">Monospace</option>
              </select>
              <input type="number" min={8} max={18} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value) || 11)} className="px-2.5 py-2 text-xs font-mono bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg" title="Ukuran font (pt)" />
              <input type="number" min={24} max={96} step={4} value={margin} onChange={(e) => setMargin(Number(e.target.value) || 48)} className="px-2.5 py-2 text-xs font-mono bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg" title="Margin (pt)" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input type="text" value={headerText} onChange={(e) => setHeaderText(e.target.value)} placeholder="Header halaman (opsional)" className="w-full px-3 py-1.5 text-xs bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg" />
              <input type="text" value={footerText} onChange={(e) => setFooterText(e.target.value)} placeholder="Footer halaman (opsional)" className="w-full px-3 py-1.5 text-xs bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg" />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#0B1D47] cursor-pointer">
              <input type="checkbox" checked={showPageNumbers} onChange={(e) => setShowPageNumbers(e.target.checked)} className="w-4 h-4 accent-[#1463FF]" />
              Tampilkan nomor halaman otomatis
            </label>
          </div>

          <div className="space-y-2.5">
            {blocks.map((block, idx) => (
              <div key={block.id} className="bg-white border border-[#DCE6FA] rounded-xl p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select value={block.type} onChange={(e) => updateBlock(block.id, { type: e.target.value as TextBlock['type'] })} className="text-xs font-semibold text-[#1463FF] bg-[#EBF2FF] px-2.5 py-1 rounded-md">
                    <option value="heading1">Judul Utama</option>
                    <option value="heading2">Subjudul</option>
                    <option value="paragraph">Paragraf</option>
                    <option value="bullet">Daftar Poin</option>
                    <option value="quote">Kutipan</option>
                    <option value="divider">Garis Pemisah</option>
                  </select>
                  <div className="flex items-center gap-1">
                    {block.type !== 'divider' && ([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([al, Icon]) => (
                      <button key={al} onClick={() => updateBlock(block.id, { align: al })} className={`p-1 rounded ${block.align === al ? 'bg-[#1463FF] text-white' : 'text-[#6C7FA6] hover:bg-[#E8EFFC]'}`}>
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    ))}
                    <button onClick={() => moveBlock(idx, -1)} disabled={idx === 0} className="p-1 rounded text-[#6C7FA6] hover:bg-[#E8EFFC] disabled:opacity-30"><ArrowUp className="w-3.5 h-3.5" /></button>
                    <button onClick={() => moveBlock(idx, 1)} disabled={idx === blocks.length - 1} className="p-1 rounded text-[#6C7FA6] hover:bg-[#E8EFFC] disabled:opacity-30"><ArrowDown className="w-3.5 h-3.5" /></button>
                    <button onClick={() => setBlocks((p) => p.filter((b) => b.id !== block.id))} className="p-1 rounded text-[#DC2626] hover:bg-[#FEE2E2]"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
                {block.type !== 'divider' ? (
                  <textarea rows={block.type === 'paragraph' ? 3 : 2} value={block.content} onChange={(e) => updateBlock(block.id, { content: e.target.value })} placeholder="Tulis isi blok..." className="w-full px-3 py-2 text-sm bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg focus:outline-none focus:border-[#1463FF]" />
                ) : (
                  <hr className="border-[#C2D3F5] my-2" />
                )}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {([['heading1', 'Judul'], ['heading2', 'Subjudul'], ['paragraph', 'Paragraf'], ['bullet', 'Poin'], ['quote', 'Kutipan'], ['divider', 'Pemisah']] as const).map(([type, lbl]) => (
                <button key={type} onClick={() => addBlock(type)} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0B1D47] bg-white border border-[#DCE6FA] hover:border-[#1463FF] rounded-lg">
                  <Plus className="w-3.5 h-3.5 text-[#1463FF]" />
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="xl:col-span-6">
          <div className="bg-[#DCE6FA]/75 border border-[#C2D3F5] rounded-xl p-4 sm:p-8 flex justify-center">
            <div className={`w-full max-w-[540px] min-h-[680px] bg-white shadow-sm border border-[#C2D3F5] p-8 sm:p-10 flex flex-col justify-between ${previewFontClass}`}>
              <div>
                {headerText && <div className="pb-2 mb-4 border-b border-[#DCE6FA] text-[10px] text-[#6C7FA6]">{headerText}</div>}
                <div className="space-y-3">
                  {blocks.map((b) => {
                    const alignCls = b.align === 'center' ? 'text-center' : b.align === 'right' ? 'text-right' : 'text-left';
                    if (b.type === 'divider') return <hr key={b.id} className="my-3 border-[#DCE6FA]" />;
                    if (b.type === 'heading1') return <h2 key={b.id} className={`text-xl font-bold text-[#0B1D47] whitespace-pre-wrap ${alignCls}`}>{b.content || 'Judul Utama'}</h2>;
                    if (b.type === 'heading2') return <h3 key={b.id} className={`text-base font-bold text-[#0B1D47] whitespace-pre-wrap ${alignCls}`}>{b.content || 'Subjudul'}</h3>;
                    if (b.type === 'bullet') return <div key={b.id} className={`flex gap-2 text-xs text-[#0B1D47] leading-relaxed ${alignCls}`}><span className="font-bold text-[#1463FF]">-</span><span className="whitespace-pre-wrap flex-1">{b.content || 'Item'}</span></div>;
                    if (b.type === 'quote') return <blockquote key={b.id} className={`pl-3 border-l-2 border-[#1463FF] italic text-xs text-[#4B5F8A] whitespace-pre-wrap ${alignCls}`}>{b.content || 'Kutipan'}</blockquote>;
                    return <p key={b.id} className={`text-xs text-[#0B1D47] leading-relaxed whitespace-pre-wrap ${alignCls}`}>{b.content || 'Paragraf teks'}</p>;
                  })}
                </div>
              </div>
              {(footerText || showPageNumbers) && (
                <div className="pt-3 mt-8 border-t border-[#DCE6FA] flex items-center justify-between text-[10px] text-[#6C7FA6]">
                  <span>{footerText}</span>
                  {showPageNumbers && <span className="font-mono tabular-nums">1 / 1</span>}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
