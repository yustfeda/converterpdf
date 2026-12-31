import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileArchive,
  FileCode2,
  FileEdit,
  FileImage,
  FileSpreadsheet,
  FileText,
  History,
  ImageDown,
  Images,
  Presentation,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { categoryLabel, downloadBlob, formatBytes, formatDateTime } from '../lib/format';
import type { HistoryRecord, ToolId } from '../types';

interface OverviewHomeProps {
  onSelectTool: (tool: ToolId) => void;
  recentHistory: HistoryRecord[];
  onEditAgain: (item: HistoryRecord) => void;
  onDeleteHistory: (id: string) => void;
}

interface PastelToolCard {
  id: ToolId;
  title: string;
  shortTitle: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  cardCls: string;
  iconBg: string;
  arrowBg: string;
}

const FEATURED_TOOLS: PastelToolCard[] = [
  {
    id: 'pdf-editor',
    title: 'Editor PDF',
    shortTitle: 'Editor PDF',
    desc: 'Edit teks asli PDF, warna & tanda tangan',
    icon: FileEdit,
    cardCls: 'bg-[#EFF5FF] border-[#CFE0FF] hover:border-[#1463FF]',
    iconBg: 'bg-[#1463FF]',
    arrowBg: 'bg-[#1463FF]',
  },
  {
    id: 'image-to-pdf',
    title: 'Gambar ke PDF',
    shortTitle: 'Gambar ke PDF',
    desc: 'Gabungkan foto menjadi berkas PDF',
    icon: Images,
    cardCls: 'bg-[#ECFDF5] border-[#C1F0D7] hover:border-[#0FA968]',
    iconBg: 'bg-[#0FA968]',
    arrowBg: 'bg-[#0FA968]',
  },
  {
    id: 'pdf-to-image',
    title: 'PDF ke Gambar',
    shortTitle: 'PDF ke Gambar',
    desc: 'Ekstrak halaman PDF ke PNG, JPG, WebP',
    icon: FileImage,
    cardCls: 'bg-[#F5F0FF] border-[#DED0FF] hover:border-[#7C3AED]',
    iconBg: 'bg-[#7C3AED]',
    arrowBg: 'bg-[#7C3AED]',
  },
  {
    id: 'text-to-pdf',
    title: 'Teks ke PDF',
    shortTitle: 'Teks ke PDF',
    desc: 'Ubah teks & template jadi berkas PDF',
    icon: FileCode2,
    cardCls: 'bg-[#FFF7EB] border-[#FDE0B3] hover:border-[#F59E0B]',
    iconBg: 'bg-[#F59E0B]',
    arrowBg: 'bg-[#F59E0B]',
  },
  {
    id: 'compress-pdf',
    title: 'Kompres PDF',
    shortTitle: 'Kompres PDF',
    desc: 'Perkecil target ukuran MB PDF',
    icon: FileArchive,
    cardCls: 'bg-[#ECFEFF] border-[#B6EFF5] hover:border-[#0891B2]',
    iconBg: 'bg-[#0891B2]',
    arrowBg: 'bg-[#0891B2]',
  },
];

