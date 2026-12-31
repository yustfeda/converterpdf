import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  FileEdit,
  History,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { clearAllHistory, deleteHistoryItem, renameHistoryItem } from '../../lib/db';
import { categoryLabel, downloadBlob, formatBytes, formatDateTime, formatPercentSaved } from '../../lib/format';
import type { DocCategory, HistoryRecord } from '../../types';

interface HistoryViewProps {
  items: HistoryRecord[];
  onHistoryChanged: () => void;
  onEditAgain: (item: HistoryRecord) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const CATEGORIES: Array<{ id: 'all' | DocCategory; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'pdf', label: 'PDF' },
  { id: 'word', label: 'Word' },
  { id: 'excel', label: 'Excel' },
  { id: 'ppt', label: 'PowerPoint' },
  { id: 'image', label: 'Gambar' },
  { id: 'archive', label: 'ZIP' },
];

export function HistoryView({ items, onHistoryChanged, onEditAgain, onNotify }: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | DocCategory>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((d) => {
      if (category !== 'all' && d.category !== category) return false;
      if (!q) return true;
      return d.name.toLowerCase().includes(q) || d.toolOrigin.toLowerCase().includes(q);
    });
  }, [items, query, category]);

  const handleRename = async (id: string) => {
    await renameHistoryItem(id, editName);
    setEditingId(null);
    onHistoryChanged();
    onNotify('success', 'Nama berkas diperbarui');
  };

  const handlePermanentDelete = async (item: HistoryRecord) => {
    await deleteHistoryItem(item.id);
    setConfirmDeleteId(null);
    onHistoryChanged();
    onNotify('info', `${item.name} dihapus permanen`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1D47]">Riwayat</h1>
          <p className="mt-1 text-sm text-[#6C7FA6]">
            Semua hasil konversi, kompresi, dan editan PDF Anda tersimpan otomatis di sini. Anda dapat mengedit kembali atau menghapus permanen kapan saja.
          </p>
        </div>

        {items.length > 0 && (
          !confirmClearAll ? (
            <button
              onClick={() => setConfirmClearAll(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#DC2626] bg-[#FEE2E2] hover:bg-[#FECACA] rounded-lg whitespace-nowrap self-start sm:self-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus Semua Permanen
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 bg-[#FEE2E2] px-3 py-2 rounded-lg self-start sm:self-auto">
              <span className="text-xs font-semibold text-[#DC2626]">Yakin hapus semua?</span>
              <button
                onClick={async () => {
                  await clearAllHistory();
                  setConfirmClearAll(false);
                  onHistoryChanged();
                  onNotify('info', 'Seluruh riwayat telah dihapus permanen');
                }}
                className="px-2.5 py-1 text-xs font-semibold bg-[#DC2626] text-white rounded-md"
              >
                Ya, Hapus
              </button>
              <button
                onClick={() => setConfirmClearAll(false)}
                className="px-2.5 py-1 text-xs font-semibold bg-white text-[#0B1D47] rounded-md"
              >
                Batal
              </button>
            </div>
          )
        )}
      </div>

      {/* Search & Filter */}
      <div className="bg-white border border-[#DCE6FA] rounded-xl p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#6C7FA6] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama berkas atau alat..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg focus:outline-none focus:border-[#1463FF]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => setCategory(c.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                category === c.id ? 'bg-[#1463FF] text-white' : 'bg-[#F0F5FF] text-[#4B5F8A] hover:bg-[#DCE6FA]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* History List */}
      <div className="bg-white border border-[#DCE6FA] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <History className="w-8 h-8 text-[#C2D3F5] mx-auto mb-3" />
            <p className="text-sm font-semibold text-[#0B1D47]">Riwayat masih kosong.</p>
            <p className="mt-1 text-xs text-[#6C7FA6]">
              Setiap kali Anda selesai memproses atau mengunduh dokumen, hasilnya akan tampil di sini.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E8EFFC]">
            {filtered.map((item) => {
              const canReEdit = item.category === 'pdf' || !!item.editorSnapshotId || !!item.textDraftId;
              return (
                <div key={item.id} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F0F5FF]">
                  <div className="min-w-0 flex-1">
                    {editingId === item.id ? (
                      <div className="flex items-center gap-1.5 max-w-sm">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleRename(item.id)}
                          className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-[#1463FF] rounded-lg"
                          autoFocus
                        />
                        <button onClick={() => handleRename(item.id)} className="p-1.5 text-[#1463FF] hover:bg-[#EBF2FF] rounded-lg">
                          <Check className="w-4 h-4" />
                        </button>
                        <button onClick={() => setEditingId(null)} className="p-1.5 text-[#6C7FA6] hover:bg-[#E8EFFC] rounded-lg">
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm font-semibold text-[#0B1D47] truncate">{item.name}</p>
                        <p className="mt-0.5 text-xs text-[#6C7FA6]">
                          {categoryLabel(item.category)} · {item.toolOrigin} ·{' '}
                          <span className="font-mono tabular-nums">{formatBytes(item.size)}</span>
                          {item.originalSize && item.originalSize !== item.size && (
                            <span className="ml-1.5 font-mono text-[#059669]">
                              ({formatPercentSaved(item.originalSize, item.size)})
                            </span>
                          )}
                          {' · '}{formatDateTime(item.updatedAt)}
                        </p>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    {canReEdit && (
                      <button
                        onClick={() => onEditAgain(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1463FF] bg-[#EBF2FF] hover:bg-[#DCE8FF] rounded-lg"
                      >
                        <FileEdit className="w-3.5 h-3.5" />
                        Edit Kembali
                      </button>
                    )}
                    <button
                      onClick={() => downloadBlob(item.blob, item.name)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Unduh
                    </button>
                    <button
                      onClick={() => {
                        setEditingId(item.id);
                        setEditName(item.name);
                      }}
                      className="p-1.5 rounded-lg hover:bg-[#E8EFFC] text-[#4B5F8A]"
                      title="Ganti nama"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteId === item.id ? (
                      <div className="inline-flex items-center gap-1 bg-[#FEE2E2] px-2 py-1 rounded-lg">
                        <button
                          onClick={() => handlePermanentDelete(item)}
                          className="text-[11px] font-bold text-[#DC2626] hover:underline"
                        >
                          Hapus
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-[11px] font-medium text-[#4B5F8A]"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="p-1.5 rounded-lg hover:bg-[#FEE2E2] text-[#DC2626]"
                        title="Hapus permanen"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
