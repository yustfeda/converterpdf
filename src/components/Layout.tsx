import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  FileArchive,
  FileCode2,
  FileEdit,
  FileImage,
  FileSpreadsheet,
  FileText,
  History,
  Home,
  ImageDown,
  Images,
  Menu,
  Presentation,
  Search,
  X,
} from 'lucide-react';
import type { ToolId } from '../types';
import { DocConvertLogo } from './DocConvertLogo';
import { OfflineIndicator, PWAInstallButton } from './PWAControls';

export interface NavGroup {
  title: string;
  items: Array<{
    id: ToolId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Utama',
    items: [
      { id: 'overview', label: 'Beranda', icon: Home },
      { id: 'pdf-editor', label: 'Editor PDF', icon: FileEdit },
      { id: 'history', label: 'Riwayat', icon: History },
    ],
  },
  {
    title: 'Konversi',
    items: [
      { id: 'pdf-to-image', label: 'PDF ke Gambar', icon: FileImage },
      { id: 'image-to-pdf', label: 'Gambar ke PDF', icon: Images },
      { id: 'text-to-pdf', label: 'Teks ke PDF', icon: FileCode2 },
      { id: 'pdf-to-word', label: 'PDF ke Word', icon: FileText },
      { id: 'pdf-to-excel', label: 'PDF ke Excel', icon: FileSpreadsheet },
      { id: 'pdf-to-ppt', label: 'PDF ke PowerPoint', icon: Presentation },
    ],
  },
  {
    title: 'Kompresi',
    items: [
      { id: 'compress-pdf', label: 'Kompres PDF', icon: FileArchive },
      { id: 'compress-office', label: 'Kompres Word & PPT', icon: FileArchive },
      { id: 'compress-image', label: 'Kompres Gambar', icon: ImageDown },
    ],
  },
];

const SEARCHABLE_TOOLS: Array<{
  id: ToolId;
  label: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'pdf-editor', label: 'Editor PDF', keywords: 'edit teks font warna tanda tangan watermark', icon: FileEdit },
  { id: 'pdf-to-image', label: 'PDF ke Gambar', keywords: 'png jpg webp zip foto gambar', icon: FileImage },
  { id: 'image-to-pdf', label: 'Gambar ke PDF', keywords: 'foto jpg png gabung pdf', icon: Images },
  { id: 'text-to-pdf', label: 'Teks ke PDF', keywords: 'tulis catatan template surat', icon: FileCode2 },
  { id: 'pdf-to-word', label: 'PDF ke Word', keywords: 'docx doc dokumen', icon: FileText },
  { id: 'pdf-to-excel', label: 'PDF ke Excel', keywords: 'xlsx spreadsheet tabel', icon: FileSpreadsheet },
  { id: 'pdf-to-ppt', label: 'PDF ke PowerPoint', keywords: 'pptx slide presentasi', icon: Presentation },
  { id: 'compress-pdf', label: 'Kompres PDF', keywords: 'perkecil ukuran mb pdf', icon: FileArchive },
  { id: 'compress-office', label: 'Kompres Word & PPT', keywords: 'perkecil docx pptx ukuran mb', icon: FileArchive },
  { id: 'compress-image', label: 'Kompres Gambar', keywords: 'perkecil foto jpg png webp mb', icon: ImageDown },
  { id: 'history', label: 'Riwayat', keywords: 'unduh ulang edit kembali hapus', icon: History },
];

export const TOOL_TITLES: Record<ToolId, string> = {
  overview: 'Beranda',
  'pdf-to-image': 'PDF ke Gambar',
  'image-to-pdf': 'Gambar ke PDF',
  'text-to-pdf': 'Teks ke PDF',
  'pdf-to-word': 'PDF ke Word',
  'pdf-to-excel': 'PDF ke Excel',
  'pdf-to-ppt': 'PDF ke PowerPoint',
  'compress-pdf': 'Kompres PDF',
  'compress-office': 'Kompres Word & PPT',
  'compress-image': 'Kompres Gambar',
  'pdf-editor': 'Editor PDF',
  history: 'Riwayat',
};

interface LayoutProps {
  activeTool: ToolId;
  onSelectTool: (tool: ToolId) => void;
  historyCount: number;
  children: React.ReactNode;
}

