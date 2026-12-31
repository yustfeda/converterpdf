import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { Layout } from './components/Layout';
import { OverviewHome } from './components/OverviewHome';
import { SplashScreen } from './components/SplashScreen';
import { CompressImageTool } from './components/tools/CompressImageTool';
import { CompressOfficeTool } from './components/tools/CompressOfficeTool';
import { CompressPdfTool } from './components/tools/CompressPdfTool';
import { HistoryView } from './components/tools/HistoryView';
import { ImageToPdfTool } from './components/tools/ImageToPdfTool';
import { PdfEditorTool } from './components/tools/PdfEditorTool';
import { PdfToImageTool } from './components/tools/PdfToImageTool';
import { PdfToOfficeTool } from './components/tools/PdfToOfficeTool';
import { TextToPdfTool } from './components/tools/TextToPdfTool';
import { deleteHistoryItem, listHistory } from './lib/db';
import { makeId } from './lib/format';
import type { HistoryRecord, ToastMessage, ToolId } from './types';

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [activeTool, setActiveTool] = useState<ToolId>('overview');
  const [historyItems, setHistoryItems] = useState<HistoryRecord[]>([]);

  const [handoffFile, setHandoffFile] = useState<File | null>(null);
  const [handoffSnapshotId, setHandoffSnapshotId] = useState<string | null>(null);
  const [handoffDraftId, setHandoffDraftId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((type: ToastMessage['type'], title: string, detail?: string) => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, type, title, detail }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const refreshHistory = useCallback(async () => {
    try {
      const list = await listHistory();
      setHistoryItems(list);
    } catch {
      // Ignore storage read errors silently
    }
  }, []);

  useEffect(() => {
    refreshHistory();
  }, [refreshHistory]);

  const handleEditAgain = (item: HistoryRecord) => {
    if (item.textDraftId) {
      setHandoffDraftId(item.textDraftId);
      setActiveTool('text-to-pdf');
      return;
    }
    if (item.editorSnapshotId) {
      setHandoffSnapshotId(item.editorSnapshotId);
      setActiveTool('pdf-editor');
      return;
    }
    if (item.category === 'pdf') {
      const file = new File([item.blob], item.name, { type: item.mimeType, lastModified: item.updatedAt });
      setHandoffFile(file);
      setActiveTool('pdf-editor');
    }
  };

  const handleDeleteHistory = async (id: string) => {
    await deleteHistoryItem(id);
    await refreshHistory();
    notify('info', 'Berkas dihapus permanen dari Riwayat');
  };

  const consumeHandoff = useCallback(() => {
    setHandoffFile(null);
    setHandoffSnapshotId(null);
    setHandoffDraftId(null);
  }, []);

  return (
    <>
      {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}

      <Layout activeTool={activeTool} onSelectTool={setActiveTool} historyCount={historyItems.length}>
        {activeTool === 'overview' && (
          <OverviewHome
            onSelectTool={setActiveTool}
            recentHistory={historyItems}
            onEditAgain={handleEditAgain}
            onDeleteHistory={handleDeleteHistory}
          />
        )}

        {activeTool === 'pdf-to-image' && (
          <PdfToImageTool
            initialFile={handoffFile}
            onConsumeInitial={consumeHandoff}
            onHistoryChanged={refreshHistory}
            onNotify={notify}
          />
        )}

        {activeTool === 'image-to-pdf' && (
          <ImageToPdfTool onHistoryChanged={refreshHistory} onNotify={notify} />
        )}

        {activeTool === 'text-to-pdf' && (
          <TextToPdfTool
            initialDraftId={handoffDraftId}
            onConsumeInitial={consumeHandoff}
            onHistoryChanged={refreshHistory}
            onNotify={notify}
          />
        )}

        {activeTool === 'pdf-to-word' && (
          <PdfToOfficeTool
            mode="word"
            initialFile={handoffFile}
            onConsumeInitial={consumeHandoff}
            onHistoryChanged={refreshHistory}
            onNotify={notify}
          />
        )}

        {activeTool === 'pdf-to-excel' && (
          <PdfToOfficeTool
            mode="excel"
            initialFile={handoffFile}
            onConsumeInitial={consumeHandoff}
            onHistoryChanged={refreshHistory}
            onNotify={notify}
          />
        )}

        {activeTool === 'pdf-to-ppt' && (
          <PdfToOfficeTool
            mode="ppt"
            initialFile={handoffFile}
            onConsumeInitial={consumeHandoff}
            onHistoryChanged={refreshHistory}
            onNotify={notify}
          />
        )}

        {activeTool === 'compress-pdf' && (
          <CompressPdfTool
            initialFile={handoffFile}
            onConsumeInitial={consumeHandoff}
            onHistoryChanged={refreshHistory}
            onNotify={notify}
          />
        )}

        {activeTool === 'compress-office' && (
          <CompressOfficeTool onHistoryChanged={refreshHistory} onNotify={notify} />
        )}

        {activeTool === 'compress-image' && (
          <CompressImageTool onHistoryChanged={refreshHistory} onNotify={notify} />
        )}

        {activeTool === 'pdf-editor' && (
          <PdfEditorTool
            initialFile={handoffFile}
            initialSnapshotId={handoffSnapshotId}
            onConsumeInitial={consumeHandoff}
            onHistoryChanged={refreshHistory}
            onNotify={notify}
          />
        )}

        {activeTool === 'history' && (
          <HistoryView
            items={historyItems}
            onHistoryChanged={refreshHistory}
            onEditAgain={handleEditAgain}
            onNotify={notify}
          />
        )}

        {toasts.length > 0 && (
          <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-[330px] max-w-[calc(100vw-2rem)]">
            {toasts.map((t) => {
              const cls =
                t.type === 'success'
                  ? 'bg-[#081B41] text-white border-[#152E63]'
                  : t.type === 'error'
                    ? 'bg-[#DC2626] text-white border-[#B91C1C]'
                    : 'bg-white text-[#0B1D47] border-[#C2D3F5] shadow-md';
              const Icon = t.type === 'success' ? CheckCircle2 : t.type === 'error' ? XCircle : Info;
              return (
                <div key={t.id} className={`rounded-xl border px-4 py-3 flex items-start gap-2.5 shadow-sm ${cls}`}>
                  <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${t.type === 'success' ? 'text-[#60A5FA]' : ''}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold">{t.title}</p>
                    {t.detail && <p className="mt-0.5 text-[11px] opacity-80">{t.detail}</p>}
                  </div>
                  <button onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))} className="opacity-70 hover:opacity-100">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Layout>
    </>
  );
}
