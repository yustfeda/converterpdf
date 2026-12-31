import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Circle,
  Copy,
  Download,
  FileEdit,
  FilePlus2,
  Highlighter,
  ImagePlus,
  Italic,
  Loader2,
  Minus,
  MousePointer2,
  PenLine,
  PenTool,
  Redo2,
  RotateCw,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getEditorSnapshot, recordHistoryItem, saveEditorSnapshot } from '../../lib/db';
import { downloadBlob, formatBytes, makeId, stripExtension } from '../../lib/format';
import { exportEditedPdf, isReplacementModified } from '../../lib/pdfEditorExport';
import { disposePdfDocument, extractEditableTextItems, loadPdfDocument, renderPdfPageToCanvas } from '../../lib/pdfEngine';
import type {
  AnnotationType,
  EditorPageState,
  ExtractedPdfTextItem,
  PageNumberConfig,
  PdfAnnotation,
  PdfFontFamily,
  WatermarkConfig,
} from '../../types';
import { FileDropzone } from '../FileDropzone';
import { SignatureModal } from '../SignatureModal';

type EditorToolMode = 'edit-text' | 'select' | AnnotationType;

interface PdfEditorToolProps {
  initialFile?: File | null;
  initialSnapshotId?: string | null;
  onConsumeInitial?: () => void;
  onHistoryChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const COLOR_SWATCHES = ['#06142E', '#0057FF', '#DC2626', '#059669', '#D97706', '#475569', '#FFFFFF'];

const TOOL_BUTTONS: Array<{ id: EditorToolMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'edit-text', label: 'Edit Teks', icon: FileEdit },
  { id: 'select', label: 'Pilih', icon: MousePointer2 },
  { id: 'text', label: 'Tambah Teks', icon: Type },
  { id: 'highlight', label: 'Sorot', icon: Highlighter },
  { id: 'rect', label: 'Kotak', icon: Square },
  { id: 'circle', label: 'Lingkaran', icon: Circle },
  { id: 'line', label: 'Garis', icon: Minus },
  { id: 'draw', label: 'Pena', icon: PenLine },
  { id: 'note', label: 'Catatan', icon: StickyNote },
];