export function Layout({ activeTool, onSelectTool, historyCount, children }: LayoutProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const blurTimer = useRef<number | null>(null);

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SEARCHABLE_TOOLS.slice(0, 6);
    return SEARCHABLE_TOOLS.filter(
      (t) => t.label.toLowerCase().includes(q) || t.keywords.includes(q)
    );
  }, [searchQuery]);

  const handleSelect = (id: ToolId) => {
    onSelectTool(id);
    setDrawerOpen(false);
    setSearchQuery('');
    setSearchOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#081B41] text-white border-r border-[#152E63] select-none overflow-hidden">
      {/* Brand Header preserving exact doc.convert logo & name */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-[#152E63] shrink-0">
        <button
          onClick={() => handleSelect('overview')}
          className="text-left focus-visible:outline-2 focus-visible:outline-[#60A5FA] rounded-lg"
        >
          <DocConvertLogo darkBg />
          <span className="block pl-[40px] text-[10px] font-medium text-[#9BB4E8] -mt-0.5">
            by satupintu.click
          </span>
        </button>
        <button
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 text-[#B8CCF5] hover:text-white hover:bg-white/10 rounded-lg"
          aria-label="Tutup menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Fixed NON-scrolling navigation filling viewport cleanly */}
      <nav
        className="flex-1 px-2.5 py-2.5 flex flex-col justify-between overflow-hidden"
        aria-label="Navigasi utama"
      >
        <div className="space-y-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="px-2.5 mb-1 text-[10px] font-semibold tracking-wider text-[#7C97CE] uppercase">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTool === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleSelect(item.id)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-[7px] rounded-xl text-left text-[13px] transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#1463FF] text-white font-semibold shadow-sm'
                          : 'text-[#D4E2FF] hover:bg-white/10 hover:text-white font-medium'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#8FA9DF]'}`} />
                      <span className="truncate flex-1">{item.label}</span>
                      {item.id === 'history' && historyCount > 0 && (
                        <span className={`font-mono text-[11px] tabular-nums ${active ? 'text-[#DCE8FF]' : 'text-[#8FA9DF]'}`}>
                          {historyCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Bottom Satupintu.Klik brand badge */}
        <div className="px-2 pt-3 border-t border-[#152E63] shrink-0 flex items-center justify-between gap-2">
          <div className="bg-white/95 rounded-lg px-2.5 py-1.5 inline-flex items-center">
            <img
              src="/assets/aistudio/satupintu_3bd82f5b.png"
              alt="Satupintu.Klik"
              className="h-4 w-auto object-contain"
              draggable={false}
            />
          </div>
          <div className="lg:hidden">
            <PWAInstallButton darkBg />
          </div>
        </div>
      </nav>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F0F5FF] text-[#0B1D47]">
      {/* Fixed Desktop Sidebar — pinned full height, never scrolls */}
      <aside className="hidden lg:block fixed top-0 left-0 bottom-0 w-[236px] z-40">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#081B41]/55 backdrop-blur-[1px]" onClick={() => setDrawerOpen(false)} />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 lg:pl-[236px] flex flex-col min-h-screen">
        {/* Header Bar: Deep navy compact mobile header (ONLY menu + small logo & name, NO Riwayat); crisp white desktop bar */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-[#081B41] lg:bg-white/95 lg:backdrop-blur border-b border-[#152E63] lg:border-[#DCE6FA] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 rounded-lg text-white hover:bg-white/10 shrink-0"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Mobile: compact small logo & app name only */}
            <button
              onClick={() => handleSelect('overview')}
              className="lg:hidden shrink-0"
            >
              <DocConvertLogo small darkBg />
            </button>

            {/* Desktop: Back button on tool pages + working tool search bar on Overview */}
            <div className="hidden lg:flex items-center gap-4 min-w-0 flex-1">
              {activeTool !== 'overview' ? (
                <button
                  onClick={() => handleSelect('overview')}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0B1D47] hover:text-[#1463FF] transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Kembali ke Beranda
                </button>
              ) : (
                <div className="relative w-full max-w-md">
                  <Search className="w-4 h-4 text-[#6C7FA6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onFocus={() => {
                      if (blurTimer.current) window.clearTimeout(blurTimer.current);
                      setSearchOpen(true);
                    }}
                    onBlur={() => {
                      blurTimer.current = window.setTimeout(() => setSearchOpen(false), 180);
                    }}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setSearchOpen(true);
                    }}
                    placeholder="Cari alat yang Anda butuhkan..."
                    className="w-full h-10 pl-10 pr-8 rounded-full bg-[#F0F5FF] border border-[#DCE6FA] text-sm text-[#0B1D47] placeholder:text-[#6C7FA6] focus:outline-none focus:border-[#1463FF] focus:bg-white transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6C7FA6] hover:text-[#0B1D47]"
                      aria-label="Hapus pencarian"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {searchOpen && (
                    <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#DCE6FA] rounded-xl shadow-lg overflow-hidden z-50">
                      {filteredTools.length === 0 ? (
                        <p className="px-4 py-3 text-xs text-[#6C7FA6]">Tidak ditemukan alat yang cocok.</p>
                      ) : (
                        <div className="divide-y divide-[#EEF3FC]">
                          {filteredTools.map((tool) => {
                            const Icon = tool.icon;
                            return (
                              <button
                                key={tool.id}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleSelect(tool.id)}
                                className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-[#F0F5FF] text-left transition-colors"
                              >
                                <Icon className="w-4 h-4 text-[#1463FF] shrink-0" />
                                <span className="text-sm font-medium text-[#0B1D47] flex-1 truncate">{tool.label}</span>
                                <ChevronRight className="w-3.5 h-3.5 text-[#6C7FA6]" />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeTool !== 'overview' && (
                <span className="text-sm text-[#6C7FA6] truncate">
                  · {TOOL_TITLES[activeTool]}
                </span>
              )}
            </div>
          </div>

          {/* Desktop-only right controls (hidden on mobile header per user request) */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              onClick={() => handleSelect('history')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                activeTool === 'history'
                  ? 'bg-[#1463FF] text-white'
                  : 'bg-[#EBF2FF] hover:bg-[#DCE8FF] text-[#0B1D47]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Riwayat</span>
              <span className="font-mono tabular-nums opacity-75">({historyCount})</span>
            </button>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-6">
          {children}
        </main>

        {/* Quiet Footer */}
        <footer className="border-t border-[#DCE6FA] bg-white px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="max-w-[1280px] mx-auto flex items-center justify-between gap-2 text-xs text-[#6C7FA6]">
            <span>doc.convert · by satupintu.click</span>
          </div>
        </footer>
      </div>

      <OfflineIndicator />
    </div>
  );
}
