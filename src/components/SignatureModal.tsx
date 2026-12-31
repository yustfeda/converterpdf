import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, Trash2, Upload, X } from 'lucide-react';
import { deleteSignature, listSignatures, saveSignature } from '../lib/db';
import type { SignatureRecord } from '../types';

interface SignatureModalProps {
  open: boolean;
  onClose: () => void;
  onSelectSignature: (dataUrl: string) => void;
}

export function SignatureModal({ open, onClose, onSelectSignature }: SignatureModalProps) {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload' | 'saved'>('draw');
  const [saved, setSaved] = useState<SignatureRecord[]>([]);
  const [label, setLabel] = useState('Tanda Tangan Saya');
  const [typedText, setTypedText] = useState('');
  const [inkColor, setInkColor] = useState('#06142E');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  const loadSaved = () => {
    listSignatures().then(setSaved).catch(() => {});
  };

  useEffect(() => {
    if (open) loadSaved();
  }, [open]);

  if (!open) return null;

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    drawing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = getPos(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const p = getPos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };

  const handleUp = () => {
    drawing.current = false;
  };

  const clearCanvas = () => {
    const c = canvasRef.current;
    if (!c) return;
    c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  };

  const useDrawn = async () => {
    const c = canvasRef.current;
    if (!c) return;
    const dataUrl = c.toDataURL('image/png');
    await saveSignature(label, dataUrl);
    onSelectSignature(dataUrl);
    onClose();
  };

  const useTyped = async () => {
    if (!typedText.trim()) return;
    const c = document.createElement('canvas');
    c.width = 520;
    c.height = 160;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = inkColor;
    ctx.font = 'italic 54px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedText.trim(), c.width / 2, c.height / 2);
    const dataUrl = c.toDataURL('image/png');
    await saveSignature(typedText.trim(), dataUrl);
    onSelectSignature(dataUrl);
    onClose();
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result);
      await saveSignature(file.name.replace(/\.[^.]+$/, ''), dataUrl);
      onSelectSignature(dataUrl);
      onClose();
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1D47]/50 backdrop-blur-[1px]">
      <div className="w-full max-w-lg bg-white border border-[#DCE6FA] rounded-xl overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-[#DCE6FA] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PenTool className="w-4 h-4 text-[#1463FF]" />
            <h3 className="text-base font-bold text-[#0B1D47]">Tambahkan Tanda Tangan</h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[#F0F5FF] text-[#6C7FA6]" aria-label="Tutup">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-4 gap-1 p-1 bg-[#F0F5FF] rounded-lg">
            {([
              ['draw', 'Gambar'],
              ['type', 'Ketik'],
              ['upload', 'Unggah'],
              ['saved', `Tersimpan (${saved.length})`],
            ] as const).map(([id, lbl]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`py-2 text-xs font-semibold rounded-md truncate transition-colors ${tab === id ? 'bg-white text-[#1463FF] shadow-xs' : 'text-[#4B5F8A]'}`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {tab === 'draw' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Nama tanda tangan"
                  className="flex-1 px-3 py-1.5 text-xs bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg"
                />
                <div className="flex items-center gap-1.5">
                  {['#06142E', '#0057FF', '#0F172A'].map((c) => (
                    <button
                      key={c}
                      onClick={() => setInkColor(c)}
                      className={`w-6 h-6 rounded-full border-2 ${inkColor === c ? 'border-[#1463FF] scale-110' : 'border-[#DCE6FA]'}`}
                      style={{ backgroundColor: c }}
                      aria-label={`Warna ${c}`}
                    />
                  ))}
                  <button
                    onClick={clearCanvas}
                    className="p-1.5 rounded-lg bg-[#F0F5FF] text-[#4B5F8A] hover:text-[#0B1D47]"
                    title="Bersihkan"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <canvas
                ref={canvasRef}
                width={520}
                height={190}
                onPointerDown={handleDown}
                onPointerMove={handleMove}
                onPointerUp={handleUp}
                onPointerLeave={handleUp}
                className="w-full h-44 bg-[#F0F5FF] border-2 border-dashed border-[#C2D3F5] rounded-lg touch-none cursor-crosshair"
              />
              <button
                onClick={useDrawn}
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] rounded-lg"
              >
                Gunakan Tanda Tangan
              </button>
            </div>
          )}

          {tab === 'type' && (
            <div className="space-y-3">
              <input
                type="text"
                value={typedText}
                onChange={(e) => setTypedText(e.target.value)}
                placeholder="Ketik nama lengkap Anda..."
                className="w-full px-3 py-2 text-sm bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg"
              />
              <div className="h-32 bg-[#F0F5FF] border border-[#DCE6FA] rounded-lg flex items-center justify-center px-4">
                <span className="text-4xl italic font-serif" style={{ color: inkColor }}>
                  {typedText || 'Pratinjau Tanda Tangan'}
                </span>
              </div>
              <button
                onClick={useTyped}
                disabled={!typedText.trim()}
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] disabled:opacity-50 rounded-lg"
              >
                Gunakan Tanda Tangan
              </button>
            </div>
          )}

          {tab === 'upload' && (
            <label className="block border-2 border-dashed border-[#C2D3F5] rounded-lg p-8 text-center cursor-pointer hover:border-[#1463FF] bg-[#F0F5FF]">
              <Upload className="w-6 h-6 mx-auto text-[#1463FF] mb-2" />
              <p className="text-sm font-semibold text-[#0B1D47]">Pilih gambar tanda tangan (PNG/JPG)</p>
              <p className="text-xs text-[#6C7FA6] mt-1">Tersimpan otomatis agar bisa dipakai ulang.</p>
              <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={handleUpload} />
            </label>
          )}

          {tab === 'saved' && (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {saved.length === 0 ? (
                <p className="text-xs text-center text-[#6C7FA6] py-8">Belum ada tanda tangan tersimpan.</p>
              ) : (
                saved.map((sig) => (
                  <div key={sig.id} className="flex items-center justify-between gap-3 p-2.5 border border-[#DCE6FA] rounded-lg">
                    <button
                      onClick={() => {
                        onSelectSignature(sig.dataUrl);
                        onClose();
                      }}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left"
                    >
                      <img src={sig.dataUrl} alt={sig.label} className="h-10 w-24 object-contain bg-[#F0F5FF] border border-[#DCE6FA] rounded" />
                      <span className="text-xs font-semibold text-[#0B1D47] truncate">{sig.label}</span>
                    </button>
                    <button
                      onClick={async () => {
                        await deleteSignature(sig.id);
                        loadSaved();
                      }}
                      className="p-1.5 rounded hover:bg-[#FEE2E2] text-[#DC2626]"
                      title="Hapus"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