const SECONDARY_TOOLS: PastelToolCard[] = [
  {
    id: 'pdf-to-word',
    title: 'PDF ke Word',
    shortTitle: 'PDF ke Word',
    desc: 'Ubah PDF jadi berkas .docx',
    icon: FileText,
    cardCls: 'bg-white border-[#DCE6FA] hover:border-[#2563EB]',
    iconBg: 'bg-[#2563EB]',
    arrowBg: 'bg-[#2563EB]',
  },
  {
    id: 'pdf-to-excel',
    title: 'PDF ke Excel',
    shortTitle: 'PDF ke Excel',
    desc: 'Ekstrak tabel ke .xlsx',
    icon: FileSpreadsheet,
    cardCls: 'bg-white border-[#DCE6FA] hover:border-[#059669]',
    iconBg: 'bg-[#059669]',
    arrowBg: 'bg-[#059669]',
  },
  {
    id: 'pdf-to-ppt',
    title: 'PDF ke PowerPoint',
    shortTitle: 'PDF ke PPT',
    desc: 'Ubah PDF jadi slide .pptx',
    icon: Presentation,
    cardCls: 'bg-white border-[#DCE6FA] hover:border-[#EA580C]',
    iconBg: 'bg-[#EA580C]',
    arrowBg: 'bg-[#EA580C]',
  },
  {
    id: 'compress-office',
    title: 'Kompres Word & PPT',
    shortTitle: 'Kompres Office',
    desc: 'Target ukuran MB .docx & .pptx',
    icon: FileArchive,
    cardCls: 'bg-white border-[#DCE6FA] hover:border-[#1D4ED8]',
    iconBg: 'bg-[#1D4ED8]',
    arrowBg: 'bg-[#1D4ED8]',
  },
  {
    id: 'compress-image',
    title: 'Kompres Gambar',
    shortTitle: 'Kompres Foto',
    desc: 'Target MB, gambar tetap tajam',
    icon: ImageDown,
    cardCls: 'bg-white border-[#DCE6FA] hover:border-[#0E7490]',
    iconBg: 'bg-[#0E7490]',
    arrowBg: 'bg-[#0E7490]',
  },
];

const HERO_IMAGE = '/src/assets/images/doc_convert_hero_blue_1798727272523.jpg';

