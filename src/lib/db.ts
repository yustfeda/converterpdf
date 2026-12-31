import type {
  DocCategory,
  EditorSnapshotRecord,
  HistoryRecord,
  SavedTextDraft,
  SignatureRecord,
  ToolId,
} from '../types';
import { detectCategory, makeId } from './format';

const DB_NAME = 'doc_convert_store';
const DB_VERSION = 2;

const STORE_HISTORY = 'documents';
const STORE_SIGNATURES = 'signatures';
const STORE_DRAFTS = 'drafts';
const STORE_SNAPSHOTS = 'editor_snapshots';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        const docs = db.createObjectStore(STORE_HISTORY, { keyPath: 'id' });
        docs.createIndex('createdAt', 'createdAt', { unique: false });
        docs.createIndex('category', 'category', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SIGNATURES)) {
        db.createObjectStore(STORE_SIGNATURES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        db.createObjectStore(STORE_DRAFTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Gagal membuka penyimpanan perangkat.'));
  });
  return dbPromise;
}

function runReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Operasi penyimpanan gagal.'));
  });
}

export async function recordHistoryItem(params: {
  id?: string;
  name: string;
  blob: Blob;
  toolOrigin: string;
  sourceToolId: ToolId;
  category?: DocCategory;
  originalSize?: number;
  note?: string;
  pageCount?: number;
  editorSnapshotId?: string;
  textDraftId?: string;
}): Promise<HistoryRecord> {
  const db = await openDb();
  const now = Date.now();
  const record: HistoryRecord = {
    id: params.id ?? makeId('his'),
    name: params.name,
    mimeType: params.blob.type || 'application/octet-stream',
    category: params.category ?? detectCategory(params.name, params.blob.type),
    size: params.blob.size,
    originalSize: params.originalSize,
    toolOrigin: params.toolOrigin,
    sourceToolId: params.sourceToolId,
    note: params.note,
    blob: params.blob,
    createdAt: now,
    updatedAt: now,
    pageCount: params.pageCount,
    editorSnapshotId: params.editorSnapshotId,
    textDraftId: params.textDraftId,
  };
  const tx = db.transaction(STORE_HISTORY, 'readwrite');
  await runReq(tx.objectStore(STORE_HISTORY).put(record));
  return record;
}

export async function listHistory(): Promise<HistoryRecord[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_HISTORY, 'readonly');
  const rows = await runReq<HistoryRecord[]>(tx.objectStore(STORE_HISTORY).getAll());
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function renameHistoryItem(id: string, newName: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_HISTORY, 'readwrite');
  const store = tx.objectStore(STORE_HISTORY);
  const existing = await runReq<HistoryRecord | undefined>(store.get(id));
  if (!existing) return;
  existing.name = newName.trim() || existing.name;
  existing.updatedAt = Date.now();
  await runReq(store.put(existing));
}

export async function deleteHistoryItem(id: string): Promise<void> {
  const db = await openDb();
  const txRead = db.transaction(STORE_HISTORY, 'readonly');
  const existing = await runReq<HistoryRecord | undefined>(txRead.objectStore(STORE_HISTORY).get(id));
  const txDel = db.transaction([STORE_HISTORY, STORE_SNAPSHOTS, STORE_DRAFTS], 'readwrite');
  await runReq(txDel.objectStore(STORE_HISTORY).delete(id));
  if (existing?.editorSnapshotId) {
    await runReq(txDel.objectStore(STORE_SNAPSHOTS).delete(existing.editorSnapshotId));
  }
  if (existing?.textDraftId) {
    await runReq(txDel.objectStore(STORE_DRAFTS).delete(existing.textDraftId));
  }
}

export async function clearAllHistory(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_HISTORY, STORE_SNAPSHOTS, STORE_DRAFTS], 'readwrite');
  await runReq(tx.objectStore(STORE_HISTORY).clear());
  await runReq(tx.objectStore(STORE_SNAPSHOTS).clear());
  await runReq(tx.objectStore(STORE_DRAFTS).clear());
}

export async function saveEditorSnapshot(snapshot: EditorSnapshotRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
  await runReq(tx.objectStore(STORE_SNAPSHOTS).put({ ...snapshot, updatedAt: Date.now() }));
}

export async function getEditorSnapshot(id: string): Promise<EditorSnapshotRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
  return runReq<EditorSnapshotRecord | undefined>(tx.objectStore(STORE_SNAPSHOTS).get(id));
}

export async function saveSignature(label: string, dataUrl: string): Promise<SignatureRecord> {
  const db = await openDb();
  const rec: SignatureRecord = {
    id: makeId('sig'),
    label: label.trim() || 'Tanda Tangan',
    dataUrl,
    createdAt: Date.now(),
  };
  const tx = db.transaction(STORE_SIGNATURES, 'readwrite');
  await runReq(tx.objectStore(STORE_SIGNATURES).put(rec));
  return rec;
}

export async function listSignatures(): Promise<SignatureRecord[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_SIGNATURES, 'readonly');
  const rows = await runReq<SignatureRecord[]>(tx.objectStore(STORE_SIGNATURES).getAll());
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteSignature(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_SIGNATURES, 'readwrite');
  await runReq(tx.objectStore(STORE_SIGNATURES).delete(id));
}

export async function saveTextDraft(draft: SavedTextDraft): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_DRAFTS, 'readwrite');
  await runReq(tx.objectStore(STORE_DRAFTS).put({ ...draft, updatedAt: Date.now() }));
}

export async function getTextDraft(id: string): Promise<SavedTextDraft | undefined> {
  const db = await openDb();
  const tx = db.transaction(STORE_DRAFTS, 'readonly');
  return runReq<SavedTextDraft | undefined>(tx.objectStore(STORE_DRAFTS).get(id));
}

export async function listTextDrafts(): Promise<SavedTextDraft[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_DRAFTS, 'readonly');
  const rows = await runReq<SavedTextDraft[]>(tx.objectStore(STORE_DRAFTS).getAll());
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteTextDraft(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_DRAFTS, 'readwrite');
  await runReq(tx.objectStore(STORE_DRAFTS).delete(id));
}