export function PdfEditorTool({
  initialFile,
  initialSnapshotId,
  onConsumeInitial,
  onHistoryChanged,
  onNotify,
}: PdfEditorToolProps) {
  const [snapshotId, setSnapshotId] = useState<string>(() => makeId('snap'));
  const [docTitle, setDocTitle] = useState('dokumen-editor.pdf');
  const [sourceBuffers, setSourceBuffers] = useState<Record<string, ArrayBuffer>>({});
  const [pages, setPages] = useState<EditorPageState[]>([]);
  const [history, setHistory] = useState<EditorPageState[][]>([]);
  const [future, setFuture] = useState<EditorPageState[][]>([]);

  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<EditorToolMode>('edit-text');
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);

  const [brushColor, setBrushColor] = useState('#06142E');
  const [fontFamily, setFontFamily] = useState<PdfFontFamily>('helvetica');
  const [strokeWidth, setStrokeWidth] = useState(2.5);
  const [fontSize, setFontSize] = useState(12);
  const [zoom, setZoom] = useState(1);

  const [watermark, setWatermark] = useState<WatermarkConfig>({
    enabled: false,
    text: 'RAHASIA',
    opacity: 0.16,
    fontSize: 54,
    angle: 45,
    color: '#0057FF',
  });
  const [pageNumbers, setPageNumbers] = useState<PageNumberConfig>({
    enabled: false,
    position: 'bottom-center',
    format: 'of',
    startAt: 1,
    fontSize: 10,
  });

  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'item' | 'watermark' | 'nomor'>('item');

  const stageRef = useRef<HTMLDivElement>(null);
  const drawDraft = useRef<{
    type: AnnotationType;
    startX: number;
    startY: number;
    points?: Array<{ x: number; y: number }>;
    dragAnnId?: string;
    dragOffsetX?: number;
    dragOffsetY?: number;
  } | null>(null);
  const [liveShape, setLiveShape] = useState<PdfAnnotation | null>(null);

  const commitPages = (next: EditorPageState[]) => {
    setHistory((h) => [...h.slice(-24), pages]);
    setFuture([]);
    setPages(next);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [pages, ...f.slice(0, 24)]);
    setPages(prev);
    if (prev.length && !prev.some((p) => p.id === activePageId)) {
      setActivePageId(prev[0].id);
    }
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h.slice(-24), pages]);
    setPages(next);
  };

  const appendPdfFile = async (file: File, replace = false) => {
    setLoadingPdf(true);
    try {
      const buf = await file.arrayBuffer();
      const sourceKey = makeId('src');
      const doc = await loadPdfDocument(buf);
      const newPages: EditorPageState[] = [];

      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const vp = page.getViewport({ scale: 1 });
        const canvas = await renderPdfPageToCanvas(doc, p, { scale: 1.5 });
        const previewUrl = canvas.toDataURL('image/jpeg', 0.88);
        const textItems = await extractEditableTextItems(doc, p, canvas);
        newPages.push({
          id: makeId('pg'),
          sourceKey,
          sourcePageIndex: p - 1,
          rotation: 0,
          width: vp.width,
          height: vp.height,
          previewUrl,
          annotations: [],
          textItems,
        });
      }
      await disposePdfDocument(doc);

      setSourceBuffers((prev) => (replace ? { [sourceKey]: buf } : { ...prev, [sourceKey]: buf }));
      if (replace) {
        setSnapshotId(makeId('snap'));
        setDocTitle(`${stripExtension(file.name)}_edit.pdf`);
        setPages(newPages);
        setHistory([]);
        setFuture([]);
        setActivePageId(newPages[0]?.id ?? null);
        setSelectedAnnId(null);
        const totalTexts = newPages.reduce((s, pg) => s + pg.textItems.length, 0);
        if (totalTexts > 0) {
          onNotify('success', 'Teks PDF siap diedit', `${totalTexts} blok teks terdeteksi. Klik langsung teks mana saja pada halaman untuk mengeditnya.`);
        }
      } else {
        commitPages([...pages, ...newPages]);
        onNotify('success', `${newPages.length} halaman digabungkan dari ${file.name}`);
      }
    } catch (err) {
      onNotify('error', 'Gagal membuka PDF', err instanceof Error ? err.message : 'Pastikan berkas PDF valid.');
    } finally {
      setLoadingPdf(false);
    }
  };

  useEffect(() => {
    if (initialSnapshotId) {
      setLoadingPdf(true);
      getEditorSnapshot(initialSnapshotId)
        .then((snap) => {
          if (!snap) return;
          setSnapshotId(snap.id);
          setDocTitle(snap.title);
          setSourceBuffers(snap.sourceBuffers);
          setPages(snap.pages);
          setWatermark(snap.watermark);
          setPageNumbers(snap.pageNumbers);
          setActivePageId(snap.pages[0]?.id ?? null);
          setHistory([]);
          setFuture([]);
          setSelectedAnnId(null);
        })
        .finally(() => {
          setLoadingPdf(false);
          onConsumeInitial?.();
        });
      return;
    }
    if (initialFile) {
      appendPdfFile(initialFile, true);
      onConsumeInitial?.();
    }
  }, [initialFile, initialSnapshotId]);

  const createBlankDocument = () => {
    const blank: EditorPageState = {
      id: makeId('pg'),
      sourceKey: null,
      sourcePageIndex: 0,
      rotation: 0,
      width: 595.28,
      height: 841.89,
      previewUrl: null,
      annotations: [],
      textItems: [],
    };
    setSnapshotId(makeId('snap'));
    setSourceBuffers({});
    setDocTitle('dokumen-baru.pdf');
    setPages([blank]);
    setActivePageId(blank.id);
    setHistory([]);
    setFuture([]);
    setSelectedAnnId(null);
    setActiveTool('text');
  };

  const addBlankPage = () => {
    const blank: EditorPageState = {
      id: makeId('pg'),
      sourceKey: null,
      sourcePageIndex: 0,
      rotation: 0,
      width: 595.28,
      height: 841.89,
      previewUrl: null,
      annotations: [],
      textItems: [],
    };
    commitPages([...pages, blank]);
    setActivePageId(blank.id);
  };

  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0] ?? null;
  const selectedAnn = activePage?.annotations.find((a) => a.id === selectedAnnId) ?? null;

  const updateActivePageAnnotations = (updater: (anns: PdfAnnotation[]) => PdfAnnotation[]) => {
    if (!activePage) return;
    const next = pages.map((p) => (p.id === activePage.id ? { ...p, annotations: updater(p.annotations) } : p));
    commitPages(next);
  };

  const updateSelectedAnn = (patch: Partial<PdfAnnotation>) => {
    if (!selectedAnnId) return;
    updateActivePageAnnotations((anns) => anns.map((a) => (a.id === selectedAnnId ? { ...a, ...patch } : a)));
  };

  const deleteSelectedAnn = () => {
    if (!selectedAnnId) return;
    updateActivePageAnnotations((anns) => anns.filter((a) => a.id !== selectedAnnId));
    setSelectedAnnId(null);
  };

  /** Turn an extracted original PDF text block into a position-locked editable replacement annotation */
  const startEditingExistingText = (item: ExtractedPdfTextItem) => {
    if (!activePage) return;
    // Match exact item ID first (fallback to very tight coordinate check for older snapshots)
    const existing = activePage.annotations.find(
      (a) =>
        a.isReplacement &&
        (a.textItemId === item.id ||
          (a.origX !== undefined && a.origY !== undefined
            ? Math.abs(a.origX - item.x) < 0.002 && Math.abs(a.origY - item.y) < 0.002
            : Math.abs(a.x - item.x) < 0.002 && Math.abs(a.y - item.y) < 0.002))
    );
    if (existing) {
      setSelectedAnnId(existing.id);
      setInspectorTab('item');
      return;
    }
    const inkColor = item.textColor || '#111827';
    const bgColor = item.bgColor || '#FFFFFF';
    const replacement: PdfAnnotation = {
      id: makeId('ann'),
      type: 'text',
      textItemId: item.id,
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
      text: item.text,
      originalText: item.text,
      isReplacement: true,
      color: inkColor,
      fillColor: bgColor,
      transparentBg: false,
      fontFamily: item.fontFamily,
      fontSize: item.fontSize,
      bold: item.bold,
      italic: item.italic,
      align: 'left',
      opacity: 1,
      origX: item.x,
      origY: item.y,
      origXPt: item.xPt,
      origBaselineYPt: item.baselineYPt,
      origWidthPt: item.widthPt,
      origHeightPt: item.heightPt,
      origFontSize: item.fontSize,
      origFontFamily: item.fontFamily,
      origBold: item.bold,
      origItalic: item.italic,
      origColor: inkColor,
      origAlign: 'left',
      origFontName: item.fontName,
    };
    updateActivePageAnnotations((anns) => [...anns, replacement]);
    setSelectedAnnId(replacement.id);
    setInspectorTab('item');
  };

  const movePage = (idx: number, delta: number) => {
    const t = idx + delta;
    if (t < 0 || t >= pages.length) return;
    const next = [...pages];
    const [item] = next.splice(idx, 1);
    next.splice(t, 0, item);
    commitPages(next);
  };

  const rotatePage = (id: string) => {
    commitPages(pages.map((p) => (p.id === id ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));
  };

  const duplicatePage = (idx: number) => {
    const src = pages[idx];
    const copy: EditorPageState = {
      ...src,
      id: makeId('pg'),
      annotations: src.annotations.map((a) => ({ ...a, id: makeId('ann') })),
    };
    const next = [...pages];
    next.splice(idx + 1, 0, copy);
    commitPages(next);
    setActivePageId(copy.id);
  };

  const deletePage = (id: string) => {
    if (pages.length <= 1) {
      onNotify('info', 'Minimal 1 halaman', 'Dokumen harus memiliki setidaknya satu halaman.');
      return;
    }
    const next = pages.filter((p) => p.id !== id);
    commitPages(next);
    if (activePageId === id) setActivePageId(next[0]?.id ?? null);
  };

  const getNormalizedPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleStageDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePage) return;
    const p = getNormalizedPoint(e);

    if (activeTool === 'select' || activeTool === 'edit-text') {
      setSelectedAnnId(null);
      return;
    }

    if (activeTool === 'text') {
      const ann: PdfAnnotation = {
        id: makeId('ann'),
        type: 'text',
        x: Math.min(0.75, p.x),
        y: Math.min(0.92, p.y),
        width: 0.3,
        height: 0.05,
        text: 'Teks baru',
        color: brushColor,
        fontFamily,
        fontSize,
        bold: false,
        italic: false,
        align: 'left',
        transparentBg: true,
        opacity: 1,
      };
      updateActivePageAnnotations((anns) => [...anns, ann]);
      setSelectedAnnId(ann.id);
      setActiveTool('select');
      setInspectorTab('item');
      return;
    }

    if (activeTool === 'note') {
      const ann: PdfAnnotation = {
        id: makeId('ann'),
        type: 'note',
        x: Math.min(0.72, p.x),
        y: Math.min(0.86, p.y),
        width: 0.26,
        height: 0.1,
        text: 'Catatan revisi...',
        color: '#B89A2B',
        opacity: 0.95,
      };
      updateActivePageAnnotations((anns) => [...anns, ann]);
      setSelectedAnnId(ann.id);
      setActiveTool('select');
      setInspectorTab('item');
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    drawDraft.current = {
      type: activeTool,
      startX: p.x,
      startY: p.y,
      points: activeTool === 'draw' ? [p] : undefined,
    };
    setLiveShape({
      id: 'draft',
      type: activeTool,
      x: p.x,
      y: p.y,
      width: 0.001,
      height: 0.001,
      x2: p.x,
      y2: p.y,
      points: activeTool === 'draw' ? [p] : undefined,
      color: activeTool === 'highlight' ? '#FACC15' : brushColor,
      strokeWidth,
      opacity: activeTool === 'highlight' ? 0.35 : 1,
    });
  };

  const handleStageMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const draft = drawDraft.current;
    if (!draft) return;
    const p = getNormalizedPoint(e);

    if (draft.dragAnnId && activePage) {
      const nx = Math.max(0, Math.min(0.95, p.x - (draft.dragOffsetX ?? 0)));
      const ny = Math.max(0, Math.min(0.95, p.y - (draft.dragOffsetY ?? 0)));
      setPages((prev) =>
        prev.map((pg) =>
          pg.id === activePage.id
            ? {
                ...pg,
                annotations: pg.annotations.map((a) => (a.id === draft.dragAnnId ? { ...a, x: nx, y: ny } : a)),
              }
            : pg
        )
      );
      return;
    }

    if (draft.type === 'draw') {
      const pts = [...(draft.points ?? []), p];
      draft.points = pts;
      setLiveShape((s) => (s ? { ...s, points: pts } : null));
    } else if (draft.type === 'line') {
      setLiveShape((s) =>
        s
          ? {
              ...s,
              x2: p.x,
              y2: p.y,
              width: Math.abs(p.x - draft.startX),
              height: Math.abs(p.y - draft.startY),
            }
          : null
      );
    } else {
      const x = Math.min(draft.startX, p.x);
      const y = Math.min(draft.startY, p.y);
      const width = Math.abs(p.x - draft.startX);
      const height = Math.abs(p.y - draft.startY);
      setLiveShape((s) => (s ? { ...s, x, y, width, height } : null));
    }
  };

  const handleStageUp = () => {
    const draft = drawDraft.current;
    if (!draft) return;
    drawDraft.current = null;
    if (draft.dragAnnId) return;

    if (liveShape && (liveShape.width > 0.01 || liveShape.height > 0.01 || (liveShape.points?.length ?? 0) > 2)) {
      const committed: PdfAnnotation = { ...liveShape, id: makeId('ann') };
      updateActivePageAnnotations((anns) => [...anns, committed]);
      setSelectedAnnId(committed.id);
    }
    setLiveShape(null);
  };

  const addImageAnnotation = (dataUrl: string) => {
    if (!activePage) return;
    const ann: PdfAnnotation = {
      id: makeId('ann'),
      type: 'image',
      x: 0.3,
      y: 0.35,
      width: 0.28,
      height: 0.12,
      color: brushColor,
      opacity: 1,
      imageDataUrl: dataUrl,
    };
    updateActivePageAnnotations((anns) => [...anns, ann]);
    setSelectedAnnId(ann.id);
    setActiveTool('select');
    setInspectorTab('item');
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => addImageAnnotation(String(reader.result));
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDownloadAndRecord = async () => {
    if (pages.length === 0) return;
    setExporting(true);
    try {
      const blob = await exportEditedPdf({
        pages,
        sourceBuffers,
        watermark,
        pageNumbers,
        title: docTitle,
      });
      const outName = docTitle.trim().endsWith('.pdf') ? docTitle.trim() : `${docTitle.trim() || 'dokumen-edit'}.pdf`;

      // Silently save snapshot & result to History so user can re-edit anytime
      await saveEditorSnapshot({
        id: snapshotId,
        title: outName,
        pages,
        sourceBuffers,
        watermark,
        pageNumbers,
        updatedAt: Date.now(),
      });
      await recordHistoryItem({
        id: `his_${snapshotId}`,
        name: outName,
        blob,
        toolOrigin: 'Editor PDF',
        sourceToolId: 'pdf-editor',
        category: 'pdf',
        pageCount: pages.length,
        editorSnapshotId: snapshotId,
      });
      onHistoryChanged();

      downloadBlob(blob, outName);
      onNotify('success', 'PDF berhasil diunduh', `${outName} (${formatBytes(blob.size)}) juga tersimpan di Riwayat.`);
    } catch (err) {
      onNotify('error', 'Ekspor PDF gagal', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setExporting(false);
    }
  };

  const previewFontStack = (fam?: PdfFontFamily) =>
    fam === 'times'
      ? '"Times New Roman", Times, Georgia, serif'
      : fam === 'courier'
        ? '"Courier New", Courier, monospace'
        : '"Helvetica Neue", Helvetica, Arial, sans-serif';

  const renderAnnotationOverlay = (ann: PdfAnnotation, isLive = false) => {
    const isSel = selectedAnnId === ann.id && !isLive;
    const isDirtyReplacement = ann.isReplacement ? isReplacementModified(ann) : false;
    // Lock original replacement text position during 'edit-text' so clicking NEVER shifts text order/position!
    const canDrag = !isLive && (activeTool === 'select' || (activeTool === 'edit-text' && !ann.isReplacement));

    const startDrag = (e: React.PointerEvent) => {
      if (isLive) return;
      e.stopPropagation();
      setSelectedAnnId(ann.id);
      setInspectorTab('item');
      if (!canDrag) return;
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return;
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      drawDraft.current = {
        type: ann.type,
        startX: ann.x,
        startY: ann.y,
        dragAnnId: ann.id,
        dragOffsetX: px - ann.x,
        dragOffsetY: py - ann.y,
      };
    };

    if (ann.type === 'line') {
      const x1 = ann.x * 100;
      const y1 = ann.y * 100;
      const x2 = (ann.x2 ?? ann.x + ann.width) * 100;
      const y2 = (ann.y2 ?? ann.y + ann.height) * 100;
      return (
        <svg key={ann.id} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={ann.color} strokeWidth={(ann.strokeWidth ?? 2) * 0.3} strokeLinecap="round" opacity={ann.opacity ?? 1} />
        </svg>
      );
    }

    if (ann.type === 'draw' && ann.points && ann.points.length > 1) {
      const d = ann.points.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x * 100} ${pt.y * 100}`).join(' ');
      return (
        <svg key={ann.id} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
          <path d={d} fill="none" stroke={ann.color} strokeWidth={(ann.strokeWidth ?? 2) * 0.3} strokeLinecap="round" strokeLinejoin="round" opacity={ann.opacity ?? 1} />
        </svg>
      );
    }

    const pagePtWidth = activePage ? (activePage.rotation % 180 === 0 ? activePage.width : activePage.height) : 595.28;
    const visualScale = (520 * zoom) / pagePtWidth;

    // For replacement text: keep original box tightly masked ONLY when actually modified!
    if (ann.isReplacement && ann.type === 'text') {
      const maskX = ann.origX ?? ann.x;
      const maskY = ann.origY ?? ann.y;
      const maskW = ann.origWidthPt !== undefined ? ann.origWidthPt / pagePtWidth : ann.width;
      const pagePtHeight = activePage ? (activePage.rotation % 180 === 0 ? activePage.height : activePage.width) : 841.89;
      const maskH = ann.origHeightPt !== undefined ? ann.origHeightPt / pagePtHeight : ann.height;

      return (
        <React.Fragment key={ann.id}>
          {isDirtyReplacement && !ann.transparentBg && (
            <div
              className="absolute pointer-events-none z-[8]"
              style={{
                left: `${maskX * 100}%`,
                top: `${maskY * 100}%`,
                width: `${Math.max(0.6, maskW * 100 + 0.15)}%`,
                height: `${Math.max(0.8, maskH * 100 + 0.15)}%`,
                backgroundColor: ann.fillColor || '#FFFFFF',
              }}
            />
          )}
          <div
            style={{
              left: `${ann.x * 100}%`,
              top: `${ann.y * 100}%`,
              minWidth: `${Math.max(1, ann.width * 100)}%`,
              minHeight: `${Math.max(1, ann.height * 100)}%`,
              opacity: ann.opacity ?? 1,
            }}
            onPointerDown={startDrag}
            className={`absolute ${canDrag ? 'cursor-move' : 'cursor-text'} ${
              isSel ? 'outline-2 outline-[#1463FF] outline-offset-[1px] rounded-[2px] z-20' : 'z-10'
            }`}
          >
            {isDirtyReplacement ? (
              <div
                className={`whitespace-pre ${ann.bold ? 'font-bold' : 'font-normal'} ${ann.italic ? 'italic' : ''}`}
                style={{
                  fontFamily: previewFontStack(ann.fontFamily),
                  color: ann.color,
                  fontSize: `${(ann.fontSize ?? ann.origFontSize ?? 12) * visualScale}px`,
                  lineHeight: 1.2,
                  textAlign: ann.align ?? 'left',
                }}
              >
                {ann.text}
              </div>
            ) : (
              /* Unmodified: show exact untouched original PDF glyphs underneath! */
              <div className="w-full h-full bg-[#1463FF]/[0.06]" />
            )}
          </div>
        </React.Fragment>
      );
    }

    const baseStyle: React.CSSProperties = {
      left: `${ann.x * 100}%`,
      top: `${ann.y * 100}%`,
      width: ann.type === 'text' && !ann.fillColor ? 'auto' : `${Math.max(2, ann.width * 100)}%`,
      height: ann.type === 'text' && !ann.fillColor ? 'auto' : `${Math.max(2, ann.height * 100)}%`,
      opacity: ann.opacity ?? 1,
    };

    return (
      <div
        key={ann.id}
        style={baseStyle}
        onPointerDown={startDrag}
        className={`absolute ${canDrag ? 'cursor-move' : 'pointer-events-none'} ${
          isSel ? 'outline-2 outline-[#1463FF] outline-offset-1 z-20' : 'z-10'
        }`}
      >
        {ann.type === 'text' && (
          <div
            className={`whitespace-pre-wrap w-full h-full ${ann.bold ? 'font-bold' : 'font-normal'} ${ann.italic ? 'italic' : ''}`}
            style={{
              fontFamily: previewFontStack(ann.fontFamily),
              color: ann.color,
              fontSize: `${(ann.fontSize ?? 12) * visualScale}px`,
              lineHeight: 1.2,
              textAlign: ann.align ?? 'left',
              backgroundColor: ann.transparentBg ? 'transparent' : (ann.fillColor || 'transparent'),
            }}
          >
            {ann.text}
          </div>
        )}
        {ann.type === 'highlight' && (
          <div className="w-full h-full" style={{ backgroundColor: ann.color }} />
        )}
        {ann.type === 'rect' && (
          <div className="w-full h-full" style={{ border: `${ann.strokeWidth ?? 2}px solid ${ann.color}` }} />
        )}
        {ann.type === 'circle' && (
          <div className="w-full h-full rounded-full" style={{ border: `${ann.strokeWidth ?? 2}px solid ${ann.color}` }} />
        )}
        {ann.type === 'note' && (
          <div className="w-full h-full bg-[#FEF3C7] border border-[#D97706] p-1.5 text-[11px] font-medium text-[#78350F] rounded-sm overflow-hidden whitespace-pre-wrap">
            {ann.text}
          </div>
        )}
        {ann.type === 'image' && ann.imageDataUrl && (
          <img src={ann.imageDataUrl} alt="Anotasi gambar" className="w-full h-full object-contain pointer-events-none" />
        )}
      </div>
    );
  };

  if (pages.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1D47]">Editor PDF</h1>
          <p className="mt-1 text-sm text-[#6C7FA6]">
            Edit langsung teks yang ada di dalam PDF, ubah font dan warnanya, tambah tanda tangan, coretan, watermark, serta kelola halaman.
          </p>
        </div>

        {loadingPdf ? (
          <div className="bg-white border border-[#DCE6FA] rounded-xl p-14 text-center">
            <Loader2 className="w-7 h-7 animate-spin text-[#1463FF] mx-auto mb-3" />
            <p className="text-sm font-medium text-[#0B1D47]">Membaca halaman dan blok teks PDF...</p>
          </div>
        ) : (
          <div className="space-y-4">
            <FileDropzone
              accept="application/pdf,.pdf"
              label="Unggah PDF untuk mulai mengedit"
              hint="Teks bawaan PDF akan terdeteksi otomatis agar bisa langsung Anda klik dan ubah."
              onFilesSelected={(files) => appendPdfFile(files[0], true)}
            />
            <div className="text-center">
              <button
                onClick={createBlankDocument}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B1D47] bg-white border border-[#DCE6FA] hover:bg-[#F0F5FF] rounded-lg"
              >
                <FilePlus2 className="w-4 h-4 text-[#1463FF]" />
                Mulai dari halaman A4 kosong
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Top Action Bar */}
      <div className="bg-white border border-[#DCE6FA] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <input
            type="text"
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            className="px-3 py-1.5 text-sm font-semibold text-[#0B1D47] bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg min-w-0 max-w-xs w-full focus:outline-none focus:border-[#1463FF]"
          />
          <button
            onClick={handleUndo}
            disabled={history.length === 0}
            className="p-2 rounded-lg bg-[#F0F5FF] hover:bg-[#DCE6FA] disabled:opacity-35 text-[#0B1D47]"
            title="Urungkan (Undo)"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleRedo}
            disabled={future.length === 0}
            className="p-2 rounded-lg bg-[#F0F5FF] hover:bg-[#DCE6FA] disabled:opacity-35 text-[#0B1D47]"
            title="Ulangi (Redo)"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center border border-[#DCE6FA] rounded-lg overflow-hidden bg-white">
            <button onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))} className="p-1.5 hover:bg-[#F0F5FF]" title="Perkecil">
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-xs font-mono tabular-nums">{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom((z) => Math.min(1.75, z + 0.15))} className="p-1.5 hover:bg-[#F0F5FF]" title="Perbesar">
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            onClick={handleDownloadAndRecord}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] rounded-lg transition-colors whitespace-nowrap"
          >
            {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Unduh PDF
          </button>
        </div>
      </div>

      {/* Scrollable Horizontal Tool Palette for Mobile & Desktop */}
      <div className="bg-white border border-[#DCE6FA] rounded-xl p-2 flex items-center gap-1.5 overflow-x-auto">
        {TOOL_BUTTONS.map((btn) => {
          const Icon = btn.icon;
          const active = activeTool === btn.id;
          return (
            <button
              key={btn.id}
              onClick={() => setActiveTool(btn.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                active ? 'bg-[#1463FF] text-white' : 'text-[#2A3E6B] hover:bg-[#F0F5FF]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {btn.label}
            </button>
          );
        })}

        <span className="h-5 w-px bg-[#DCE6FA] mx-1 shrink-0" />

        <button
          onClick={() => setSigModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg text-[#2A3E6B] hover:bg-[#F0F5FF] whitespace-nowrap shrink-0"
        >
          <PenTool className="w-3.5 h-3.5 text-[#1463FF]" />
          Tanda Tangan
        </button>

        <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg text-[#2A3E6B] hover:bg-[#F0F5FF] cursor-pointer whitespace-nowrap shrink-0">
          <ImagePlus className="w-3.5 h-3.5 text-[#1463FF]" />
          Gambar
          <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={handleImageUpload} />
        </label>
      </div>

      {/* Main 3-Column Editor Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Page Thumbnails Rail */}
        <div className="lg:col-span-2 bg-white border border-[#DCE6FA] rounded-xl p-2.5 space-y-2.5 max-h-[720px] overflow-y-auto">
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
            <button
              onClick={addBlankPage}
              className="w-full py-1.5 px-2 text-xs font-semibold text-[#0B1D47] bg-[#F0F5FF] hover:bg-[#DCE6FA] rounded-lg flex items-center justify-center gap-1"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-[#1463FF]" />
              Hal Kosong
            </button>
            <label className="w-full py-1.5 px-2 text-xs font-semibold text-[#1463FF] bg-[#EBF2FF] hover:bg-[#DCE8FF] rounded-lg flex items-center justify-center gap-1 cursor-pointer">
              + Gabung PDF
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) appendPdfFile(f, false);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0">
            {pages.map((p, idx) => (
              <div
                key={p.id}
                onClick={() => {
                  setActivePageId(p.id);
                  setSelectedAnnId(null);
                }}
                className={`p-2 rounded-lg border cursor-pointer transition-colors shrink-0 w-32 lg:w-auto ${
                  activePage?.id === p.id ? 'border-[#1463FF] bg-[#EBF2FF]' : 'border-[#DCE6FA] hover:bg-[#F0F5FF]'
                }`}
              >
                <div className="h-24 bg-white border border-[#DCE6FA] rounded flex items-center justify-center overflow-hidden">
                  {p.previewUrl ? (
                    <img
                      src={p.previewUrl}
                      alt={`Halaman ${idx + 1}`}
                      style={{ transform: `rotate(${p.rotation}deg)` }}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] text-[#6C7FA6]">Kosong</span>
                  )}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono text-[#0B1D47]">
                  <span>Hal {idx + 1}</span>
                  {p.annotations.length > 0 && <span className="text-[#1463FF]">{p.annotations.length}</span>}
                </div>
                <div className="mt-1 flex items-center justify-between gap-0.5" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => movePage(idx, -1)} disabled={idx === 0} className="p-1 hover:bg-white rounded disabled:opacity-30" title="Naik">
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button onClick={() => movePage(idx, 1)} disabled={idx === pages.length - 1} className="p-1 hover:bg-white rounded disabled:opacity-30" title="Turun">
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button onClick={() => rotatePage(p.id)} className="p-1 hover:bg-white rounded" title="Putar 90°">
                    <RotateCw className="w-3 h-3" />
                  </button>
                  <button onClick={() => duplicatePage(idx)} className="p-1 hover:bg-white rounded" title="Duplikat">
                    <Copy className="w-3 h-3" />
                  </button>
                  <button onClick={() => deletePage(p.id)} className="p-1 hover:bg-[#FEE2E2] text-[#DC2626] rounded" title="Hapus">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Center Interactive PDF Canvas */}
        <div className="lg:col-span-7 bg-[#DCE6FA]/75 border border-[#C2D3F5] rounded-xl p-3 sm:p-5 overflow-auto min-h-[540px] max-h-[720px] flex justify-center items-start">
          {activePage && (
            <div
              ref={stageRef}
              onPointerDown={handleStageDown}
              onPointerMove={handleStageMove}
              onPointerUp={handleStageUp}
              style={{
                width: `${Math.round(520 * zoom)}px`,
                aspectRatio: `${activePage.rotation % 180 === 0 ? activePage.width : activePage.height} / ${activePage.rotation % 180 === 0 ? activePage.height : activePage.width}`,
              }}
              className={`relative bg-white shadow-sm border border-[#C2D3F5] shrink-0 overflow-hidden select-none touch-none ${
                activeTool === 'select' || activeTool === 'edit-text' ? 'cursor-default' : 'cursor-crosshair'
              }`}
            >
              {activePage.previewUrl && (
                <img
                  src={activePage.previewUrl}
                  alt="Kanvas PDF"
                  draggable={false}
                  style={{ transform: `rotate(${activePage.rotation}deg)` }}
                  className="w-full h-full object-contain pointer-events-none"
                />
              )}

              {/* Clickable Original PDF Text Layer (active in 'edit-text' mode) */}
              {activeTool === 'edit-text' && activePage.rotation === 0 && activePage.textItems.map((item) => {
                const alreadyEdited = activePage.annotations.some(
                  (a) =>
                    a.isReplacement &&
                    (a.textItemId === item.id ||
                      (a.origX !== undefined && a.origY !== undefined
                        ? Math.abs(a.origX - item.x) < 0.002 && Math.abs(a.origY - item.y) < 0.002
                        : Math.abs(a.x - item.x) < 0.002 && Math.abs(a.y - item.y) < 0.002))
                );
                if (alreadyEdited) return null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      startEditingExistingText(item);
                    }}
                    style={{
                      left: `${item.x * 100}%`,
                      top: `${item.y * 100}%`,
                      width: `${Math.max(1.2, item.width * 100)}%`,
                      height: `${Math.max(1.1, item.height * 100)}%`,
                    }}
                    className="absolute border border-dashed border-[#1463FF]/35 hover:border-[#1463FF] hover:bg-[#1463FF]/10 rounded-[1px] cursor-text transition-colors z-[5]"
                    title={`Klik untuk edit: "${item.text}"`}
                  />
                );
              })}

              {/* Watermark */}
              {watermark.enabled && watermark.text.trim() && (
                <div
                  className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden"
                  style={{ opacity: watermark.opacity }}
                >
                  <span
                    className="font-bold whitespace-nowrap"
                    style={{
                      color: watermark.color,
                      fontSize: `${watermark.fontSize * zoom * 0.72}px`,
                      transform: `rotate(-${watermark.angle}deg)`,
                    }}
                  >
                    {watermark.text}
                  </span>
                </div>
              )}

              {activePage.annotations.map((ann) => renderAnnotationOverlay(ann, false))}
              {liveShape && renderAnnotationOverlay(liveShape, true)}

              {pageNumbers.enabled && (
                <div
                  className={`absolute pointer-events-none text-[10px] font-mono text-[#4B5F8A] px-3 py-1.5 ${
                    pageNumbers.position === 'bottom-center'
                      ? 'bottom-1 left-1/2 -translate-x-1/2'
                      : pageNumbers.position === 'bottom-right'
                        ? 'bottom-1 right-1'
                        : pageNumbers.position === 'bottom-left'
                          ? 'bottom-1 left-1'
                          : 'top-1 right-1'
                  }`}
                >
                  {(() => {
                    const idx = pages.findIndex((x) => x.id === activePage.id);
                    const n = pageNumbers.startAt + Math.max(0, idx);
                    const t = pageNumbers.startAt + pages.length - 1;
                    return pageNumbers.format === 'of'
                      ? `${n} / ${t}`
                      : pageNumbers.format === 'hal'
                        ? `Halaman ${n} dari ${t}`
                        : `${n}`;
                  })()}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Typography & Properties Inspector */}
        <div className="lg:col-span-3 bg-white border border-[#DCE6FA] rounded-xl overflow-hidden">
          <div className="grid grid-cols-3 border-b border-[#DCE6FA] bg-[#F0F5FF] text-xs font-semibold">
            {([
              ['item', 'Teks / Item'],
              ['watermark', 'Watermark'],
              ['nomor', 'No. Hal'],
            ] as const).map(([id, lbl]) => (
              <button
                key={id}
                onClick={() => setInspectorTab(id)}
                className={`py-2.5 transition-colors ${inspectorTab === id ? 'bg-white text-[#1463FF] border-b-2 border-[#1463FF]' : 'text-[#6C7FA6]'}`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="p-4 space-y-4">
            {inspectorTab === 'item' && (
              selectedAnn ? (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0B1D47]">
                      {selectedAnn.isReplacement ? 'Edit Teks PDF' : selectedAnn.type === 'text' ? 'Teks Tambahan' : selectedAnn.type}
                    </span>
                    <button
                      onClick={deleteSelectedAnn}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] hover:underline"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {selectedAnn.isReplacement ? 'Kembalikan Asli' : 'Hapus'}
                    </button>
                  </div>

                  {(selectedAnn.type === 'text' || selectedAnn.type === 'note') && (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold text-[#4B5F8A]">Isi Teks</label>
                      <textarea
                        rows={3}
                        value={selectedAnn.text ?? ''}
                        onChange={(e) => updateSelectedAnn({ text: e.target.value })}
                        className="w-full px-2.5 py-2 text-xs bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg focus:outline-none focus:border-[#1463FF]"
                      />
                      {selectedAnn.isReplacement && !isReplacementModified(selectedAnn) && (
                        <p className="text-[11px] text-[#4B5F8A] bg-[#F0F5FF] rounded-lg px-2.5 py-1.5">
                          Belum diubah — teks, font, dan posisi asli PDF tetap utuh saat diunduh.
                        </p>
                      )}
                    </div>
                  )}

                  {selectedAnn.type === 'text' && (
                    <>
                      {/* Font family + Bold / Italic */}
                      <div className="grid grid-cols-12 gap-1.5 items-center">
                        <select
                          value={selectedAnn.fontFamily ?? 'helvetica'}
                          onChange={(e) => updateSelectedAnn({ fontFamily: e.target.value as PdfFontFamily })}
                          className="col-span-8 px-2.5 py-1.5 text-xs bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg"
                        >
                          <option value="helvetica">Sans-serif</option>
                          <option value="times">Serif (Times)</option>
                          <option value="courier">Monospace</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => updateSelectedAnn({ bold: !selectedAnn.bold })}
                          className={`col-span-2 p-1.5 rounded-lg border flex justify-center ${
                            selectedAnn.bold ? 'bg-[#1463FF] text-white border-[#1463FF]' : 'bg-white text-[#4B5F8A] border-[#DCE6FA]'
                          }`}
                          title="Tebal"
                        >
                          <Bold className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSelectedAnn({ italic: !selectedAnn.italic })}
                          className={`col-span-2 p-1.5 rounded-lg border flex justify-center ${
                            selectedAnn.italic ? 'bg-[#1463FF] text-white border-[#1463FF]' : 'bg-white text-[#4B5F8A] border-[#DCE6FA]'
                          }`}
                          title="Miring"
                        >
                          <Italic className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Align + Size */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex border border-[#DCE6FA] rounded-lg overflow-hidden">
                          {([
                            ['left', AlignLeft],
                            ['center', AlignCenter],
                            ['right', AlignRight],
                          ] as const).map(([al, Icon]) => (
                            <button
                              key={al}
                              onClick={() => updateSelectedAnn({ align: al })}
                              className={`p-1.5 ${selectedAnn.align === al ? 'bg-[#EBF2FF] text-[#1463FF]' : 'bg-white text-[#4B5F8A]'}`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-[#6C7FA6]">Ukuran</span>
                          <input
                            type="number"
                            min={4}
                            max={72}
                            step={0.5}
                            value={selectedAnn.fontSize ?? 12}
                            onChange={(e) => updateSelectedAnn({ fontSize: Math.max(4, Math.min(72, Number(e.target.value) || 12)) })}
                            className="w-16 px-2 py-1 text-xs font-mono bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg"
                          />
                        </div>
                      </div>

                      {/* Text Color Swatches + Custom Color Picker */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-[11px] font-semibold text-[#4B5F8A]">Warna Teks</label>
                          <input
                            type="color"
                            value={selectedAnn.color}
                            onChange={(e) => updateSelectedAnn({ color: e.target.value })}
                            className="w-6 h-5 rounded cursor-pointer border border-[#DCE6FA]"
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {COLOR_SWATCHES.map((c) => (
                            <button
                              key={c}
                              onClick={() => updateSelectedAnn({ color: c })}
                              className={`w-6 h-6 rounded-full border-2 ${selectedAnn.color.toLowerCase() === c.toLowerCase() ? 'border-[#1463FF] scale-110' : 'border-[#C2D3F5]'}`}
                              style={{ backgroundColor: c }}
                              aria-label={`Warna teks ${c}`}
                            />
                          ))}
                        </div>
                      </div>

                      {/* Background Cover Color (ideal for replacing PDF text on colored surfaces) */}
                      <div className="pt-2 border-t border-[#E8EFFC] space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-semibold text-[#4B5F8A]">Latar Belakang Teks</label>
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#4B5F8A] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={!!selectedAnn.transparentBg}
                              onChange={(e) => updateSelectedAnn({ transparentBg: e.target.checked })}
                              className="w-3.5 h-3.5 accent-[#1463FF]"
                            />
                            Transparan
                          </label>
                        </div>
                        {!selectedAnn.transparentBg && (
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={selectedAnn.fillColor || '#FFFFFF'}
                              onChange={(e) => updateSelectedAnn({ fillColor: e.target.value })}
                              className="w-8 h-7 rounded cursor-pointer border border-[#DCE6FA]"
                            />
                            <span className="text-xs font-mono text-[#4B5F8A]">
                              {selectedAnn.fillColor || '#FFFFFF'}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Box Width Slider */}
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-[#4B5F8A]">Lebar Kotak</span>
                          <span className="font-mono">{Math.round(selectedAnn.width * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.08}
                          max={0.95}
                          step={0.01}
                          value={selectedAnn.width}
                          onChange={(e) => updateSelectedAnn({ width: Number(e.target.value) })}
                          className="dc-range w-full"
                        />
                      </div>
                    </>
                  )}

                  {selectedAnn.type !== 'text' && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-semibold text-[#4B5F8A]">Warna</label>
                        <input
                          type="color"
                          value={selectedAnn.color}
                          onChange={(e) => updateSelectedAnn({ color: e.target.value })}
                          className="w-6 h-5 rounded cursor-pointer border border-[#DCE6FA]"
                        />
                      </div>
                    </div>
                  )}

                  {selectedAnn.type === 'image' && (
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span>Lebar Gambar</span>
                        <span className="font-mono">{Math.round(selectedAnn.width * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.08}
                        max={0.85}
                        step={0.02}
                        value={selectedAnn.width}
                        onChange={(e) => {
                          const w = Number(e.target.value);
                          const ratio = selectedAnn.height / Math.max(0.01, selectedAnn.width);
                          updateSelectedAnn({ width: w, height: Math.min(0.85, w * ratio) });
                        }}
                        className="dc-range w-full"
                      />
                    </div>
                  )}

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#4B5F8A]">Transparansi</span>
                      <span className="font-mono">{Math.round((selectedAnn.opacity ?? 1) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.15}
                      max={1}
                      step={0.05}
                      value={selectedAnn.opacity ?? 1}
                      onChange={(e) => updateSelectedAnn({ opacity: Number(e.target.value) })}
                      className="dc-range w-full"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5 text-xs text-[#4B5F8A]">
                  <p className="font-bold text-[#0B1D47]">Cara Edit Teks PDF</p>
                  <p className="leading-relaxed">
                    Saat mode <strong>Edit Teks</strong> aktif, klik langsung kotak biru putus-putus pada teks bawaan PDF untuk mengubah isi, jenis font, ukuran, tebal/miring, warna teks, dan warna latar belakangnya.
                  </p>
                  <div className="pt-2 border-t border-[#E8EFFC] space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Warna Alat Baru</label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {COLOR_SWATCHES.slice(0, 6).map((c) => (
                          <button
                            key={c}
                            onClick={() => setBrushColor(c)}
                            className={`w-6 h-6 rounded-full border-2 ${brushColor === c ? 'border-[#1463FF] scale-110' : 'border-[#C2D3F5]'}`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                        <input
                          type="color"
                          value={brushColor}
                          onChange={(e) => setBrushColor(e.target.value)}
                          className="w-6 h-5 rounded cursor-pointer"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Font Teks Baru</label>
                      <select
                        value={fontFamily}
                        onChange={(e) => setFontFamily(e.target.value as PdfFontFamily)}
                        className="w-full px-2.5 py-1.5 text-xs bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg"
                      >
                        <option value="helvetica">Sans-serif</option>
                        <option value="times">Serif (Times)</option>
                        <option value="courier">Monospace</option>
                      </select>
                    </div>
                    <div>
                      <div className="flex justify-between mb-1">
                        <span>Ukuran Teks Baru</span>
                        <span className="font-mono">{fontSize} pt</span>
                      </div>
                      <input type="range" min={8} max={40} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="dc-range w-full" />
                    </div>
                    <div>
                      <div className="flex justify-between mb-1">
                        <span>Ketebalan Garis</span>
                        <span className="font-mono">{strokeWidth} px</span>
                      </div>
                      <input type="range" min={1} max={10} step={0.5} value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} className="dc-range w-full" />
                    </div>
                  </div>
                </div>
              )
            )}

            {inspectorTab === 'watermark' && (
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#0B1D47] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={watermark.enabled}
                    onChange={(e) => setWatermark({ ...watermark, enabled: e.target.checked })}
                    className="w-4 h-4 accent-[#1463FF]"
                  />
                  Aktifkan Watermark
                </label>
                <input
                  type="text"
                  value={watermark.text}
                  onChange={(e) => setWatermark({ ...watermark, text: e.target.value })}
                  placeholder="Teks watermark"
                  className="w-full px-3 py-2 text-xs bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg"
                />
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#4B5F8A]">Warna</span>
                  <input
                    type="color"
                    value={watermark.color}
                    onChange={(e) => setWatermark({ ...watermark, color: e.target.value })}
                    className="w-7 h-6 rounded border border-[#DCE6FA]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span>Ukuran</span>
                    <span className="font-mono">{watermark.fontSize} pt</span>
                  </div>
                  <input type="range" min={24} max={96} value={watermark.fontSize} onChange={(e) => setWatermark({ ...watermark, fontSize: Number(e.target.value) })} className="dc-range w-full" />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span>Transparansi</span>
                    <span className="font-mono">{Math.round(watermark.opacity * 100)}%</span>
                  </div>
                  <input type="range" min={0.05} max={0.5} step={0.02} value={watermark.opacity} onChange={(e) => setWatermark({ ...watermark, opacity: Number(e.target.value) })} className="dc-range w-full" />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span>Sudut Miring</span>
                    <span className="font-mono">{watermark.angle}°</span>
                  </div>
                  <input type="range" min={0} max={90} step={5} value={watermark.angle} onChange={(e) => setWatermark({ ...watermark, angle: Number(e.target.value) })} className="dc-range w-full" />
                </div>
              </div>
            )}

            {inspectorTab === 'nomor' && (
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#0B1D47] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageNumbers.enabled}
                    onChange={(e) => setPageNumbers({ ...pageNumbers, enabled: e.target.checked })}
                    className="w-4 h-4 accent-[#1463FF]"
                  />
                  Tampilkan Nomor Halaman
                </label>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1D47] mb-1">Posisi</label>
                  <select
                    value={pageNumbers.position}
                    onChange={(e) => setPageNumbers({ ...pageNumbers, position: e.target.value as PageNumberConfig['position'] })}
                    className="w-full px-2.5 py-2 text-xs bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg"
                  >
                    <option value="bottom-center">Bawah Tengah</option>
                    <option value="bottom-right">Bawah Kanan</option>
                    <option value="bottom-left">Bawah Kiri</option>
                    <option value="top-right">Atas Kanan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1D47] mb-1">Format</label>
                  <select
                    value={pageNumbers.format}
                    onChange={(e) => setPageNumbers({ ...pageNumbers, format: e.target.value as PageNumberConfig['format'] })}
                    className="w-full px-2.5 py-2 text-xs bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg"
                  >
                    <option value="number">1, 2, 3...</option>
                    <option value="of">1 / N</option>
                    <option value="hal">Halaman 1 dari N</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1D47] mb-1">Mulai dari angka</label>
                  <input
                    type="number"
                    min={1}
                    value={pageNumbers.startAt}
                    onChange={(e) => setPageNumbers({ ...pageNumbers, startAt: Math.max(1, Number(e.target.value) || 1) })}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <SignatureModal
        open={sigModalOpen}
        onClose={() => setSigModalOpen(false)}
        onSelectSignature={(dataUrl) => addImageAnnotation(dataUrl)}
      />
    </div>
  );
}