export function OverviewHome({
  onSelectTool,
  recentHistory,
  onEditAgain,
  onDeleteHistory,
}: OverviewHomeProps) {
  return (
    <div className="space-y-6">
      {/* Hero Split Banner matching blue navy reference */}
      <section className="rounded-2xl overflow-hidden bg-gradient-to-br from-[#F8FBFF] to-[#E8F1FF] border border-[#DCE6FA] grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
          <h1 className="font-display text-3xl sm:text-4xl lg:text-[40px] font-bold tracking-tight leading-tight text-[#081B41]">
            Solusi Lengkap untuk Dokumen Anda
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-[#4B5F8A] leading-relaxed max-w-md">
            Kelola, konversi, kompres, dan edit dokumen PDF dengan mudah di <strong className="text-[#0B1D47]">doc.convert</strong> <span className="text-xs text-[#6C7FA6]">· by satupintu.click</span>
          </p>
          <ul className="mt-4 space-y-1.5 text-xs sm:text-sm text-[#0B1D47]">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#1463FF] shrink-0" />
              <span>Edit teks asli PDF tetap rapi tanpa mengubah urutan</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#1463FF] shrink-0" />
              <span>Kompres target ukuran MB dengan kualitas tetap tajam</span>
            </li>
          </ul>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              onClick={() => onSelectTool('pdf-editor')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-[#1463FF] hover:bg-[#0D4ED1] text-white rounded-full transition-colors whitespace-nowrap shadow-sm"
            >
              <span>Mulai Sekarang</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => onSelectTool('pdf-to-image')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B1D47] bg-white hover:bg-[#EBF2FF] border border-[#DCE6FA] rounded-full transition-colors whitespace-nowrap"
            >
              <span>PDF ke Gambar</span>
            </button>
          </div>
        </div>

        {/* Visual right panel with bespoke generated royal blue artwork */}
        <div className="lg:col-span-6 relative bg-[#E8F1FF] min-h-[190px] sm:min-h-[230px] lg:min-h-[270px] overflow-hidden">
          <img
            src={HERO_IMAGE}
            alt="Ilustrasi dokumen PDF, Word, gambar, dan presentasi"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center lg:h-full"
          />
        </div>
      </section>

      {/* Primary Colorful Pastel Tool Cards (matching reference dashboard row) */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-bold text-[#0B1D47]">Alat Utama</h2>
          <div className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[#1463FF] bg-[#EBF2FF] px-3 py-1 rounded-full">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Cepat &amp; Rapi</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {FEATURED_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                onClick={() => onSelectTool(tool.id)}
                className={`group rounded-2xl border p-4 text-left flex flex-col justify-between transition-all hover:shadow-md ${tool.cardCls}`}
              >
                <div>
                  <div className={`w-10 h-10 rounded-xl ${tool.iconBg} text-white flex items-center justify-center mb-3 transition-transform duration-150 group-hover:scale-105`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-bold text-[#0B1D47] leading-snug">
                    <span className="sm:hidden">{tool.shortTitle}</span>
                    <span className="hidden sm:inline">{tool.title}</span>
                  </h3>
                  <p className="hidden sm:block mt-1 text-[11px] text-[#4B5F8A] leading-relaxed">
                    {tool.desc}
                  </p>
                </div>
                <div className="mt-3 flex justify-end">
                  <span className={`w-7 h-7 rounded-full ${tool.arrowBg} text-white inline-flex items-center justify-center transition-transform group-hover:translate-x-0.5`}>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Secondary Office & Compression Grid */}
      <section className="space-y-3.5">
        <h2 className="text-base font-bold text-[#0B1D47]">Konversi Office &amp; Kompresi Lainnya</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {SECONDARY_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                onClick={() => onSelectTool(tool.id)}
                className={`group rounded-xl border p-3.5 text-left transition-all hover:shadow-sm flex flex-col gap-2 ${tool.cardCls}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className={`w-9 h-9 rounded-lg ${tool.iconBg} text-white flex items-center justify-center shrink-0`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#9BB4E8] group-hover:text-[#1463FF] transition-transform group-hover:translate-x-0.5" />
                </div>
                <div>
                  <h3 className="text-[13px] font-bold text-[#0B1D47] group-hover:text-[#1463FF] transition-colors">
                    <span className="sm:hidden">{tool.shortTitle}</span>
                    <span className="hidden sm:inline">{tool.title}</span>
                  </h3>
                  <p className="hidden sm:block mt-0.5 text-[11px] text-[#6C7FA6] truncate">{tool.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent History */}
      <section className="bg-white border border-[#DCE6FA] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE6FA] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#1463FF]" />
            <h2 className="text-sm sm:text-base font-bold text-[#0B1D47]">Riwayat Terakhir</h2>
          </div>
          <button
            onClick={() => onSelectTool('history')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1463FF] hover:underline whitespace-nowrap"
          >
            <span>Lihat semua ({recentHistory.length})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentHistory.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-medium text-[#0B1D47]">Belum ada riwayat berkas.</p>
            <p className="mt-1 text-xs text-[#6C7FA6]">
              Setelah mengunduh hasil konversi, kompresi, atau editan PDF, berkas akan muncul otomatis di sini.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#EEF3FC]">
            {recentHistory.slice(0, 5).map((item) => (
              <div key={item.id} className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F5F8FF] transition-colors">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0B1D47] truncate">{item.name}</p>
                  <p className="mt-0.5 text-xs text-[#6C7FA6]">
                    {categoryLabel(item.category)} · {item.toolOrigin} · <span className="font-mono tabular-nums">{formatBytes(item.size)}</span> · {formatDateTime(item.updatedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {(item.category === 'pdf' || item.editorSnapshotId || item.textDraftId) && (
                    <button
                      onClick={() => onEditAgain(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1463FF] bg-[#EBF2FF] hover:bg-[#DCE8FF] rounded-lg transition-colors"
                    >
                      <FileEdit className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Edit</span>
                    </button>
                  )}
                  <button
                    onClick={() => downloadBlob(item.blob, item.name)}
                    className="p-1.5 rounded-lg hover:bg-[#EBF2FF] text-[#0B1D47]"
                    title="Unduh kembali"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onDeleteHistory(item.id)}
                    className="p-1.5 rounded-lg hover:bg-[#FEE2E2] text-[#DC2626]"
                    title="Hapus permanen"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
