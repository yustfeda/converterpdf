export type ToolId =
  | 'overview'
  | 'pdf-to-image'
  | 'image-to-pdf'
  | 'text-to-pdf'
  | 'pdf-to-word'
  | 'pdf-to-excel'
  | 'pdf-to-ppt'
  | 'compress-pdf'
  | 'compress-office'
  | 'compress-image'
  | 'pdf-editor'
  | 'history';

export type DocCategory = 'pdf' | 'word' | 'excel' | 'ppt' | 'image' | 'text' | 'archive';

export interface HistoryRecord {
  id: string;
  name: string;
  mimeType: string;
  category: DocCategory;
  size: number;
  originalSize?: number;
  toolOrigin: string;
  sourceToolId: ToolId;
  note?: string;
  blob: Blob;
  createdAt: number;
  updatedAt: number;
  pageCount?: number;
  /** Optional saved PDF editor snapshot ID so user can continue editing exact layers */
  editorSnapshotId?: string;
  /** Optional saved text draft ID so user can reopen text-to-pdf blocks */
  textDraftId?: string;
}

export interface SignatureRecord {
  id: string;
  label: string;
  dataUrl: string;
  createdAt: number;
}

export interface TextBlock {
  id: string;
  type: 'heading1' | 'heading2' | 'paragraph' | 'bullet' | 'quote' | 'divider';
  content: string;
  align: 'left' | 'center' | 'right' | 'justify';
}

export interface SavedTextDraft {
  id: string;
  title: string;
  blocks: TextBlock[];
  fontFamily: 'helvetica' | 'times' | 'courier';
  fontSize: number;
  pageSize: 'A4' | 'Letter' | 'Legal' | 'F4';
  margin: number;
  headerText: string;
  footerText: string;
  showPageNumbers: boolean;
  updatedAt: number;
}

export type AnnotationType =
  | 'text'
  | 'highlight'
  | 'rect'
  | 'circle'
  | 'line'
  | 'draw'
  | 'note'
  | 'image';

export type PdfFontFamily = 'helvetica' | 'times' | 'courier';

export interface PdfAnnotation {
  id: string;
  type: AnnotationType;
  /** Normalized coordinates (0..1) relative to displayed page width/height */
  x: number;
  y: number;
  width: number;
  height: number;
  /** For line endpoint */
  x2?: number;
  y2?: number;
  /** For freehand path (normalized 0..1 points) */
  points?: Array<{ x: number; y: number }>;
  text?: string;
  color: string;
  /** Background cover color (used when replacing existing PDF text cleanly) */
  fillColor?: string;
  transparentBg?: boolean;
  fontFamily?: PdfFontFamily;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  strokeWidth?: number;
  opacity?: number;
  imageDataUrl?: string;
  /** Marks an annotation created by replacing original extracted PDF text */
  isReplacement?: boolean;
  textItemId?: string;
  originalText?: string;
  /** Exact original PDF coordinates & metrics preserved for pixel-accurate export */
  origX?: number;
  origY?: number;
  origXPt?: number;
  origBaselineYPt?: number;
  origWidthPt?: number;
  origHeightPt?: number;
  origFontSize?: number;
  origFontFamily?: PdfFontFamily;
  origBold?: boolean;
  origItalic?: boolean;
  origColor?: string;
  origAlign?: 'left' | 'center' | 'right';
  /** Raw PDF font name detected when loaded */
  origFontName?: string;
}

export interface ExtractedPdfTextItem {
  id: string;
  text: string;
  /** Normalized coordinates (0..1) top-left based */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Exact PDF user-space metrics (points, bottom-left baseline origin) */
  xPt: number;
  baselineYPt: number;
  widthPt: number;
  heightPt: number;
  fontSize: number; // exact PDF pt float
  fontFamily: PdfFontFamily;
  fontName?: string;
  bold: boolean;
  italic: boolean;
  /** Sampled ink & background hex colors from rendered page */
  textColor?: string;
  bgColor?: string;
}

export interface EditorPageState {
  id: string;
  /** Source PDF buffer key stored in editor memory map; null = blank page */
  sourceKey: string | null;
  sourcePageIndex: number; // 0-based
  rotation: number; // 0, 90, 180, 270
  width: number; // PDF points
  height: number; // PDF points
  previewUrl: string | null;
  annotations: PdfAnnotation[];
  /** Extracted original text runs on this page for click-to-edit */
  textItems: ExtractedPdfTextItem[];
}

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  opacity: number;
  fontSize: number;
  angle: number;
  color: string;
}

export interface PageNumberConfig {
  enabled: boolean;
  position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-right';
  format: 'number' | 'of' | 'hal';
  startAt: number;
  fontSize: number;
}

export interface EditorSnapshotRecord {
  id: string;
  title: string;
  pages: EditorPageState[];
  sourceBuffers: Record<string, ArrayBuffer>;
  watermark: WatermarkConfig;
  pageNumbers: PageNumberConfig;
  updatedAt: number;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}
